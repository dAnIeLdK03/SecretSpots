"use client";

import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { getErrorMessage } from "@/lib/apiClient";
import { liftUserRestriction, MAX_REJECTION_REASON_LENGTH, setUserRestriction } from "@/lib/adminApi";
import { USER_RESTRICTIONS } from "@/lib/userRestrictions";
import type { UserRestriction, UserRestrictionFlag } from "@/lib/userRestrictions";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ErrorMessage } from "@/components/ErrorMessage";
import { useToast } from "@/hooks/useToast";

const ACTION_RESTRICTIONS = USER_RESTRICTIONS.filter((flag) => flag !== "SignIn");

// <input type="datetime-local"> works in local time without a zone, the API in UTC.
function toDateTimeLocal(date: Date): string {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

interface AdminUserRestrictionPanelProps {
  userId: string;
  displayName: string;
  restriction: UserRestriction | null;
  onChange: (restriction: UserRestriction | null) => void;
  editing: boolean;
  onEditingEnd: () => void;
}

// The active restriction and the form to set one; the button that opens the form lives with the
// page's other user actions.
export function AdminUserRestrictionPanel({
  userId,
  displayName,
  restriction,
  onChange,
  editing,
  onEditingEnd,
}: AdminUserRestrictionPanelProps) {
  const t = useTranslations("AdminUserDetails");
  const tFlags = useTranslations("UserRestrictions");
  const format = useFormatter();
  const showToast = useToast();
  const [confirmingLift, setConfirmingLift] = useState(false);
  const [lifting, setLifting] = useState(false);
  const [liftError, setLiftError] = useState<string | null>(null);

  async function handleLift() {
    setConfirmingLift(false);
    setLiftError(null);
    setLifting(true);
    try {
      await liftUserRestriction(userId);
      onChange(null);
      showToast(t("toastRestrictionLifted"));
    } catch (err) {
      setLiftError(getErrorMessage(err, t("liftError")));
    } finally {
      setLifting(false);
    }
  }

  if (!restriction && !editing) return null;

  return (
    <div className="flex flex-col gap-3">
      {restriction ? (
        <div className="flex flex-col gap-2 rounded-lg border border-red-700/40 p-3 text-sm">
          {liftError ? <ErrorMessage>{liftError}</ErrorMessage> : null}
          <p>
            <span className="text-dim">{t("restrictedActions")} </span>
            {restriction.restrictions.map((flag) => tFlags(flag)).join(", ")}
          </p>
          <p>
            <span className="text-dim">{t("restrictionReason")} </span>
            {restriction.reason}
          </p>
          <p className="text-dim">
            {restriction.expiresAt
              ? t("restrictedUntil", {
                  date: format.dateTime(new Date(restriction.expiresAt), { dateStyle: "medium", timeStyle: "short" }),
                })
              : t("restrictedIndefinitely")}
          </p>
          <button
            onClick={() => setConfirmingLift(true)}
            disabled={lifting}
            className="btn-quiet w-fit rounded-full px-4 py-2 text-sm font-medium disabled:opacity-50"
          >
            {t("liftRestrictionButton")}
          </button>
        </div>
      ) : null}

      {editing ? (
        <RestrictionForm
          userId={userId}
          displayName={displayName}
          restriction={restriction}
          onSaved={(saved) => {
            onChange(saved);
            onEditingEnd();
          }}
          onCancel={onEditingEnd}
        />
      ) : null}

      {confirmingLift ? (
        <ConfirmDialog
          title={t("liftConfirmTitle")}
          message={t("liftConfirmMessage", { name: displayName })}
          confirmLabel={t("liftRestrictionButton")}
          onConfirm={handleLift}
          onCancel={() => setConfirmingLift(false)}
        />
      ) : null}
    </div>
  );
}

interface RestrictionFormProps {
  userId: string;
  displayName: string;
  restriction: UserRestriction | null;
  onSaved: (restriction: UserRestriction) => void;
  onCancel: () => void;
}

// Mounted only while editing, so it starts from the current restriction every time it opens.
function RestrictionForm({ userId, displayName, restriction, onSaved, onCancel }: RestrictionFormProps) {
  const t = useTranslations("AdminUserDetails");
  const tFlags = useTranslations("UserRestrictions");
  const tCommon = useTranslations("Common");
  const showToast = useToast();
  const [selected, setSelected] = useState<UserRestrictionFlag[]>(restriction?.restrictions ?? []);
  const [reason, setReason] = useState(restriction?.reason ?? "");
  const [expiresAt, setExpiresAt] = useState(
    restriction?.expiresAt ? toDateTimeLocal(new Date(restriction.expiresAt)) : "",
  );
  const [minExpiresAt] = useState(() => toDateTimeLocal(new Date()));
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const blocksSignIn = selected.includes("SignIn");
  const canSave = selected.length > 0 && reason.trim().length > 0;

  function toggle(flag: UserRestrictionFlag, checked: boolean) {
    setSelected((current) => (checked ? [...current, flag] : current.filter((f) => f !== flag)));
  }

  async function handleSave() {
    setConfirming(false);
    setError(null);
    setSaving(true);
    try {
      const saved = await setUserRestriction(userId, {
        restrictions: blocksSignIn ? ["SignIn"] : selected,
        reason: reason.trim(),
        expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
      });
      showToast(t("toastRestrictionSaved"));
      onSaved(saved);
    } catch (err) {
      setError(getErrorMessage(err, t("restrictionError")));
      setSaving(false);
    }
  }

  return (
    <>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setConfirming(true);
        }}
        className="flex flex-col gap-3 rounded-lg border border-contour p-3"
      >
        {error ? <ErrorMessage>{error}</ErrorMessage> : null}

        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" checked={blocksSignIn} onChange={(e) => toggle("SignIn", e.target.checked)} />
          {tFlags("SignIn")}
        </label>

        <fieldset disabled={blocksSignIn} className="flex flex-col gap-1 disabled:opacity-50">
          <legend className="mb-1 text-xs text-dim">{t("restrictionActionsLegend")}</legend>
          {ACTION_RESTRICTIONS.map((flag) => (
            <label key={flag} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={selected.includes(flag)}
                onChange={(e) => toggle(flag, e.target.checked)}
              />
              {tFlags(flag)}
            </label>
          ))}
        </fieldset>

        <label className="flex flex-col gap-1">
          <span className="text-xs text-dim">{t("restrictionReasonLabel")}</span>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={MAX_REJECTION_REASON_LENGTH}
            rows={3}
            className="rounded-lg border border-contour bg-paper-light px-3 py-2 text-sm text-ink"
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-xs text-dim">{t("restrictionExpiresLabel")}</span>
          <input
            type="datetime-local"
            value={expiresAt}
            min={minExpiresAt}
            onChange={(e) => setExpiresAt(e.target.value)}
            className="w-fit rounded-lg border border-contour bg-paper-light px-3 py-2 text-sm text-ink"
          />
          <span className="text-xs text-dim">{t("restrictionExpiresHint")}</span>
        </label>

        <div className="flex gap-2">
          <button type="button" onClick={onCancel} className="btn-quiet rounded-full px-4 py-2 text-sm font-medium">
            {tCommon("cancel")}
          </button>
          <button
            type="submit"
            disabled={!canSave || saving}
            className="btn-danger rounded-full px-4 py-2 text-sm font-medium disabled:opacity-50"
          >
            {t("saveRestrictionButton")}
          </button>
        </div>
      </form>

      {confirming ? (
        <ConfirmDialog
          title={t("restrictConfirmTitle")}
          message={
            blocksSignIn
              ? t("blockConfirmMessage", { name: displayName })
              : t("restrictConfirmMessage", { name: displayName })
          }
          confirmLabel={t("saveRestrictionButton")}
          onConfirm={handleSave}
          onCancel={() => setConfirming(false)}
        />
      ) : null}
    </>
  );
}
