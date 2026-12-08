"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { useTranslations } from "next-intl";
import { useModalDismiss } from "@/hooks/useModalDismiss";

// Mirrors SubmitSpotDeletion.MaxReasonLength on the backend.
const MAX_REASON_LENGTH = 500;

interface DeletionRequestModalProps {
  onConfirm: (reason: string) => void;
  onClose: () => void;
}

export function DeletionRequestModal({ onConfirm, onClose }: DeletionRequestModalProps) {
  const t = useTranslations("Spots");
  const { containerRef, handleOverlayClick } = useModalDismiss(onClose);
  const [reason, setReason] = useState("");
  const trimmedReason = reason.trim();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (trimmedReason) onConfirm(trimmedReason);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={handleOverlayClick}>
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-label={t("deleteButton")}
        tabIndex={-1}
        className="w-full max-w-sm rounded-lg bg-paper-light p-6 text-ink outline-none"
      >
        <h2 className="mb-2 text-lg font-semibold">{t("deleteButton")}</h2>
        <p className="mb-4 text-sm text-dim">{t("deleteConfirm")}</p>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1">
            <span className="text-sm text-dim">{t("deletionReasonLabel")}</span>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={MAX_REASON_LENGTH}
              rows={3}
              required
              className="rounded border border-contour px-3 py-2 text-sm"
            />
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="btn-quiet rounded px-4 py-2 text-sm">
              {t("deletionCancelButton")}
            </button>
            <button
              type="submit"
              disabled={!trimmedReason}
              className="btn-danger rounded px-4 py-2 text-sm disabled:opacity-50"
            >
              {t("deleteButton")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
