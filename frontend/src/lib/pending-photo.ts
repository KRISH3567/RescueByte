"use client";

import type { PublicPhotoCheckDto } from "@/lib/types";

const STORAGE_KEY = "rescuebyte_pending_photo_v1";

export interface PendingPhotoPayload {
  name: string;
  type: string;
  dataUrl: string;
  capturedAt: string;
  scanResult?: PublicPhotoCheckDto | null;
}

export async function fileToPendingPhoto(file: File): Promise<PendingPhotoPayload> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read selected image."));
    reader.readAsDataURL(file);
  });
  return {
    name: file.name || "food-scan.jpg",
    type: file.type || "image/jpeg",
    dataUrl,
    capturedAt: new Date().toISOString(),
  };
}

export function savePendingPhoto(payload: PendingPhotoPayload): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Session storage quota exceeded — ignore gracefully; file remains in state when on page
  }
}

export function loadPendingPhoto(): PendingPhotoPayload | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingPhotoPayload>;
    if (!parsed.dataUrl || !parsed.name) return null;
    return {
      name: parsed.name,
      type: parsed.type || "image/jpeg",
      dataUrl: parsed.dataUrl,
      capturedAt: parsed.capturedAt || "",
      scanResult: parsed.scanResult ?? null,
    };
  } catch {
    return null;
  }
}

export function clearPendingPhoto(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function pendingPhotoToFile(payload: PendingPhotoPayload): File {
  const [header, b64] = payload.dataUrl.split(",");
  const mimeMatch = header?.match(/data:(.*?);/);
  const mime = payload.type || mimeMatch?.[1] || "image/jpeg";
  const binStr = atob(b64 || "");
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i += 1) {
    bytes[i] = binStr.charCodeAt(i);
  }
  return new File([bytes], payload.name || "food-scan.jpg", { type: mime });
}
