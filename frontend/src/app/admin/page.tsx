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
        <div className="border-b border-[#E7E5E4] pb-4">
          <h1 className="text-2xl font-semibold text-[#1C2420]">Admin, verification & demo controls</h1>
          <p className="mt-1 text-sm text-[#5F6B63]">
            Verify organizations, inspect the append-only audit log, and control the demo server clock when DEMO_MODE=true.
          </p>
        </div>

        {error && (
          <p role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF3F2] px-4 py-3 text-xs text-[#B42318]">
            {error}
          </p>
        )}
        {msg && (
          <p className="rounded-lg border border-[#BBF7D0] bg-[#ECFDF3] px-4 py-3 text-xs text-[#14532D]">
            {msg}
          </p>
        )}

        {session?.demo_mode && (
          <section className="space-y-4 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-semibold text-[#92400E]">
                <Clock className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                Demo server clock & reset (Demo simulated)
              </h2>
              <span className="font-mono-tabular text-xs text-[#92400E]">
                Offset: {session.clock_offset_minutes} min
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => shiftClock(15)}
                className="min-h-10 rounded-lg border border-[#E7E5E4] bg-white px-3 text-xs font-medium text-[#1C2420]"
              >
                +15 min
              </button>
              <button
                type="button"
                onClick={() => shiftClock(60)}
                className="min-h-10 rounded-lg border border-[#E7E5E4] bg-white px-3 text-xs font-medium text-[#1C2420]"
              >
                +60 min
              </button>
              <button
                type="button"
                onClick={() => shiftClock(0, true)}
                className="min-h-10 rounded-lg border border-[#E7E5E4] bg-white px-3 text-xs font-medium text-[#1C2420]"
              >
                Reset clock
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-3 border-t border-[#FDE68A] pt-3">
              <label className="inline-flex items-center gap-2 text-xs text-[#92400E]">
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
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[#B42318] px-3 text-xs font-medium text-white"
              >
                <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                Reset demo seed
              </button>
            </div>
          </section>
        )}

        <section className="rounded-xl border border-[#E7E5E4] bg-white">
          <div className="border-b border-[#E7E5E4] px-5 py-3.5 text-base font-semibold text-[#1C2420]">
            Organizations & FSSAI numbers
          </div>
          <div className="divide-y divide-[#E7E5E4]">
            {orgs.map((o) => (
              <div key={o.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-xs">
                <div>
                  <div className="font-medium text-[#1C2420]">{o.name}</div>
                  <div className="font-mono-tabular text-[#5F6B63]">
                    {o.org_type} · {o.verified_status} · FSSAI: {o.fssai_number || "N/A"} · {o.area_hint}
                  </div>
                </div>
                {session?.user.role === "ADMIN" && o.org_type !== "PLATFORM" && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setVerification(o.id, "VERIFIED")}
                      className="min-h-9 rounded-lg bg-[#14532D] px-3 text-xs font-medium text-white"
                    >
                      Verify
                    </button>
                    <button
                      type="button"
                      onClick={() => setVerification(o.id, "SUSPENDED")}
                      className="min-h-9 rounded-lg border border-[#E7E5E4] bg-white px-3 text-xs font-medium text-[#B42318]"
                    >
                      Suspend
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-xl border border-[#E7E5E4] bg-white">
          <div className="border-b border-[#E7E5E4] px-5 py-3.5 text-base font-semibold text-[#1C2420]">
            Append-only audit trail
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E7E5E4] bg-[#F4F2ED] text-[#5F6B63]">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Time (IST)</th>
                  <th className="px-4 py-2.5 font-medium">Actor</th>
                  <th className="px-4 py-2.5 font-medium">Action</th>
                  <th className="px-4 py-2.5 font-medium">Transition</th>
                  <th className="px-4 py-2.5 font-medium">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7E5E4]">
                {audits.map((a) => (
                  <tr key={a.id}>
                    <td className="px-4 py-2.5 font-mono-tabular text-[#5F6B63]">{formatIST(a.created_at)}</td>
                    <td className="px-4 py-2.5 font-mono-tabular">{a.actor_role}</td>
                    <td className="px-4 py-2.5 font-medium text-[#1C2420]">
                      {a.action} {a.donation_id ? `(#${a.donation_id})` : ""}
                    </td>
                    <td className="px-4 py-2.5 font-mono-tabular text-[#5F6B63]">
                      {a.old_state || "—"} → {a.new_state || "—"}
                    </td>
                    <td className="px-4 py-2.5 text-[#5F6B63]">{a.reason || "—"}</td>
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
