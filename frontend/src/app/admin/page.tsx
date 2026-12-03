"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Clock, RotateCcw } from "lucide-react";
import { apiFetch, ApiError } from "@/lib/api-client";
import { OrganizationDto, useAuth } from "@/lib/auth-context";
import { formatIST } from "@/lib/format";
import { AppShell } from "@/components/app-shell";

interface AuditRow {
  id: number;
  donation_id: number | null;
  actor_role: string;
  action: string;
  old_state: string | null;
  new_state: string | null;
  reason: string | null;
  created_at: string;
}

export default function AdminControlsPage() {
  const { session, refreshSession } = useAuth();
  const [orgs, setOrgs] = useState<OrganizationDto[]>([]);
  const [audits, setAudits] = useState<AuditRow[]>([]);
  const [confirmReset, setConfirmReset] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!session) return;
    try {
      const [oList, aList] = await Promise.all([
        apiFetch<OrganizationDto[]>("/api/v1/admin/organizations"),
        apiFetch<AuditRow[]>("/api/v1/admin/audit?limit=40"),
      ]);
      setOrgs(oList);
      setAudits(aList);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load admin controls.");
    }
  }, [session]);

  useEffect(() => {
    load();
  }, [load]);

  const setVerification = async (orgId: number, verified_status: "VERIFIED" | "SUSPENDED") => {
    setError("");
    try {
      await apiFetch(`/api/v1/admin/organizations/${orgId}`, {
        method: "PATCH",
        body: JSON.stringify({
          verified_status,
          reason: `Admin marked ${verified_status} via Admin Console`,
        }),
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not update organization.");
    }
  };

  const shiftClock = async (advance_minutes: number, reset = false) => {
    setError("");
    setMsg("");
    try {
      const res = await apiFetch<{ clock_offset_minutes: number; sweep: Record<string, number> }>(
        "/api/v1/demo/clock",
        {
          method: "POST",
          body: JSON.stringify(reset ? { reset: true } : { advance_minutes }),
        },
      );
      await refreshSession();
      await load();
      setMsg(`Server clock offset: ${res.clock_offset_minutes} min (timed out claims: ${res.sweep.timed_out_claims || 0})`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Demo clock update failed.");
    }
  };

  const resetDemo = async () => {
    if (!confirmReset) {
      setError("Tick the confirmation checkbox before resetting demo data.");
      return;
    }
    setError("");
    try {
      await apiFetch("/api/v1/demo/reset", {
        method: "POST",
        body: JSON.stringify({ confirm: true }),
      });
      setConfirmReset(false);
      await refreshSession();
      await load();
      setMsg("Demo database reset to clean initial seed.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Reset failed.");
    }
  };

  return (
    <AppShell onLiveRefresh={load}>
      <div className="space-y-6">
        <div className="border-b border-[rgba(243,239,230,0.14)] pb-4">
          <span className="font-mono-tabular text-[11px] uppercase tracking-[0.2em] text-[#C9A461]">
            Governance & Audit
          </span>
          <h1 className="mt-1 font-display text-3xl text-[#F3EFE6]">Admin & verification console</h1>
          <p className="mt-1 text-sm text-[#9E978B]">
            Verify organizations, inspect the append-only audit log, and control the demo server clock when DEMO_MODE=true.
          </p>
        </div>

        {error && (
          <p role="alert" className="border border-[rgba(248,113,113,0.4)] bg-[#181612] px-4 py-3 text-xs text-[#F87171]">
            {error}
          </p>
        )}
        {msg && (
          <p className="border border-[rgba(110,231,183,0.35)] bg-[#181612] px-4 py-3 text-xs text-[#6EE7B7]">
            {msg}
          </p>
        )}

        {session?.demo_mode && (
          <section className="space-y-4 border border-[rgba(245,158,11,0.38)] bg-[#181612] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 font-display text-lg text-[#F59E0B]">
                <Clock className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                Demo server clock & reset (Demo simulated)
              </h2>
              <span className="font-mono-tabular text-xs text-[#F59E0B]">
                Offset: {session.clock_offset_minutes} min
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => shiftClock(15)}
                className="min-h-10 border border-[rgba(243,239,230,0.2)] bg-[#11100D] px-3 text-xs font-medium text-[#F3EFE6]"
              >
                +15 min
              </button>
              <button
                type="button"
                onClick={() => shiftClock(60)}
                className="min-h-10 border border-[rgba(243,239,230,0.2)] bg-[#11100D] px-3 text-xs font-medium text-[#F3EFE6]"
              >
                +60 min
              </button>
              <button
                type="button"
                onClick={() => shiftClock(0, true)}
                className="min-h-10 border border-[rgba(243,239,230,0.2)] bg-[#11100D] px-3 text-xs font-medium text-[#F3EFE6]"
              >
                Reset clock
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-3 border-t border-[rgba(245,158,11,0.25)] pt-3">
              <label className="inline-flex items-center gap-2 text-xs text-[#F59E0B]">
                <input
                  type="checkbox"
                  checked={confirmReset}
                  onChange={(e) => setConfirmReset(e.target.checked)}
                />
                Confirm resetting demo database
              </label>
              <button
                type="button"
                onClick={resetDemo}
                className="inline-flex min-h-10 items-center gap-1.5 border border-[#F87171] bg-[#F87171] px-3 text-xs font-semibold text-[#0D0C0A]"
              >
                <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                Reset demo seed
              </button>
            </div>
          </section>
        )}

        <section className="border border-[rgba(243,239,230,0.14)] bg-[#11100D]">
          <div className="border-b border-[rgba(243,239,230,0.14)] px-5 py-3.5 font-display text-lg text-[#F3EFE6]">
            Organizations & FSSAI numbers
          </div>
          <div className="divide-y divide-[rgba(243,239,230,0.12)]">
            {orgs.map((o) => (
              <div key={o.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-xs">
                <div>
                  <div className="font-medium text-[#F3EFE6]">{o.name}</div>
                  <div className="font-mono-tabular text-[#9E978B]">
                    {o.org_type} · {o.verified_status} · FSSAI: {o.fssai_number || "N/A"} · {o.area_hint}
                  </div>
                </div>
                {session?.user.role === "ADMIN" && o.org_type !== "PLATFORM" && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setVerification(o.id, "VERIFIED")}
                      className="min-h-9 border border-[#C9A461] bg-[#C9A461] px-3 text-xs font-semibold text-[#0D0C0A]"
                    >
                      Verify
                    </button>
                    <button
                      type="button"
                      onClick={() => setVerification(o.id, "SUSPENDED")}
                      className="min-h-9 border border-[rgba(248,113,113,0.4)] bg-[#181612] px-3 text-xs font-medium text-[#F87171]"
                    >
                      Suspend
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>

        <section className="border border-[rgba(243,239,230,0.14)] bg-[#11100D]">
          <div className="border-b border-[rgba(243,239,230,0.14)] px-5 py-3.5 font-display text-lg text-[#F3EFE6]">
            Append-only audit trail
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[rgba(243,239,230,0.14)] bg-[#181612] text-[#9E978B]">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Time (IST)</th>
                  <th className="px-4 py-2.5 font-medium">Actor</th>
                  <th className="px-4 py-2.5 font-medium">Action</th>
                  <th className="px-4 py-2.5 font-medium">Transition</th>
                  <th className="px-4 py-2.5 font-medium">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[rgba(243,239,230,0.12)]">
                {audits.map((a) => (
                  <tr key={a.id}>
                    <td className="px-4 py-2.5 font-mono-tabular text-[#9E978B]">{formatIST(a.created_at)}</td>
                    <td className="px-4 py-2.5 font-mono-tabular">{a.actor_role}</td>
                    <td className="px-4 py-2.5 font-medium text-[#F3EFE6]">
                      {a.action} {a.donation_id ? `(#${a.donation_id})` : ""}
                    </td>
                    <td className="px-4 py-2.5 font-mono-tabular text-[#9E978B]">
                      {a.old_state || "—"} → {a.new_state || "—"}
                    </td>
                    <td className="px-4 py-2.5 text-[#9E978B]">{a.reason || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
