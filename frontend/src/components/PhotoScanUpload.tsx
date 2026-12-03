"use client";

import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Camera, CheckCircle2, Loader2, Trash2, Upload, X } from "lucide-react";
import { apiFetch, ApiError } from "@/lib/api-client";
import {
  clearPendingPhoto,
  fileToPendingPhoto,
  loadPendingPhoto,
  savePendingPhoto,
} from "@/lib/pending-photo";
import type { DonationDto, PublicPhotoCheckDto } from "@/lib/types";

interface PhotoScanUploadProps {
  file: File | null;
  previewUrl: string | null;
  onSelectFile: (file: File | null, previewUrl: string | null) => void;
  donationId?: number | null;
  onAttachedToDonation?: (donation: DonationDto) => void;
  persistToSession?: boolean;
  compact?: boolean;
  framed?: "dashed" | "editorial";
  headerImage?: {
    src: string;
    alt: string;
    caption?: string;
  };
  enablePublicScan?: boolean;
  initialPublicScan?: PublicPhotoCheckDto | null;
  onPublicScanResult?: (result: PublicPhotoCheckDto | null) => void;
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
  framed = "dashed",
  headerImage,
  enablePublicScan = false,
  initialPublicScan = null,
  onPublicScanResult,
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
  const [scanningPublic, setScanningPublic] = useState(false);
  const [publicScan, setPublicScan] = useState<PublicPhotoCheckDto | null>(initialPublicScan);
  const [scanError, setScanError] = useState("");
  const [attachError, setAttachError] = useState("");
  const [attachedId, setAttachedId] = useState<number | null>(null);

  useEffect(() => {
    if (initialPublicScan) {
      setPublicScan(initialPublicScan);
    }
  }, [initialPublicScan]);

  const runPublicScan = async (targetFile: File) => {
    setScanningPublic(true);
    setScanError("");
    try {
      const fd = new FormData();
      fd.append("file", targetFile);
      const res = await apiFetch<PublicPhotoCheckDto>("/api/v1/public/photo-check", {
        method: "POST",
        body: fd,
      });
      setPublicScan(res);
      onPublicScanResult?.(res);
      if (persistToSession) {
        const existing = loadPendingPhoto();
        if (existing) {
          savePendingPhoto({ ...existing, scanResult: res });
        }
      }
    } catch (err) {
      setScanError(
        err instanceof ApiError
          ? err.message
          : "Live AI scan timed out. Tap Analyze Photo & Get Report to retry.",
      );
    } finally {
      setScanningPublic(false);
    }
  };

  const handleFileChosen = async (chosen: File | null) => {
    setAttachError("");
    setScanError("");
    setAttachedId(null);
    setPublicScan(null);
    onPublicScanResult?.(null);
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
    <section
      className={
        framed === "editorial"
          ? "overflow-hidden rounded-2xl border border-[#DCE0DD] bg-white shadow-xl"
          : compact
            ? "rounded-xl border border-dashed border-[#B7BDB9] bg-white p-4 sm:p-5"
            : "rounded-xl border border-dashed border-[#B7BDB9] bg-white p-6"
      }
    >
      {headerImage && framed === "editorial" && (
        <div className="relative h-40 w-full border-b border-[#DCE0DD]">
          <img
            src={headerImage.src}
            alt={headerImage.alt}
            className="h-full w-full object-cover object-center"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0D2016]/85 via-[#0D2016]/20 to-transparent"
          />
          {headerImage.caption && (
            <p className="absolute bottom-3 left-5 right-5 text-xs font-medium text-[#F4F6F4]">
              {headerImage.caption}
            </p>
          )}
        </div>
      )}

      <div className={framed === "editorial" ? "p-5 sm:p-6" : ""}>
      <div className="space-y-1">
        <h2 className="font-display text-lg font-medium tracking-[-0.015em] text-[#141715]">{title}</h2>
        <p className="text-xs leading-relaxed text-[#48504B]">{subtitle}</p>
      </div>

      <div className={compact ? "mt-3" : "mt-4"}>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              setCameraNotice("");
              setCameraOpen((v) => !v);
            }}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#134E32] px-4 text-sm font-medium text-white hover:bg-[#0D3824]"
          >
            {cameraOpen ? <X className="h-4 w-4 text-white" strokeWidth={1.75} /> : <Camera className="h-4 w-4 text-white" strokeWidth={1.75} />}
            {cameraOpen ? "Close camera" : "Scan photo"}
          </button>

          <button
            type="button"
            onClick={() => uploadInputRef.current?.click()}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[#C4C9C5] bg-[#F4F5F4] px-4 text-sm font-medium text-[#141715] hover:border-[#134E32] hover:bg-white"
          >
            <Upload className="h-4 w-4 text-[#48504B]" strokeWidth={1.75} />
            Upload photo
          </button>
        </div>

        <p className="mt-3 text-xs text-[#6A726D]">
          Open to everyone — no login or verification needed to scan. EXIF GPS stripped automatically.
        </p>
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
        <p className="mt-4 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5 text-xs font-medium text-[#92400E]">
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
            className="mt-4 overflow-hidden rounded-lg border border-[#CBD5E1] bg-[#FFFFFF]"
          >
          <video ref={videoRef} playsInline muted className="h-56 w-full object-cover" />
          <canvas ref={canvasRef} className="hidden" />
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <span className="text-xs text-[#475569]">
              Hold steady with clear lighting on the food container
            </span>
            <button
              type="button"
              onClick={captureFrame}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[#14532D] pl-3.5 pr-4 text-xs font-semibold text-[#FFFFFF] hover:bg-[#166534]"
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
            className="mt-5 flex flex-col gap-4 border-t border-[#E2E8F0] pt-5 sm:flex-row sm:items-center"
          >
          <div className="aspect-[4/3] w-40 shrink-0 overflow-hidden rounded-lg bg-[#FFFFFF] ring-1 ring-inset ring-black/10">
            <img
              src={previewUrl}
              alt="Selected surplus food preview"
              className="h-full w-full object-cover"
            />
          </div>
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-sm font-medium text-[#0F172A] tabular-nums">
                {file ? `${file.name} (${Math.max(1, Math.round(file.size / 1024))} KB)` : "Captured image ready"}
              </span>
              <button
                type="button"
                onClick={() => void handleFileChosen(null)}
                className="inline-flex items-center gap-1 text-xs text-[#475569] hover:text-[#991B1B]"
              >
                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                Remove
              </button>
            </div>
            <p className="text-xs leading-relaxed text-[#475569]">
              {uploading
                ? "Uploading image and stripping EXIF metadata..."
                : scanningPublic
                  ? "Analyzing photo with Google Gemini AI for edibility & defects..."
                  : attachedId
                    ? "Photo uploaded and linked to this batch."
                    : donationId
                      ? "Ready to upload when you save or click Attach."
                      : publicScan
                        ? "Full Gemini AI report generated below."
                        : "Photo uploaded — press Enter below to inspect freshness, defects & edibility."}
            </p>
            {scanningPublic && (
              <div
                role="status"
                aria-live="polite"
                className="space-y-1.5 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-3 text-xs text-[#78350F]"
              >
                <div className="flex items-center gap-2 font-semibold text-[#92400E]">
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#B45309]" strokeWidth={2} aria-hidden="true" />
                  <span>Verification Processing · Gemini AI Checking Photo...</span>
                </div>
                <p className="leading-relaxed text-[#78350F]">
                  Please wait while Google Gemini Vision inspects food edibility, labels, spoilage defects, and EXIF safety.
                </p>
              </div>
            )}
            {enablePublicScan && !donationId && file && !publicScan && !scanningPublic && (
              <button
                type="button"
                onClick={() => void runPublicScan(file)}
                className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#E59F3E] px-4 text-xs font-semibold text-[#111A15] shadow-xs hover:bg-[#EDA94C]"
              >
                <Camera className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                Enter · Analyze Photo &amp; Get Report
              </button>
            )}
            {publicScan && (
              <div
                className={`space-y-2 rounded-lg border px-3.5 py-3 text-xs ${
                  publicScan.visible_concern_flags.length > 0
                    ? "border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]"
                    : "border-[#BBF7D0] bg-[#ECFDF3] text-[#14532D]"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/10 pb-1.5 font-semibold">
                  <span>
                    {publicScan.visible_concern_flags.length > 0
                      ? "NOT PASSED · Do Not Donate / Sell"
                      : "PASSED · Edible Food Detected"}
                  </span>
                  {publicScan.confidence !== null && (
                    <span className="font-num tabular-nums opacity-85">
                      {Math.round(publicScan.confidence * 100)}% confidence
                    </span>
                  )}
                </div>

                <dl className="space-y-1 text-[#141715]">
                  <div>
                    <dt className="inline font-semibold">Edible check: </dt>
                    <dd className="inline">
                      {publicScan.visible_concern_flags.length > 0
                        ? "Not edible / risky — spoiled or damaged items detected."
                        : "Appears fresh and edible for community rescue."}
                    </dd>
                  </div>
                  {publicScan.short_description && (
                    <div>
                      <dt className="inline font-semibold">Photo report: </dt>
                      <dd className="inline">{publicScan.short_description}</dd>
                    </div>
                  )}
                  {publicScan.food_labels.length > 0 && (
                    <div>
                      <dt className="inline font-semibold">Items spotted: </dt>
                      <dd className="inline">{publicScan.food_labels.slice(0, 5).join(", ")}</dd>
                    </div>
                  )}
                  <div>
                    <dt className="inline font-semibold">Defects found: </dt>
                    <dd className="inline font-medium">
                      {publicScan.visible_concern_flags.length > 0
                        ? publicScan.visible_concern_flags.join(", ")
                        : "None detected in photo"}
                    </dd>
                  </div>
                  <div>
                    <dt className="inline font-semibold">Effects &amp; safety: </dt>
                    <dd className="inline text-[#48504B]">
                      {publicScan.visible_concern_flags.length > 0
                        ? "Spoiled or contaminated food risks foodborne illness — Donate / Sell stays locked until fresh food passes."
                        : `${publicScan.advisory_note} ${publicScan.limitations || ""}`.trim()}
                    </dd>
                  </div>
                </dl>
              </div>
            )}
            {scanError && !scanningPublic && file && enablePublicScan && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-xs text-[#92400E]">
                <span>{scanError}</span>
                <button
                  type="button"
                  onClick={() => void runPublicScan(file)}
                  className="font-semibold text-[#134E32] underline"
                >
                  Re-scan photo
                </button>
              </div>
            )}
            {attachedId && (
              <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#166534]">
                <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                Saved to batch
              </div>
            )}
            {donationId && file && !uploading && !attachedId && (
              <button
                type="button"
                onClick={() => void uploadToBackend(donationId, file)}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[#14532D] px-3.5 text-xs font-semibold text-[#FFFFFF] hover:bg-[#166534]"
              >
                Save photo to batch
              </button>
            )}
          </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {attachError && (
        <p role="alert" className="mt-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] px-3.5 py-2.5 text-xs text-[#991B1B]">
          {attachError}
        </p>
      )}
      </div>
    </section>
  );
}
