"use client";

import { useEffect, useId, useState } from "react";
import type { ChangeEvent, Dispatch, SetStateAction } from "react";
import { useTranslations } from "next-intl";
import { uploadPhoto } from "@/lib/photosApi";
import { MAX_SPOT_PHOTOS } from "@/lib/spotsApi";

const MAX_PARALLEL_UPLOADS = 3;

let nextPendingId = 0;

interface PendingPhoto {
  id: number;
  file: File;
  previewUrl: string;
  status: "uploading" | "failed";
}

interface MultiPhotoUploadProps {
  label: string;
  photoUrls: string[];
  // A state setter, so each parallel upload appends to the latest list, not a stale one.
  onChange: Dispatch<SetStateAction<string[]>>;
  onUploadingChange: (uploading: boolean) => void;
  maxCount?: number;
  // Forces the dark-on-dark styling used inside CreateSpotModal's always-dark theme, instead of
  // the default light/dark-mode-media-query classes (which assume a light surface by default —
  // wrong when the surrounding modal is unconditionally dark regardless of OS theme).
  dark?: boolean;
}

export function MultiPhotoUpload({
  label,
  photoUrls,
  onChange,
  onUploadingChange,
  maxCount = MAX_SPOT_PHOTOS,
  dark = false,
}: MultiPhotoUploadProps) {
  const t = useTranslations("PhotoUpload");
  const inputId = useId();
  const [pending, setPending] = useState<PendingPhoto[]>([]);
  // Firefox can leave a file input stuck refusing to reopen its picker after its value is
  // reset via JS (`event.target.value = ""`) inside a handler that does async work — bumping
  // this key forces React to swap in a fresh native <input> after every selection instead.
  const [inputKey, setInputKey] = useState(0);

  const uploading = pending.some((p) => p.status === "uploading");
  useEffect(() => {
    onUploadingChange(uploading);
  }, [uploading, onUploadingChange]);

  function dropPending(photos: PendingPhoto[]) {
    photos.forEach((p) => URL.revokeObjectURL(p.previewUrl));
    const ids = photos.map((p) => p.id);
    setPending((current) => current.filter((p) => !ids.includes(p.id)));
  }

  function markFailed(id: number) {
    setPending((current) => current.map((p) => (p.id === id ? { ...p, status: "failed" } : p)));
  }

  async function handleFilesChange(event: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.target.files ?? []);
    setInputKey((k) => k + 1);
    if (selected.length === 0) return;

    // Silently cap at the remaining slots — the input becomes hidden at maxCount anyway,
    // this only matters if the user selects more files than are left in one go.
    const batch: PendingPhoto[] = selected
      .slice(0, Math.max(0, maxCount - photoUrls.length - pending.length))
      .map((file) => ({
        id: nextPendingId++,
        file,
        previewUrl: URL.createObjectURL(file),
        status: "uploading",
      }));
    if (batch.length === 0) return;
    setPending((current) => [...current, ...batch]);

    // Keeps the picked order: only the leading run of finished uploads is added each time.
    const results: (string | null | undefined)[] = batch.map(() => undefined);
    let flushed = 0;
    function flush() {
      const settled: number[] = [];
      while (flushed < batch.length && results[flushed] !== undefined) {
        settled.push(flushed++);
      }
      const done = settled.filter((i) => results[i] !== null);
      if (done.length === 0) return;
      onChange((current) => [...current, ...done.map((i) => results[i] as string)]);
      dropPending(done.map((i) => batch[i]));
    }

    let next = 0;
    async function worker() {
      while (next < batch.length) {
        const index = next++;
        try {
          const response = await uploadPhoto(batch[index].file);
          results[index] = response.url;
        } catch {
          results[index] = null;
          markFailed(batch[index].id);
        }
        flush();
      }
    }
    await Promise.all(Array.from({ length: Math.min(MAX_PARALLEL_UPLOADS, batch.length) }, worker));
  }

  async function handleRetry(photo: PendingPhoto) {
    setPending((current) => current.map((p) => (p.id === photo.id ? { ...p, status: "uploading" } : p)));
    try {
      const response = await uploadPhoto(photo.file);
      onChange((current) => [...current, response.url]);
      dropPending([photo]);
    } catch {
      markFailed(photo.id);
    }
  }

  function handleRemove(index: number) {
    onChange((current) => current.filter((_, i) => i !== index));
  }

  function handleMove(index: number, direction: -1 | 1) {
    onChange((current) => {
      const target = index + direction;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  const canAddMore = photoUrls.length + pending.length < maxCount;
  const hasFailed = pending.some((p) => p.status === "failed");

  const labelClass = dark ? "text-zinc-300" : "text-dim";
  const moveButtonClass = dark ? "bg-white/10 text-zinc-300 enabled:hover:bg-white/20" : "btn-quiet";
  const removeButtonClass = dark
    ? "rounded px-2 py-1 bg-white/10 text-red-400 hover:bg-white/20"
    : "btn-quiet rounded px-2 py-1 text-red-700 dark:text-red-400";
  const fileInputClass = dark
    ? "rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-sm text-white file:mr-2 file:rounded-full file:border-0 file:bg-white/10 file:px-3 file:py-1 file:text-white"
    : "rounded border border-contour px-3 py-2 text-sm";
  const mutedTextClass = dark ? "text-zinc-400" : "text-dim";

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={inputId} className={`text-sm ${labelClass}`}>
        {label}
      </label>

      {photoUrls.length + pending.length > 0 ? (
        <ul className="grid grid-cols-3 gap-2">
          {photoUrls.map((url, index) => (
            <li key={`${index}-${url}`} className="flex flex-col gap-1">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={url} alt="" className="h-20 w-full rounded object-cover" />
              <div className="flex items-center justify-between text-xs">
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => handleMove(index, -1)}
                    disabled={index === 0}
                    aria-label={t("moveLeft")}
                    className={`${moveButtonClass} rounded px-2 py-1 disabled:opacity-30`}
                  >
                    ◀
                  </button>
                  <button
                    type="button"
                    onClick={() => handleMove(index, 1)}
                    disabled={index === photoUrls.length - 1}
                    aria-label={t("moveRight")}
                    className={`${moveButtonClass} rounded px-2 py-1 disabled:opacity-30`}
                  >
                    ▶
                  </button>
                </div>
                <button type="button" onClick={() => handleRemove(index)} className={removeButtonClass}>
                  {t("remove")}
                </button>
              </div>
            </li>
          ))}
          {pending.map((photo) => (
            <li key={photo.id} className="flex flex-col gap-1">
              <div className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photo.previewUrl} alt="" className="h-20 w-full rounded object-cover opacity-50" />
                <div className="absolute inset-0 flex items-center justify-center">
                  {photo.status === "uploading" ? (
                    <span
                      role="status"
                      aria-label={t("uploading")}
                      className="h-6 w-6 animate-spin rounded-full border-2 border-white border-t-transparent"
                    />
                  ) : (
                    <span aria-hidden="true" className="text-lg text-red-500">
                      ⚠
                    </span>
                  )}
                </div>
              </div>
              {photo.status === "failed" ? (
                <div className="flex items-center justify-between text-xs">
                  <button
                    type="button"
                    onClick={() => void handleRetry(photo)}
                    className={`${moveButtonClass} rounded px-2 py-1`}
                  >
                    {t("retry")}
                  </button>
                  <button type="button" onClick={() => dropPending([photo])} className={removeButtonClass}>
                    {t("remove")}
                  </button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      {canAddMore ? (
        <input
          key={inputKey}
          id={inputId}
          type="file"
          accept="image/*"
          multiple
          onChange={(e) => void handleFilesChange(e)}
          className={fileInputClass}
        />
      ) : (
        <p className={`text-xs ${mutedTextClass}`}>{t("maxPhotosReached")}</p>
      )}

      {hasFailed ? <p className={`text-sm ${removeButtonClass}`}>{t("uploadError")}</p> : null}
    </div>
  );
}
