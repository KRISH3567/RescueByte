"use client";

import React, { useEffect, useRef, useState } from "react";
import { Camera, CheckCircle2, Trash2, Upload, X } from "lucide-react";
import { apiFetch, ApiError } from "@/lib/api-client";
import {
  clearPendingPhoto,
  fileToPendingPhoto,
  savePendingPhoto,
} from "@/lib/pending-photo";
import type { DonationDto } from "@/lib/types";

interface PhotoScanUploadProps {
  file: File | null;
  previewUrl: string | null;
  onSelectFile: (file: File | null, previewUrl: string | null) => void;
  donationId?: number | null;
  onAttachedToDonation?: (donation: DonationDto) => void;
  persistToSession?: boolean;
  compact?: boolean;
  title?: string;
  subtitle?: string;
}

export function PhotoScanUpload({
  file,
  previewUrl,
  onSelectFile,
  donationId,
  onAttachedToDonation,
  persistToSession = false,
  compact = false,
  title = "Food visual inspection frame",
  subtitle = "JPEG, PNG, or WebP up to 8 MB. EXIF metadata is stripped server-side before Gemini screening.",
}: PhotoScanUploadProps) {
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const captureInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraNotice, setCameraNotice] = useState("");
  const [uploading, setUploading] = useState(false);
  const [attachError, setAttachError] = useState("");
  const [attachedId, setAttachedId] = useState<number | null>(null);

  const handleFileChosen = async (chosen: File | null) => {
    setAttachError("");
    setAttachedId(null);
    if (!chosen) {
      onSelectFile(null, null);
      if (persistToSession) clearPendingPhoto();
      return;
    }

    const payload = await fileToPendingPhoto(chosen);
    if (persistToSession) {
      savePendingPhoto(payload);
    }
    onSelectFile(chosen, payload.dataUrl);

    if (donationId) {
      await uploadToBackend(donationId, chosen);
    }
  };

  const uploadToBackend = async (targetId: number, targetFile: File) => {
    setUploading(true);
    setAttachError("");
    try {
      const fd = new FormData();
      fd.append("file", targetFile);
      const updated = await apiFetch<DonationDto>(`/api/v1/donations/${targetId}/photo`, {
        method: "POST",
        body: fd,
      });
      setAttachedId(updated.id);
      if (onAttachedToDonation) onAttachedToDonation(updated);
    } catch (err) {
      setAttachError(err instanceof ApiError ? err.message : "Could not attach photo to listing.");
    } finally {
      setUploading(false);
    }
  };

  useEffect(() => {
    if (!cameraOpen) return;
    let cancelled = false;
    let stream: MediaStream | null = null;

    const startStream = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setCameraNotice("Live webcam API unavailable on this browser. Opening device camera input.");
          setCameraOpen(false);
          captureInputRef.current?.click();
          return;
        }
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } },
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
      } catch {
        if (!cancelled) {
          setCameraNotice("Camera permission unavailable. Use Upload Photo or mobile capture.");
          setCameraOpen(false);
          captureInputRef.current?.click();
        }
      }
    };

    startStream();
    return () => {
      cancelled = true;
      if (stream) stream.getTracks().forEach((t) => t.stop());
    };
  }, [cameraOpen]);

  const captureFrame = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !video.videoWidth || !video.videoHeight) return;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const captured = new File([blob], `scan-${Date.now()}.jpg`, { type: "image/jpeg" });
        setCameraOpen(false);
        setCameraNotice("");
        void handleFileChosen(captured);
      },
      "image/jpeg",
      0.9,
    );
  };

  return (
    <div className="border border-[rgba(243,239,230,0.16)] bg-[#11100D] p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="font-mono-tabular text-[11px] uppercase tracking-[0.2em] text-[#C9A461]">
            Photo Capture
          </span>
          <h3 className="mt-1 font-display text-lg text-[#F3EFE6]">{title}</h3>
          {!compact && <p className="mt-1 text-xs text-[#9E978B]">{subtitle}</p>}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setCameraNotice("");
              setCameraOpen((v) => !v);
            }}
            className="inline-flex min-h-11 items-center gap-2 border border-[#C9A461] bg-[#C9A461] px-4 text-xs font-semibold uppercase tracking-[0.14em] text-[#0D0C0A] hover:bg-[#D6B472]"
          >
            {cameraOpen ? <X className="h-4 w-4" strokeWidth={1.5} /> : <Camera className="h-4 w-4" strokeWidth={1.5} />}
            {cameraOpen ? "Close Scanner" : "Scan Photo"}
          </button>

          <button
            type="button"
            onClick={() => uploadInputRef.current?.click()}
            className="inline-flex min-h-11 items-center gap-2 border border-[rgba(243,239,230,0.28)] bg-[#181612] px-4 text-xs font-semibold uppercase tracking-[0.14em] text-[#F3EFE6] hover:border-[#C9A461] hover:text-[#C9A461]"
          >
            <Upload className="h-4 w-4" strokeWidth={1.5} />
            Upload Photo
          </button>
        </div>
      </div>

      {/* Hidden inputs: standard gallery upload + native camera capture fallback */}
      <input
        ref={uploadInputRef}
        type="file"
        aria-label="Upload food photo file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0] || null;
          void handleFileChosen(f);
          e.target.value = "";
        }}
      />
      <input
        ref={captureInputRef}
        type="file"
        aria-label="Capture food photo with device camera"
        accept="image/jpeg,image/png,image/webp"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0] || null;
          void handleFileChosen(f);
          e.target.value = "";
        }}
      />

      {cameraNotice && (
        <p className="mt-3 border border-[rgba(245,158,11,0.35)] bg-[#181612] px-3 py-2 text-xs text-[#F59E0B]">
          {cameraNotice}
        </p>
      )}

      {cameraOpen && (
        <div className="mt-4 border border-[rgba(201,164,97,0.35)] bg-[#0D0C0A]">
          <video ref={videoRef} playsInline muted className="h-56 w-full object-cover" />
          <canvas ref={canvasRef} className="hidden" />
          <div className="flex items-center justify-between gap-3 border-t border-[rgba(243,239,230,0.14)] px-3 py-2.5">
            <span className="font-mono-tabular text-[11px] text-[#9E978B]">
              Frame food container clearly under bright lighting
            </span>
            <button
              type="button"
              onClick={captureFrame}
              className="inline-flex min-h-10 items-center gap-1.5 border border-[#C9A461] bg-[#C9A461] px-4 text-xs font-semibold uppercase tracking-[0.14em] text-[#0D0C0A] hover:bg-[#D6B472]"
            >
              <Camera className="h-3.5 w-3.5" strokeWidth={1.5} />
              Capture Frame
            </button>
          </div>
        </div>
      )}

      {previewUrl ? (
        <div className="mt-4 grid gap-4 border border-[rgba(243,239,230,0.14)] bg-[#0D0C0A] p-3 sm:grid-cols-[160px_1fr] sm:items-center">
          <div className="relative aspect-[4/3] w-full overflow-hidden border border-[rgba(243,239,230,0.16)] bg-[#181612]">
            <img
              src={previewUrl}
              alt="Selected surplus food preview"
              className="h-full w-full object-cover"
            />
          </div>
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-mono-tabular text-xs text-[#F3EFE6]">
                {file ? `${file.name} (${(file.size / 1024).toFixed(0)} KB)` : "Captured frame ready"}
              </div>
              <button
                type="button"
                onClick={() => void handleFileChosen(null)}
                className="inline-flex items-center gap-1 border border-[rgba(243,239,230,0.2)] px-2.5 py-1 text-[11px] text-[#9E978B] hover:border-[#F87171] hover:text-[#F87171]"
              >
                <Trash2 className="h-3 w-3" strokeWidth={1.5} />
                Remove
              </button>
            </div>
            <p className="text-xs text-[#9E978B]">
              {uploading
                ? "Uploading to backend and stripping EXIF metadata..."
                : attachedId
                  ? `Attached to listing #${attachedId} in backend storage.`
                  : donationId
                    ? "Photo selected — click Attach to send to backend."
                    : "Photo staged locally — sent automatically to backend on listing creation."}
            </p>
            {attachedId && (
              <div className="inline-flex items-center gap-1.5 font-mono-tabular text-xs text-[#6EE7B7]">
                <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                Backend verified (#{attachedId})
              </div>
            )}
            {donationId && file && !uploading && !attachedId && (
              <button
                type="button"
                onClick={() => void uploadToBackend(donationId, file)}
                className="inline-flex min-h-10 items-center gap-1.5 border border-[#C9A461] bg-transparent px-3 text-xs font-medium text-[#C9A461] hover:bg-[#C9A461] hover:text-[#0D0C0A]"
              >
                Attach photo to #{donationId}
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="mt-4 flex items-center justify-between border border-dashed border-[rgba(243,239,230,0.2)] bg-[#0D0C0A] px-4 py-4 text-xs text-[#9E978B]">
          <span>No image attached yet. Use Scan Photo or Upload Photo above.</span>
          <span className="font-mono-tabular text-[11px] text-[#6E685E]">JPEG / PNG / WEBP</span>
        </div>
      )}

      {attachError && (
        <p role="alert" className="mt-3 border border-[rgba(248,113,113,0.4)] bg-[#181612] px-3 py-2 text-xs text-[#F87171]">
          {attachError}
        </p>
      )}
    </div>
  );
}
