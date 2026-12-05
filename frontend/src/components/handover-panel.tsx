"use client";

import React, { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { Camera, KeyRound, QrCode, X } from "lucide-react";
import { apiFetch, ApiError } from "@/lib/api-client";
import { formatIST } from "@/lib/format";

interface TokenData {
  donation_id: number;
  code: string;
  qr_payload: string;
  qr_data_url: string;
  expires_at: string;
}

export function DonorHandoverPanel({
  donationId,
  status,
}: {
  donationId: number;
  status: string;
}) {
  const [token, setToken] = useState<TokenData | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const generate = async () => {
    setError("");
    setBusy(true);
    try {
      const data = await apiFetch<TokenData>(`/api/v1/donations/${donationId}/handover/token`, {
        method: "POST",
      });
      setToken(data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not generate pickup code.");
    } finally {
      setBusy(false);
    }
  };

  if (status !== "INSPECTION_PASSED") return null;

  return (
    <section className="rounded-xl border border-[rgba(110,231,183,0.28)] bg-[#FFFFFF] p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-lg font-medium text-[#166534]">
            <QrCode className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            One-time handover code
          </h3>
          <p className="mt-1 text-sm text-[#4A554E]">
            5/5 physical audit passed. Generate a single-use OTP QR and backup code for the collecting NGO staff or counter buyer.
          </p>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={generate}
          className="min-h-11 rounded-lg bg-[#134E32] px-4 text-sm font-semibold text-[#FFFFFF] hover:bg-[#0D3824]"
        >
          {busy ? "Generating..." : token ? "Regenerate pickup code" : "Generate pickup code"}
        </button>
      </div>

      {error && (
        <p role="alert" className="mt-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] px-3.5 py-2.5 text-xs text-[#991B1B]">
          {error}
        </p>
      )}

      {token && (
        <div className="mt-5 flex flex-col items-start gap-5 rounded-xl bg-[#FFFFFF] p-4 sm:flex-row sm:items-center">
          <img
            src={token.qr_data_url}
            alt={`Pickup QR code for batch ${donationId}`}
            width={160}
            height={160}
            className="h-40 w-40 rounded-lg bg-white p-1.5"
          />
          <div className="space-y-1.5">
            <div className="text-xs text-[#4A554E]">Single-use backup code</div>
            <div className="font-code text-3xl font-semibold tracking-widest text-[#134E32]">
              {token.code}
            </div>
            <div className="text-xs text-[#4A554E] tabular-nums">
              Expires {formatIST(token.expires_at)}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

export function ReceiverHandoverVerifyPanel({
  donationId,
  onVerified,
}: {
  donationId: number;
  onVerified: () => void;
}) {
  const [code, setCode] = useState("");
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const submitCode = async (raw: string) => {
    setError("");
    setBusy(true);
    try {
      await apiFetch(`/api/v1/donations/${donationId}/handover/verify`, {
        method: "POST",
        body: JSON.stringify({ code: raw.trim() }),
      });
      setScanning(false);
      onVerified();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Verification failed.");
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!scanning) return;
    let cancelled = false;
    let stream: MediaStream | null = null;
    let rafId = 0;

    const startCamera = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setError("Camera unavailable on this origin; use the typed backup code below.");
          setScanning(false);
          return;
        }
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        const tick = () => {
          if (cancelled) return;
          const v = videoRef.current;
          const c = canvasRef.current;
          if (v && c && v.readyState === v.HAVE_ENOUGH_DATA) {
            c.width = v.videoWidth;
            c.height = v.videoHeight;
            const ctx = c.getContext("2d");
            if (ctx) {
              ctx.drawImage(v, 0, 0, c.width, c.height);
              const imgData = ctx.getImageData(0, 0, c.width, c.height);
              const decoded = jsQR(imgData.data, imgData.width, imgData.height);
              if (decoded?.data) {
                setCode(decoded.data);
                setScanning(false);
                submitCode(decoded.data);
                return;
              }
            }
          }
          rafId = requestAnimationFrame(tick);
        };
        rafId = requestAnimationFrame(tick);
      } catch {
        setError("Camera permission denied or unavailable; enter the typed backup code instead.");
        setScanning(false);
      }
    };

    startCamera();
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      if (stream) stream.getTracks().forEach((t) => t.stop());
    };
  }, [scanning]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <section className="space-y-4 rounded-xl border border-[#E5E2DC] bg-[#FFFFFF] p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-lg font-medium text-[#141917]">
          <KeyRound className="h-4 w-4 text-[#134E32]" strokeWidth={1.5} aria-hidden="true" />
          Verify pickup code
        </h3>
        <button
          type="button"
          onClick={() => setScanning((v) => !v)}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[#D8D4CC] bg-[#EFECE6] px-3.5 text-sm font-medium text-[#141917] hover:border-[rgba(247,243,234,0.34)]"
        >
          {scanning ? <X className="h-4 w-4" strokeWidth={1.5} /> : <Camera className="h-4 w-4" strokeWidth={1.5} />}
          {scanning ? "Stop camera" : "Scan QR"}
        </button>
      </div>

      {scanning && (
        <div className="overflow-hidden rounded-lg bg-black">
          <video ref={videoRef} playsInline muted className="h-56 w-full object-cover" />
          <canvas ref={canvasRef} className="hidden" />
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          submitCode(code);
        }}
        className="flex flex-col gap-3 sm:flex-row"
      >
        <input
          type="text"
          required
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="Enter 6-character code"
          className="h-11 flex-1 px-3 font-code text-base uppercase tracking-wider"
        />
        <button
          type="submit"
          disabled={busy || !code.trim()}
          className="min-h-11 rounded-lg bg-[#134E32] px-5 text-sm font-semibold text-[#FFFFFF] hover:bg-[#0D3824] disabled:opacity-50"
        >
          {busy ? "Verifying..." : "Confirm pickup"}
        </button>
      </form>

      {error && (
        <p role="alert" className="rounded-lg bg-[#FEF2F2] border border-[#FECACA] px-3.5 py-2.5 text-xs text-[#991B1B]">
          {error}
        </p>
      )}
    </section>
  );
}
