import { apiFetch } from "@/lib/apiClient";
import { shrinkPhotoForUpload } from "@/lib/resizeImage";

export interface UploadPhotoResponse {
  url: string;
}

export async function uploadPhoto(file: File, signal?: AbortSignal): Promise<UploadPhotoResponse> {
  const formData = new FormData();
  formData.append("file", await shrinkPhotoForUpload(file));

  return apiFetch<UploadPhotoResponse>("/photos", {
    method: "POST",
    body: formData,
    signal,
  });
}
