"use client";

import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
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
  title = "Food photo",
  subtitle = "Attach a clear photo of the packaged trays or food containers before submission.",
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
          setCameraNotice("Live camera unavailable in this browser; opening device photo picker.");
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
          setCameraNotice("Camera access declined; choose a photo with Upload photo instead.");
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
    <section className="surface-panel rounded-xl p-5 sm:p-6">
      <div className="space-y-1.5">
        <h2 className="text-base font-medium text-[#F3EFE6]">{title}</h2>
        {!compact && <p className="text-sm leading-relaxed text-[#A8A095]">{subtitle}</p>}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={() => {
            setCameraNotice("");
            setCameraOpen((v) => !v);
          }}
          className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#F3EFE6] pl-3.5 pr-4 text-sm font-semibold text-[#0D0C0A] hover:bg-[#E5DED2]"
        >
          {cameraOpen ? <X className="h-4 w-4" strokeWidth={1.5} /> : <Camera className="h-4 w-4" strokeWidth={1.5} />}
          {cameraOpen ? "Close camera" : "Scan photo"}
        </button>

        <button
          type="button"
          onClick={() => uploadInputRef.current?.click()}
          className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[rgba(243,239,230,0.18)] bg-[#1D1A16] pl-3.5 pr-4 text-sm font-medium text-[#F3EFE6] hover:border-[rgba(243,239,230,0.34)]"
        >
          <Upload className="h-4 w-4 text-[#C9A461]" strokeWidth={1.5} />
          Upload photo
        </button>
      </div>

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
        <p className="mt-4 rounded-lg border border-[#C9A461]/25 bg-[#1D1A16] px-3.5 py-2.5 text-xs text-[#E5C687]">
          {cameraNotice}
        </p>
      )}

      <AnimatePresence initial={false}>
        {cameraOpen && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
            className="mt-4 overflow-hidden rounded-lg border border-[rgba(243,239,230,0.12)] bg-[#0D0C0A]"
          >
          <video ref={videoRef} playsInline muted className="h-56 w-full object-cover" />
          <canvas ref={canvasRef} className="hidden" />
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <span className="text-xs text-[#A8A095]">
              Hold steady with clear lighting on the food container
            </span>
            <button
              type="button"
              onClick={captureFrame}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[#C9A461] pl-3.5 pr-4 text-xs font-semibold text-[#0D0C0A] hover:bg-[#D6B472]"
            >
              <Camera className="h-3.5 w-3.5" strokeWidth={1.5} />
              Capture photo
            </button>
          </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence initial={false} mode="wait">
        {previewUrl ? (
          <motion.div
            key="preview"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
            className="mt-5 flex flex-col gap-4 border-t border-[rgba(243,239,230,0.09)] pt-5 sm:flex-row sm:items-center"
          >
          <div className="aspect-[4/3] w-40 shrink-0 overflow-hidden rounded-lg bg-[#0D0C0A] ring-1 ring-inset ring-white/10">
            <img
              src={previewUrl}
              alt="Selected surplus food preview"
              className="h-full w-full object-cover"
            />
          </div>
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-sm font-medium text-[#F3EFE6] tabular-nums">
                {file ? `${file.name} (${Math.max(1, Math.round(file.size / 1024))} KB)` : "Captured image ready"}
              </span>
              <button
                type="button"
                onClick={() => void handleFileChosen(null)}
                className="inline-flex items-center gap-1 text-xs text-[#A8A095] hover:text-[#FCA5A5]"
              >
                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                Remove
              </button>
            </div>
            <p className="text-xs leading-relaxed text-[#A8A095]">
              {uploading
                ? "Uploading image and stripping EXIF metadata..."
                : attachedId
                  ? "Photo uploaded and linked to this batch."
                  : donationId
                    ? "Ready to upload when you save or click Attach."
                    : "Ready to submit with your surplus food details."}
            </p>
            {attachedId && (
              <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6EE7B7]">
                <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                Saved to batch
              </div>
            )}
            {donationId && file && !uploading && !attachedId && (
              <button
                type="button"
                onClick={() => void uploadToBackend(donationId, file)}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[#C9A461] px-3.5 text-xs font-semibold text-[#0D0C0A] hover:bg-[#D6B472]"
              >
                Save photo to batch
              </button>
            )}
          </div>
          </motion.div>
        ) : (
          <motion.p
            key="hint"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="mt-4 text-xs text-[#A8A095]"
          >
            Accepts JPEG, PNG, or WebP images. Location metadata is removed automatically on upload.
          </motion.p>
        )}
      </AnimatePresence>

      {attachError && (
        <p role="alert" className="mt-3 rounded-lg bg-[#F87171]/15 px-3.5 py-2.5 text-xs text-[#FCA5A5]">
          {attachError}
        </p>
      )}
    </section>
  );
}
