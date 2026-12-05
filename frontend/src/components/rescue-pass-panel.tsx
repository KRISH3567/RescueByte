"use client";

import React, { useState } from "react";
import { MapPin, TicketCheck } from "lucide-react";
import { apiFetch, ApiError } from "@/lib/api-client";

interface RedeemResponse {
  id: number;
  rescue_pass_id: number;
  donation_id: number;
  qty_kg: number;
  amount_inr: number;
  distance_meters: number;
  redemption_day_ist: string;
}

export function RescuePassRedeemPanel({
  donationId,
  defaultLat,
  defaultLng,
  onRedeemed,
}: {
  donationId: number;
  defaultLat: number | null;
  defaultLng: number | null;
  onRedeemed: () => void;
}) {
  const [qrToken, setQrToken] = useState("");
  const [passUuid, setPassUuid] = useState("");
  const [pin, setPin] = useState("");
  const [qtyKg, setQtyKg] = useState("1.0");
  const [lat, setLat] = useState(defaultLat !== null ? String(defaultLat) : "");
  const [lng, setLng] = useState(defaultLng !== null ? String(defaultLng) : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<RedeemResponse | null>(null);

  const useBrowserGps = () => {
    if (!navigator.geolocation) {
      setError("Browser GPS unavailable; shop coordinates remain set.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(pos.coords.latitude.toFixed(6));
        setLng(pos.coords.longitude.toFixed(6));
      },
      () => setError("Could not read device GPS."),
    );
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setReceipt(null);
    setBusy(true);
    try {
      const res = await apiFetch<RedeemResponse>("/api/v1/rescue-passes/redeem", {
        method: "POST",
        body: JSON.stringify({
          donation_id: donationId,
          qr_token: qrToken.trim() || null,
          pass_uuid: passUuid.trim() || null,
          pin: pin.trim() || null,
          qty_kg: Number(qtyKg),
          scanner_lat: Number(lat),
          scanner_lng: Number(lng),
        }),
      });
      setReceipt(res);
      setQrToken("");
      setPin("");
      onRedeemed();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not redeem RescuePass.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={submit}
      className="space-y-4 rounded-xl border border-[#DCE0DD] bg-white p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCE0DD] pb-3">
        <div>
          <h3 className="flex items-center gap-2 text-lg font-medium text-[#141715]">
            <TicketCheck className="h-4 w-4 text-[#134E32]" strokeWidth={1.75} />
            Counter RescuePass Scan (Shop GPS Lock ≤ 150 m)
          </h3>
          <p className="mt-0.5 text-xs text-[#48504B]">
            Verify an NGO-issued beneficiary QR token or Pass UUID + PIN at your shop counter (max 2/day IST, ≤ 1.5 kg/slot).
          </p>
        </div>
        <button
          type="button"
          onClick={useBrowserGps}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[#DCE0DD] bg-[#F8FAF9] px-3 text-xs font-medium text-[#141715] hover:border-[#134E32]"
        >
          <MapPin className="h-3.5 w-3.5 text-[#134E32]" strokeWidth={1.75} />
          Sync Counter GPS
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-xs sm:col-span-2">
          <span className="font-medium text-[#141715]">Signed QR Token (or leave empty to use Pass UUID + PIN)</span>
          <input
            type="text"
            value={qrToken}
            onChange={(e) => setQrToken(e.target.value)}
            placeholder="Paste HMAC-signed QR token..."
            className="mt-1 block h-10 w-full px-3 font-code text-xs"
          />
        </label>
        <label className="block text-xs">
          <span className="font-medium text-[#141715]">Backup Pass UUID</span>
          <input
            type="text"
            value={passUuid}
            onChange={(e) => setPassUuid(e.target.value)}
            placeholder="e.g. rp-demo-..."
            className="mt-1 block h-10 w-full px-3 font-code text-xs"
          />
        </label>
        <label className="block text-xs">
          <span className="font-medium text-[#141715]">Beneficiary PIN</span>
          <input
            type="password"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder="4–12 digit PIN"
            className="mt-1 block h-10 w-full px-3 text-xs"
          />
        </label>
        <label className="block text-xs">
          <span className="font-medium text-[#141715]">Slot Qty (kg, max 1.5)</span>
          <input
            type="number"
            step="0.1"
            min="0.1"
            max="1.5"
            required
            value={qtyKg}
            onChange={(e) => setQtyKg(e.target.value)}
            className="mt-1 block h-10 w-full px-3 text-xs tabular-nums"
          />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="block text-xs">
            <span className="font-medium text-[#141715]">Counter Lat</span>
            <input
              type="number"
              step="any"
              required
              value={lat}
              onChange={(e) => setLat(e.target.value)}
              className="mt-1 block h-10 w-full px-2.5 text-xs tabular-nums"
            />
          </label>
          <label className="block text-xs">
            <span className="font-medium text-[#141715]">Counter Lng</span>
            <input
              type="number"
              step="any"
              required
              value={lng}
              onChange={(e) => setLng(e.target.value)}
              className="mt-1 block h-10 w-full px-2.5 text-xs tabular-nums"
            />
          </label>
        </div>
      </div>

      {error && (
        <p role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]">
          {error}
        </p>
      )}
      {receipt && (
        <p className="rounded-lg border border-[#BBF7D0] bg-[#ECFDF3] px-3 py-2 text-xs font-medium text-[#166534]">
          Redeemed {receipt.qty_kg.toFixed(1)} kg (₹{receipt.amount_inr.toFixed(2)}) · {receipt.distance_meters.toFixed(0)} m from shop · Day {receipt.redemption_day_ist}
        </p>
      )}

      <button
        type="submit"
        disabled={busy}
        className="min-h-10 rounded-lg bg-[#134E32] px-4 text-xs font-semibold text-white hover:bg-[#0D3824] disabled:opacity-50"
      >
        {busy ? "Verifying RescuePass..." : "Redeem RescuePass at Counter"}
      </button>
    </form>
  );
}
