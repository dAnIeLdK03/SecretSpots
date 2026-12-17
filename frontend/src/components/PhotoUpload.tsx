"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { useTranslations } from "next-intl";
import { uploadPhoto } from "@/lib/photosApi";
import { getErrorMessage } from "@/lib/apiClient";
import { ErrorMessage } from "@/components/ErrorMessage";

interface PhotoUploadProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  onUploadingChange: (uploading: boolean) => void;
  required?: boolean;
}

export function PhotoUpload({ label, value, onChange, onUploadingChange, required = true }: PhotoUploadProps) {
  const t = useTranslations("PhotoUpload");
  const inputId = useId();
  const [preview, setPreview] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Firefox can leave a file input stuck refusing to reopen its picker after its value is
  // reset via JS (`event.target.value = ""`) inside a handler that does async work — bumping
  // this key forces React to swap in a fresh native <input> after every selection instead.
  const [inputKey, setInputKey] = useState(0);
  // Only the latest pick may set the value — an earlier, slower upload must not overwrite it.
  const latestUploadId = useRef(0);

  useEffect(() => {
    onUploadingChange(uploading);
  }, [uploading, onUploadingChange]);

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    setInputKey((k) => k + 1);
    if (!file) return;

    const objectUrl = URL.createObjectURL(file);
    setPreview((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return objectUrl;
    });
    setError(null);
    setUploading(true);
    const uploadId = ++latestUploadId.current;

    try {
      const response = await uploadPhoto(file);
      if (uploadId === latestUploadId.current) onChange(response.url);
    } catch (err) {
      if (uploadId === latestUploadId.current) setError(getErrorMessage(err, t("uploadError")));
    } finally {
      if (uploadId === latestUploadId.current) setUploading(false);
    }
  }

  const previewSrc = preview ?? (value || null);

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={inputId} className="text-sm text-dim">
        {label}
      </label>
      {previewSrc ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={previewSrc} alt="" className="h-32 w-full rounded object-cover" />
      ) : null}
      <input
        key={inputKey}
        id={inputId}
        type="file"
        accept="image/*"
        required={required && !value}
        onChange={(e) => void handleFileChange(e)}
        className="rounded border border-contour px-3 py-2 text-sm"
      />
      {uploading ? <p className="text-sm text-dim">{t("uploading")}</p> : null}
      {error ? <ErrorMessage>{error}</ErrorMessage> : null}
    </div>
  );
}
