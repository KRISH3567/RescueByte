"use client";

import React, { useEffect, useState } from "react";
import { ShieldCheck, X } from "lucide-react";
import { apiFetch, ApiError } from "@/lib/api-client";
import type { WalletTxDto } from "@/lib/types";

interface SimulateResponse {
  ok: boolean;
  demo_badge: string;
  transaction: WalletTxDto;
}

export function DemoPaymentModal({
  open,
  pgOrderId,
  foodName,
  amountInr,
  onClose,
  onCompleted,
}: {
  open: boolean;
  pgOrderId: string;
  foodName: string;
  amountInr: number;
  onClose: () => void;
  onCompleted: (tx: WalletTxDto, outcome: "SUCCESS" | "FAILURE") => void;
}) {
  const [busy, setBusy] = useState<"SUCCESS" | "FAILURE" | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const triggerOutcome = async (outcome: "SUCCESS" | "FAILURE") => {
    setError("");
    setBusy(outcome);
    try {
      const res = await apiFetch<SimulateResponse>(
        `/api/v1/payments/demo/${encodeURIComponent(pgOrderId)}/simulate`,
        {
          method: "POST",
          body: JSON.stringify({ outcome }),
        },
      );
      onCompleted(res.transaction, outcome);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Demo gateway simulation failed.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D1A12]/65 px-4 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="demo-pg-title"
        className="w-full max-w-md rounded-2xl border border-[#DCE0DD] bg-white p-6 shadow-xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#DCE0DD] pb-4">
          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FCD34D] bg-[#FFFBEB] px-2.5 py-0.5 text-[11px] font-semibold text-[#92400E]">
              <ShieldCheck className="h-3.5 w-3.5" strokeWidth={2} />
              Demo Mode — No Real Charge
            </span>
            <h2 id="demo-pg-title" className="font-display text-lg font-semibold text-[#141715]">
              Demo Escrow Gateway Checkout
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close payment modal"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#48504B] hover:bg-[#F4F5F4] hover:text-[#141715]"
          >
            <X className="h-4 w-4" strokeWidth={2} />
          </button>
        </div>

        <dl className="mt-4 space-y-2.5 rounded-xl border border-[#DCE0DD] bg-[#F8FAF9] p-4 text-xs">
          <div className="flex justify-between gap-2">
            <dt className="text-[#48504B]">Surplus batch</dt>
            <dd className="font-medium text-[#141715] text-right">{foodName}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-[#48504B]">PG Order ID</dt>
            <dd className="font-code font-medium text-[#141715]">{pgOrderId}</dd>
          </div>
          <div className="flex justify-between gap-2 border-t border-[#DCE0DD] pt-2">
            <dt className="font-semibold text-[#141715]">Escrow hold amount</dt>
            <dd className="font-num text-base font-semibold text-[#134E32] tabular-nums">
              ₹{amountInr.toFixed(2)}
            </dd>
          </div>
          <p className="text-[11px] leading-relaxed text-[#48504B]">
            Funds are held in demo escrow until 5/5 inspection passes. Any audit failure triggers a 100% auto-refund (5–7 days in live PG mode).
          </p>
        </dl>

        {error && (
          <p role="alert" className="mt-3 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]">
            {error}
          </p>
        )}

        <div className="mt-5 grid gap-2.5 sm:grid-cols-2">
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => triggerOutcome("SUCCESS")}
            className="min-h-11 rounded-lg bg-[#134E32] px-4 text-xs font-semibold text-white hover:bg-[#0D3824] disabled:opacity-50"
          >
            {busy === "SUCCESS" ? "Simulating..." : "Simulate Success"}
          </button>
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => triggerOutcome("FAILURE")}
            className="min-h-11 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 text-xs font-semibold text-[#991B1B] hover:bg-[#FEE2E2] disabled:opacity-50"
          >
            {busy === "FAILURE" ? "Simulating..." : "Simulate Failure"}
          </button>
        </div>
      </div>
    </div>
  );
}
