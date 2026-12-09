"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Crosshair } from "lucide-react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import type { MapViewState } from "@/components/SpotsMap";
import { CreateSpotModal } from "@/components/CreateSpotModal";
import { MapSearchBox } from "@/components/MapSearchBox";
import { getNearbySpots } from "@/lib/spotsApi";
import type { NearbySpot, SpotResponse, SpotSearchResult } from "@/lib/spotsApi";
import { getErrorMessage } from "@/lib/apiClient";
import { useAuthStore } from "@/store/useAuthStore";
import { UserRole } from "@/lib/userRole";
import { useGeolocationStore } from "@/store/useGeolocationStore";
import { Link } from "@/i18n/navigation";
import { useToast } from "@/hooks/useToast";

const SOFIA_CENTER: MapViewState = { longitude: 23.3219, latitude: 42.6977, zoom: 12 };
const RADIUS_OPTIONS = [1, 5, 20, 50] as const;
const MOVE_THRESHOLD_DEGREES = 0.005;

// MapLibre is a large dependency and touches window/canvas, so it's excluded from SSR and kept
// out of every route's initial bundle except this one, which is the only page that needs it
// mounted immediately (see also HeroMap's own dynamic import on the landing page).
const SpotsMap = dynamic(() => import("@/components/SpotsMap").then((m) => m.SpotsMap), { ssr: false });

interface LatLng {
  lat: number;
  lng: number;
}

const TARGET_ZOOM = 15;

// Set by the spot detail page's "View on map" link. Returns null for missing or out-of-range
// values so a hand-edited URL falls back to the normal geolocation flow instead of a broken map.
function parseTarget(params: URLSearchParams): { lat: number; lng: number; spotId: string | null } | null {
  const lat = Number(params.get("lat"));
  const lng = Number(params.get("lng"));
  if (!params.has("lat") || !params.has("lng")) return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng, spotId: params.get("spot") };
}

function MapPageContent() {
  const t = useTranslations("Spots");
  const searchParams = useSearchParams();
  const [target] = useState(() => parseTarget(searchParams));
  const [highlight, setHighlight] = useState(target ? { lat: target.lat, lng: target.lng } : null);
  const ignoreGeoRef = useRef(target !== null);
  const targetAppliedRef = useRef(false);
  const pendingSelectIdRef = useRef<string | null>(target?.spotId ?? null);
  const tAuth = useTranslations("Auth");
  const tCommon = useTranslations("Common");
  const showToast = useToast();
  const authStatus = useAuthStore((state) => state.status);
  // Admins moderate spots rather than create them (the API rejects their CreateSpot calls).
  const isAdmin = useAuthStore((state) => state.user?.role === UserRole.Admin);
  const geoStatus = useGeolocationStore((state) => state.status);
  const geoCoords = useGeolocationStore((state) => state.coords);
  const geoErrorReason = useGeolocationStore((state) => state.errorReason);

  const [viewState, setViewState] = useState<MapViewState>(
    target ? { longitude: target.lng, latitude: target.lat, zoom: TARGET_ZOOM } : SOFIA_CENTER,
  );
  const [radiusKm, setRadiusKm] = useState<number>(5);
  const [spots, setSpots] = useState<NearbySpot[]>([]);
  const [totalNearbyCount, setTotalNearbyCount] = useState(0);
  const [selectedSpot, setSelectedSpot] = useState<NearbySpot | null>(null);
  const [lastSearchedCenter, setLastSearchedCenter] = useState<LatLng | null>(null);
  const [showSearchHere, setShowSearchHere] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [createModalCoords, setCreateModalCoords] = useState<LatLng | null>(null);
  const [showLoginPrompt, setShowLoginPrompt] = useState(false);
  const [placingSpot, setPlacingSpot] = useState(false);

  const locating = geoStatus === "locating";

  const searchControllerRef = useRef<AbortController | null>(null);

  const search = useCallback(
    async (center: LatLng, radius: number) => {
      // Only the latest search may write state — otherwise a slow earlier response
      // (e.g. an old radius) could land after a newer one and overwrite it.
      searchControllerRef.current?.abort();
      const controller = new AbortController();
      searchControllerRef.current = controller;

      setLoadError(null);
      try {
        const results = await getNearbySpots(center.lat, center.lng, radius, undefined, controller.signal);
        if (controller.signal.aborted) return;
        setSpots(results.items);
        setTotalNearbyCount(results.totalCount);
        if (pendingSelectIdRef.current) {
          const match = results.items.find((item) => item.id === pendingSelectIdRef.current);
          if (match) setSelectedSpot(match);
          pendingSelectIdRef.current = null;
        }
        setLastSearchedCenter(center);
        setShowSearchHere(false);
      } catch (err) {
        if (controller.signal.aborted) return;
        setLoadError(getErrorMessage(err, t("loadError")));
      }
    },
    [t],
  );

  useEffect(() => () => searchControllerRef.current?.abort(), []);

  useEffect(() => {
    // Arrived via a "View on map" link — stay on that spot instead of jumping to the user's
    // location. Geolocation is only honored again once they press "Use my location".
    if (ignoreGeoRef.current) {
      if (target && !targetAppliedRef.current) {
        targetAppliedRef.current = true;
        void search({ lat: target.lat, lng: target.lng }, radiusKm);
      }
      return;
    }

    // Normally already resolved by now — the request was kicked off as soon as
    // the app mounted (see AuthProvider), not when this page did. This just
    // reacts to whatever state that request is in, and requests it defensively
    // if for some reason it never started. requestLocation/refreshLocation on
    // the store guarantee only one browser geolocation request is ever in
    // flight at a time, however many places (this effect, the button below)
    // ask for it.
    if (geoStatus === "idle") {
      useGeolocationStore.getState().requestLocation();
      return;
    }

    if (geoStatus === "locating") {
      return;
    }

    if (geoStatus === "success" && geoCoords) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reflecting store status, no user event to attach to
      setViewState({ longitude: geoCoords.lng, latitude: geoCoords.lat, zoom: 13 });
      void search(geoCoords, radiusKm);
    } else {
      // search() clears loadError as soon as it starts, so set the geolocation
      // error only after kicking it off — otherwise it would be wiped out
      // immediately by search()'s own setLoadError(null).
      void search({ lat: SOFIA_CENTER.latitude, lng: SOFIA_CENTER.longitude }, radiusKm);
      if (geoStatus === "error") {
        setLoadError(geoErrorReason === "timeout" ? t("geolocationTimeout") : t("geolocationDenied"));
      } else if (geoStatus === "unsupported") {
        setLoadError(t("geolocationUnavailable"));
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geoStatus]);

  function handleRadiusChange(newRadius: number) {
    setRadiusKm(newRadius);
    void search({ lat: viewState.latitude, lng: viewState.longitude }, newRadius);
  }

  function handleMoveEnd() {
    if (!lastSearchedCenter) return;
    const movedEnough =
      Math.abs(viewState.latitude - lastSearchedCenter.lat) > MOVE_THRESHOLD_DEGREES ||
      Math.abs(viewState.longitude - lastSearchedCenter.lng) > MOVE_THRESHOLD_DEGREES;
    setShowSearchHere(movedEnough);
  }

  function handleSearchSelect(spot: SpotSearchResult) {
    // Same flow as arriving via a "View on map" link: stay on this spot rather than letting a
    // late geolocation result pull the map away, then open its popup once nearby results land.
    ignoreGeoRef.current = true;
    setSelectedSpot(null);
    setHighlight({ lat: spot.latitude, lng: spot.longitude });
    pendingSelectIdRef.current = spot.id;
    setViewState({ longitude: spot.longitude, latitude: spot.latitude, zoom: TARGET_ZOOM });
    void search({ lat: spot.latitude, lng: spot.longitude }, radiusKm);
  }

  function handleUseMyLocation() {
    ignoreGeoRef.current = false;
    setHighlight(null);
    setLoadError(null);
    useGeolocationStore.getState().refreshLocation();
  }

  function handleMapClick(lat: number, lng: number) {
    if (!placingSpot) return;
    setPlacingSpot(false);
    setCreateModalCoords({ lat, lng });
  }

  function handleStartPlacing() {
    if (authStatus !== "authenticated") {
      setShowLoginPrompt(true);
      return;
    }
    setShowLoginPrompt(false);
    setPlacingSpot(true);
  }

  // The keyboard way to place a spot: pan the map (arrow keys on the focused map) until the
  // crosshair is on the spot, then press this. Clicking the map still works too.
  function handlePlaceAtCenter() {
    setPlacingSpot(false);
    setCreateModalCoords({ lat: viewState.latitude, lng: viewState.longitude });
  }

  useEffect(() => {
    if (!placingSpot) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setPlacingSpot(false);
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [placingSpot]);

  function handleSpotCreated(spot: SpotResponse) {
    const { photoUrls, ...rest } = spot;
    setSpots((prev) => [{ ...rest, photoUrl: photoUrls[0], distanceKm: 0 }, ...prev]);
    setTotalNearbyCount((prev) => prev + 1);
    setCreateModalCoords(null);
    showToast(t("toastSpotSubmitted"));
  }

  return (
    <div className="relative flex-1">
      <div className="absolute top-4 left-4 z-10 flex flex-col items-start gap-2">
        <MapSearchBox onSelect={handleSearchSelect} />
        <label className="flex items-center gap-2 rounded bg-paper-light px-3 py-2 text-sm text-ink shadow">
          <span>{t("radiusLabel")}</span>
          <select
            value={radiusKm}
            onChange={(e) => handleRadiusChange(Number(e.target.value))}
            className="rounded border border-contour bg-paper-light px-2 py-1"
          >
            {RADIUS_OPTIONS.map((r) => (
              <option key={r} value={r}>
                {r} km
              </option>
            ))}
          </select>
        </label>
        <button
          onClick={handleUseMyLocation}
          disabled={locating}
          className="rounded bg-paper-light px-3 py-2 text-left text-sm text-ink shadow disabled:opacity-50"
        >
          {locating ? t("locating") : t("useMyLocation")}
        </button>

        {/* On a phone the centred top button would sit on the search box, so there it joins the column. */}
        {showSearchHere ? (
          <button
            onClick={() => void search({ lat: viewState.latitude, lng: viewState.longitude }, radiusKm)}
            className="rounded bg-ink px-3 py-2 text-left text-sm text-paper-light shadow sm:hidden"
          >
            {t("searchThisArea")}
          </button>
        ) : null}

        {loadError ? (
          <div
            role="alert"
            className="rounded bg-red-50 px-3 py-2 text-sm text-red-700 shadow dark:bg-red-950 dark:text-red-400"
          >
            {loadError}
          </div>
        ) : null}

        {!loadError && spots.length < totalNearbyCount ? (
          <div className="rounded bg-paper-light px-3 py-2 text-sm text-dim shadow">
            {t("moreSpotsNearby", { shown: spots.length, total: totalNearbyCount })}
          </div>
        ) : null}
      </div>

      {showSearchHere ? (
        <button
          onClick={() => void search({ lat: viewState.latitude, lng: viewState.longitude }, radiusKm)}
          className="absolute top-4 left-1/2 z-10 hidden -translate-x-1/2 rounded bg-ink px-4 py-2 text-sm text-paper-light shadow sm:block"
        >
          {t("searchThisArea")}
        </button>
      ) : null}

      {placingSpot ? (
        <Crosshair
          size={36}
          strokeWidth={2.5}
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-1/2 z-10 -translate-x-1/2 -translate-y-1/2 text-trail drop-shadow"
        />
      ) : null}

      {isAdmin ? null : placingSpot ? (
        <div className="absolute right-6 bottom-12 z-10 flex max-w-xs flex-col items-end gap-2">
          <p role="status" className="rounded bg-paper-light px-3 py-2 text-right text-sm text-ink shadow">
            {t("placingHint")}
          </p>
          <div className="flex gap-2">
            <button
              onClick={() => setPlacingSpot(false)}
              className="rounded-full bg-paper-light px-4 py-3 text-sm text-ink shadow-lg"
            >
              {tCommon("cancel")}
            </button>
            <button
              onClick={handlePlaceAtCenter}
              className="rounded-full bg-trail px-4 py-3 text-sm text-on-trail ring-4 ring-trail/25"
            >
              {t("placeAtCenter")}
            </button>
          </div>
        </div>
      ) : (
        <button
          onClick={handleStartPlacing}
          className="absolute right-6 bottom-12 z-10 rounded-full bg-ink px-4 py-3 text-sm text-paper-light shadow-lg"
        >
          {t("addAtMyLocation")}
        </button>
      )}

      {showLoginPrompt ? (
        <div className="absolute bottom-6 left-6 z-10 rounded bg-paper-light px-4 py-3 text-sm text-ink shadow">
          {t("loginRequiredToCreate")}{" "}
          <Link href="/login" className="underline">
            {tAuth("loginTitle")}
          </Link>
        </div>
      ) : null}

      <SpotsMap
        viewState={viewState}
        onViewStateChange={setViewState}
        onMoveEnd={handleMoveEnd}
        spots={spots}
        onMapClick={handleMapClick}
        selectedSpot={selectedSpot}
        onSelectSpot={setSelectedSpot}
        highlight={highlight}
      />

      {createModalCoords ? (
        <CreateSpotModal
          latitude={createModalCoords.lat}
          longitude={createModalCoords.lng}
          onClose={() => setCreateModalCoords(null)}
          onCreated={handleSpotCreated}
        />
      ) : null}
    </div>
  );
}

export default function MapPage() {
  return (
    <Suspense fallback={null}>
      <MapPageContent />
    </Suspense>
  );
}
