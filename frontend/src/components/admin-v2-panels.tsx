"use client";

import React, { useCallback, useEffect, useState } from "react";
import { apiFetch, ApiError } from "@/lib/api-client";
import type { AuthMeDto } from "@/lib/auth-context";
import { formatIST } from "@/lib/format";
import type { RescuePassDto, WalletTxDto } from "@/lib/types";

interface MandiCeilingRow {
  id: number;
  category: string;
  item_name: string;
  max_retail_per_kg_inr: number;
  max_40pct_asking_per_kg_inr: number;
  city_zone: string;
  effective_week: string;
}

interface SecurityAuditRow {
  id: number;
  event_type: string;
  severity: string;
  actor_role: string;
  target_table: string;
  entry_sha256: string;
  created_at: string;
}

export function AdminV2Panels({
  session,
  onNotify,
  onError,
}: {
  session: AuthMeDto | null;
  onNotify: (msg: string) => void;
  onError: (err: string) => void;
}) {
  const [ceilings, setCeilings] = useState<MandiCeilingRow[]>([]);
  const [ledger, setLedger] = useState<WalletTxDto[]>([]);
  const [passes, setPasses] = useState<RescuePassDto[]>([]);
  const [secLogs, setSecLogs] = useState<SecurityAuditRow[]>([]);
  const [mintedQr, setMintedQr] = useState<{ passId: number; qr_token: string } | null>(null);

  const [itemCat, setItemCat] = useState("Produce");
  const [itemName, setItemName] = useState("");
  const [maxRetail, setMaxRetail] = useState("100");
  const [rpAlias, setRpAlias] = useState("");
  const [rpPhone, setRpPhone] = useState("");
  const [rpPin, setRpPin] = useState("");

  const isAdmin = session?.user.role === "ADMIN";
  const canIssuePass = isAdmin || (session?.user.account_subtype === "verified_ngo" && session.organization.is_verified);

  const loadPanels = useCallback(async () => {
    try {
      const m = await apiFetch<MandiCeilingRow[]>("/api/v1/admin/mandi-ceilings");
      setCeilings(m);
      if (!session) return;
      const w = await apiFetch<WalletTxDto[]>("/api/v1/payments/ledger");
      setLedger(w);
      if (canIssuePass) {
        const rp = await apiFetch<RescuePassDto[]>("/api/v1/rescue-passes");
        setPasses(rp);
      }
      if (isAdmin) {
        const s = await apiFetch<SecurityAuditRow[]>("/api/v1/admin/audit-logs?limit=25");
        setSecLogs(s);
      }
    } catch {
      // non-admin tabs handled cleanly
    }
  }, [session, canIssuePass, isAdmin]);

  useEffect(() => {
    void loadPanels();
  }, [loadPanels]);

  const upsertCeiling = async (e: React.FormEvent) => {
    e.preventDefault();
    onError("");
    try {
      await apiFetch("/api/v1/admin/mandi-ceilings", {
        method: "POST",
        body: JSON.stringify({
          category: itemCat.trim(),
          item_name: itemName.trim(),
          max_retail_per_kg_inr: Number(maxRetail),
          city_zone: "Bengaluru",
          effective_week: "2026-W49",
        }),
      });
      setItemName("");
      onNotify("Saved weekly Mandi retail ceiling & 40% asking cap.");
      await loadPanels();
    } catch (err) {
      onError(err instanceof ApiError ? err.message : "Could not save Mandi ceiling.");
    }
  };

  const runNightlyPayout = async () => {
    onError("");
    try {
      const res = await apiFetch<{
        batch_payout_id: string;
        paid_count: number;
        skipped_paused: number;
        total_paid_inr: number;
      }>("/api/v1/payments/nightly-payout", { method: "POST" });
      onNotify(
        `Nightly payout ${res.batch_payout_id}: settled ${res.paid_count} orders (₹${Number(res.total_paid_inr || 0).toFixed(2)}).`,
      );
      await loadPanels();
    } catch (err) {
      onError(err instanceof ApiError ? err.message : "Could not run nightly payout.");
    }
  };

  const issuePass = async (e: React.FormEvent) => {
    e.preventDefault();
    onError("");
    try {
      await apiFetch("/api/v1/rescue-passes", {
        method: "POST",
        body: JSON.stringify({
          beneficiary_alias: rpAlias.trim(),
          phone: rpPhone.trim(),
          pin: rpPin.trim(),
          home_lat: session?.organization.latitude ?? 12.9784,
          home_lng: session?.organization.longitude ?? 77.6105,
          funded_balance_inr: 0,
          daily_limit: 2,
        }),
      });
      setRpAlias("");
      setRpPhone("");
      setRpPin("");
      onNotify("Issued verified RescuePass (quota locked to max 2/day IST).");
      await loadPanels();
    } catch (err) {
      onError(err instanceof ApiError ? err.message : "Could not issue RescuePass.");
    }
  };

  const mintQr = async (passId: number) => {
    onError("");
    try {
      const res = await apiFetch<{ qr_token: string }>(`/api/v1/rescue-passes/${passId}/qr`, { method: "POST" });
      setMintedQr({ passId, qr_token: res.qr_token });
      onNotify(`Minted single-use HMAC QR token for RescuePass #${passId}.`);
    } catch (err) {
      onError(err instanceof ApiError ? err.message : "Could not mint QR token.");
    }
  };

  return (
    <div className="space-y-8">
      <section className="rounded-xl border border-[#DCE0DD] bg-white p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCE0DD] pb-3">
          <h2 className="text-lg font-medium text-[#141715]">Weekly Mandi Price Ceilings (40% Hard Cap Reference)</h2>
          <span className="font-num text-xs text-[#6A726D]">{ceilings.length} items</span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {ceilings.map((c) => (
            <div key={c.id} className="rounded-lg border border-[#DCE0DD] bg-[#F8FAF9] px-3.5 py-2.5 text-xs">
              <div className="font-medium text-[#141715]">{c.item_name} ({c.category})</div>
              <div className="mt-1 font-num text-[#134E32] tabular-nums">
                MRP ≤ ₹{c.max_retail_per_kg_inr}/kg · 40% Cap ₹{c.max_40pct_asking_per_kg_inr}/kg
              </div>
            </div>
          ))}
        </div>
        {isAdmin && (
          <form onSubmit={upsertCeiling} className="grid gap-2.5 border-t border-[#DCE0DD] pt-4 sm:grid-cols-4">
            <input type="text" required value={itemCat} onChange={(e) => setItemCat(e.target.value)} placeholder="Category" className="h-10 px-3 text-xs" />
            <input type="text" required value={itemName} onChange={(e) => setItemName(e.target.value)} placeholder="Item name" className="h-10 px-3 text-xs" />
            <input type="number" required min={1} value={maxRetail} onChange={(e) => setMaxRetail(e.target.value)} placeholder="MRP ₹/kg" className="h-10 px-3 text-xs tabular-nums" />
            <button type="submit" className="min-h-10 rounded-lg bg-[#134E32] px-4 text-xs font-semibold text-white">Save Mandi Ceiling</button>
          </form>
        )}
      </section>

      {canIssuePass && (
        <section className="rounded-xl border border-[#DCE0DD] bg-white p-6 space-y-4">
          <div className="border-b border-[#DCE0DD] pb-3">
            <h2 className="text-lg font-medium text-[#141715]">RescuePass Beneficiary Issuance (Max 2/Day)</h2>
          </div>
          <form onSubmit={issuePass} className="grid gap-2.5 sm:grid-cols-4">
            <input type="text" required value={rpAlias} onChange={(e) => setRpAlias(e.target.value)} placeholder="Beneficiary alias" className="h-10 px-3 text-xs" />
            <input type="tel" required value={rpPhone} onChange={(e) => setRpPhone(e.target.value)} placeholder="Phone (+91...)" className="h-10 px-3 text-xs" />
            <input type="password" required minLength={4} value={rpPin} onChange={(e) => setRpPin(e.target.value)} placeholder="Counter PIN (4+ digits)" className="h-10 px-3 text-xs" />
            <button type="submit" className="min-h-10 rounded-lg bg-[#134E32] px-4 text-xs font-semibold text-white">Issue RescuePass</button>
          </form>
          {mintedQr && (
            <div className="rounded-lg border border-[#BBF7D0] bg-[#ECFDF3] p-3 text-xs text-[#166534]">
              <div className="font-semibold">Single-Use Signed QR Token (Pass #{mintedQr.passId}):</div>
              <code className="mt-1 block break-all font-code text-[11px]">{mintedQr.qr_token}</code>
            </div>
          )}
          <div className="divide-y divide-[#DCE0DD] border-t border-[#DCE0DD]">
            {passes.map((rp) => (
              <div key={rp.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs">
                <div>
                  <span className="font-medium text-[#141715]">{rp.beneficiary_alias}</span>
                  <span className="ml-2 font-code text-[#6A726D]">{rp.qr_pass_uuid}</span>
                </div>
                <button type="button" onClick={() => mintQr(rp.id)} className="min-h-8 rounded-md border border-[#134E32] px-3 text-xs font-medium text-[#134E32] hover:bg-[#ECFDF3]">
                  Mint Single-Use QR
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {session && (
        <section className="rounded-xl border border-[#DCE0DD] bg-white p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCE0DD] pb-3">
            <h2 className="text-lg font-medium text-[#141715]">Demo Gateway Escrow &amp; Payout Ledger</h2>
            {isAdmin && (
              <button type="button" onClick={runNightlyPayout} className="min-h-9 rounded-lg bg-[#E59F3E] px-3.5 text-xs font-semibold text-[#111A15] hover:bg-[#EDA94C]">
                Run Nightly Payout Batch
              </button>
            )}
          </div>
          {ledger.length === 0 ? (
            <p className="text-xs text-[#48504B]">No paid escrow transactions recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#DCE0DD] text-[#48504B]">
                  <tr>
                    <th className="py-2 pr-4 font-medium">Order</th>
                    <th className="py-2 pr-4 font-medium">Gross</th>
                    <th className="py-2 pr-4 font-medium">Fee</th>
                    <th className="py-2 pr-4 font-medium">Net Payout</th>
                    <th className="py-2 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE0DD] tabular-nums">
                  {ledger.map((t) => (
                    <tr key={t.id}>
                      <td className="py-2 pr-4 font-code">{t.pg_order_id || `FREE-${t.id}`}</td>
                      <td className="py-2 pr-4">₹{t.gross_amt.toFixed(2)}</td>
                      <td className="py-2 pr-4">₹{t.platform_fee.toFixed(2)}</td>
                      <td className="py-2 pr-4">₹{t.net_payout.toFixed(2)}</td>
                      <td className="py-2 font-medium text-[#134E32]">{t.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {isAdmin && secLogs.length > 0 && (
        <section className="rounded-xl border border-[#DCE0DD] bg-white p-6 space-y-3">
          <h2 className="border-b border-[#DCE0DD] pb-3 text-lg font-medium text-[#141715]">Immutable SHA-256 Security AuditLog</h2>
          <div className="divide-y divide-[#DCE0DD] text-xs">
            {secLogs.map((row) => (
              <div key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="font-medium text-[#141715]">{row.event_type} · {row.severity} ({row.target_table})</span>
                <span className="font-code text-[11px] text-[#6A726D]">{row.entry_sha256.slice(0, 14)}… · {formatIST(row.created_at)}</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
