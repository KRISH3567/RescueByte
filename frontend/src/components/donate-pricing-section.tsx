"use client";

import React from "react";

interface DonatePricingSectionProps {
  compensationMode: "free" | "fair_price";
  setCompensationMode: (m: "free" | "fair_price") => void;
  parsedWeight: number;
  parsedRetailPerKg: number;
  computedAskingPerKg: number;
  sliderPct: number;
  setSliderPct: (v: number) => void;
  retailPriceInr: string;
  setRetailPriceInr: (v: string) => void;
  ocrMrpInr: string;
  setOcrMrpInr: (v: string) => void;
  maxAskingPerKgInr: number;
  visibility: "all_buyers" | "ngo_only";
  setVisibility: (v: "all_buyers" | "ngo_only") => void;
  disposalRoute: "compost" | "gaushala" | "disposal";
  setDisposalRoute: (v: "compost" | "gaushala" | "disposal") => void;
  autoFreeOptin: boolean;
  setAutoFreeOptin: (v: boolean) => void;
}

export function DonatePricingSection({
  compensationMode,
  setCompensationMode,
  parsedWeight,
  parsedRetailPerKg,
  computedAskingPerKg,
  sliderPct,
  setSliderPct,
  retailPriceInr,
  setRetailPriceInr,
  ocrMrpInr,
  setOcrMrpInr,
  maxAskingPerKgInr,
  visibility,
  setVisibility,
  disposalRoute,
  setDisposalRoute,
  autoFreeOptin,
  setAutoFreeOptin,
}: DonatePricingSectionProps) {
  return (
    <section className="rounded-2xl border border-[#DCE0DD] bg-white p-6 shadow-sm space-y-4">
      <div className="border-b border-[#DCE0DD] pb-3">
        <h2 className="font-display text-lg font-medium text-[#141715]">
          Choose Mode · Donate Free or Sell Low-Cost to NGOs
        </h2>
        <p className="mt-0.5 text-xs text-[#48504B]">
          Small businesses that cannot donate free can list fresh surplus at a subsidized price — NGOs buy verified safe food cleanly and distribute affordable meals to children.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => setCompensationMode("fair_price")}
          className={`rounded-xl border p-4 text-left transition-colors ${
            compensationMode === "fair_price"
              ? "border-[#134E32] bg-[#ECFDF3]"
              : "border-[#DCE0DD] bg-[#F8FAF9] hover:border-[#9AB5A4]"
          }`}
        >
          <div className="text-sm font-semibold text-[#141715]">Sell at Low Cost / Fair-Price to NGOs</div>
          <p className="mt-1 text-xs text-[#48504B]">
            Recover ingredient cost on unsold market food; NGOs inspect, pay fair price, and feed children at low cost.
          </p>
        </button>
        <button
          type="button"
          onClick={() => setCompensationMode("free")}
          className={`rounded-xl border p-4 text-left transition-colors ${
            compensationMode === "free"
              ? "border-[#134E32] bg-[#ECFDF3]"
              : "border-[#DCE0DD] bg-[#F8FAF9] hover:border-[#9AB5A4]"
          }`}
        >
          <div className="text-sm font-semibold text-[#141715]">Free Surplus Food Donation</div>
          <p className="mt-1 text-xs text-[#48504B]">
            Donate surplus food free of cost directly to verified nearby shelters and NGOs within 5 km.
          </p>
        </button>
      </div>

      {compensationMode === "fair_price" && (
        <div className="space-y-4 border-t border-[#DCE0DD] pt-4">
          <div className="border-l-2 border-[#134E32] pl-4 text-xs space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-[#141715]">
                Hard-Locked 0%–40% Slider ({parsedWeight > 0 ? `${parsedWeight} kg` : "10 kg"} · ≤ ₹{maxAskingPerKgInr}/kg cap)
              </span>
              <span className="font-num font-semibold text-[#134E32] tabular-nums">
                ₹{computedAskingPerKg.toFixed(2)}/kg ({sliderPct}% of ₹{parsedRetailPerKg}/kg MRP)
              </span>
            </div>
            <p className="max-w-[64ch] leading-relaxed text-[#48504B]">
              Asking price cannot exceed <strong>40%</strong> of verified Retail/MRP or weekly Mandi ceiling. Auto-decay drops unclaimed paid food to 25% at +45 min and ₹0 Free at T-60 min.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="font-medium text-[#141917]">Retail / MRP per kg (₹) *</span>
              <input
                type="number"
                min="1"
                step="1"
                required
                value={retailPriceInr}
                onChange={(e) => setRetailPriceInr(e.target.value)}
                className="mt-1.5 block h-11 w-full px-3 text-sm tabular-nums"
              />
            </label>
            <label className="block text-sm">
              <span className="font-medium text-[#141917]">Packet OCR MRP per kg (optional ₹)</span>
              <input
                type="number"
                min="1"
                step="1"
                value={ocrMrpInr}
                onChange={(e) => setOcrMrpInr(e.target.value)}
                placeholder="Caps asking price against packet MRP"
                className="mt-1.5 block h-11 w-full px-3 text-sm tabular-nums"
              />
            </label>
          </div>

          <div className="rounded-xl border border-[#DCE0DD] bg-[#F8FAF9] p-4 space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold text-[#141715]">
              <span>Fair-Price Cap Slider (Hard-Locked 1%–40%)</span>
              <span className="font-num text-[#134E32] tabular-nums">
                {sliderPct}% → ₹{computedAskingPerKg.toFixed(2)}/kg
                {parsedWeight > 0 ? ` (₹${(computedAskingPerKg * parsedWeight).toFixed(2)} batch)` : ""}
              </span>
            </div>
            <input
              type="range"
              aria-label="Fair price percentage slider capped at 40 percent"
              min={1}
              max={40}
              step={1}
              value={Math.max(1, Math.min(40, sliderPct))}
              onChange={(e) => setSliderPct(Number(e.target.value))}
              className="w-full accent-[#134E32]"
            />
            <div className="flex justify-between text-[11px] text-[#48504B]">
              <span>1% (Ultra-Subsidized)</span>
              <span>25% (+45m Decay Tier)</span>
              <span>40% (Hard Max Cap)</span>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <label className="block text-xs">
              <span className="font-medium text-[#141715]">Routing Visibility</span>
              <select
                value={visibility}
                onChange={(e) => setVisibility(e.target.value as "all_buyers" | "ngo_only")}
                className="mt-1 block h-10 w-full bg-white px-2.5 text-xs text-[#141715]"
              >
                <option value="all_buyers">Verified NGOs &amp; Walk-In Buyers</option>
                <option value="ngo_only">Verified NGOs Only</option>
              </select>
            </label>
            <label className="block text-xs">
              <span className="font-medium text-[#141715]">Disposal Fallback Route</span>
              <select
                value={disposalRoute}
                onChange={(e) => setDisposalRoute(e.target.value as "compost" | "gaushala" | "disposal")}
                className="mt-1 block h-10 w-full bg-white px-2.5 text-xs text-[#141715]"
              >
                <option value="compost">Compost Bio-Bin</option>
                <option value="gaushala">Gaushala Cattle Feed</option>
                <option value="disposal">Municipal Disposal</option>
              </select>
            </label>
            <label className="flex items-center gap-2 self-end pb-2 text-xs font-medium text-[#141715]">
              <input
                type="checkbox"
                checked={autoFreeOptin}
                onChange={(e) => setAutoFreeOptin(e.target.checked)}
              />
              Auto-decay to 25% (+45m) → ₹0 (T-60m)
            </label>
          </div>
        </div>
      )}
    </section>
  );
}
