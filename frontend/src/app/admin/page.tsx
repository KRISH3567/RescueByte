"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Clock, RotateCcw } from "lucide-react";
import { apiFetch, ApiError } from "@/lib/api-client";
import { OrganizationDto, useAuth } from "@/lib/auth-context";
import {
  formatAuditAction,
  formatIST,
  formatRoleLabel,
  formatStatusLabel,
} from "@/lib/format";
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
      <div className="space-y-8">
        <div className="border-b border-[rgba(243,239,230,0.09)] pb-5">
          <h1 className="font-display text-3xl text-[#F3EFE6]">Organizations and audit log</h1>
          <p className="mt-1.5 text-sm text-[#A8A095]">
            Manage participating kitchens and NGO verification status, and inspect recorded state changes.
          </p>
        </div>

        {error && (
          <p role="alert" className="rounded-lg bg-[#F87171]/15 px-4 py-3 text-sm text-[#FCA5A5]">
            {error}
          </p>
        )}
        {msg && (
          <p className="rounded-lg bg-[#6EE7B7]/12 px-4 py-3 text-sm text-[#6EE7B7]">
            {msg}
          </p>
        )}

        {session?.demo_mode && (
          <section className="space-y-4 rounded-xl border border-[rgba(245,158,11,0.28)] bg-[#151310] p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-lg font-medium text-[#F59E0B]">
                <Clock className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                Demo clock and database controls
              </h2>
              <span className="text-xs text-[#F59E0B] tabular-nums">
                Offset: {session.clock_offset_minutes} min
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => shiftClock(15)}
                className="min-h-10 rounded-lg border border-[rgba(243,239,230,0.18)] bg-[#1D1A16] px-3.5 text-sm text-[#F3EFE6]"
              >
                +15 min
              </button>
              <button
                type="button"
                onClick={() => shiftClock(60)}
                className="min-h-10 rounded-lg border border-[rgba(243,239,230,0.18)] bg-[#1D1A16] px-3.5 text-sm text-[#F3EFE6]"
              >
                +60 min
              </button>
              <button
                type="button"
                onClick={() => shiftClock(0, true)}
                className="min-h-10 rounded-lg border border-[rgba(243,239,230,0.18)] bg-[#1D1A16] px-3.5 text-sm text-[#F3EFE6]"
              >
                Reset clock
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-4 border-t border-[rgba(243,239,230,0.09)] pt-4">
              <label className="inline-flex items-center gap-2 text-xs text-[#A8A095]">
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
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[#F87171] px-4 text-xs font-semibold text-[#0D0C0A]"
              >
                <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                Reset demo seed
              </button>
            </div>
          </section>
        )}

        <section className="rounded-xl border border-[rgba(243,239,230,0.09)] bg-[#151310]">
          <div className="border-b border-[rgba(243,239,230,0.09)] px-6 py-4">
            <h2 className="text-lg font-medium text-[#F3EFE6]">Organizations</h2>
          </div>
          <div className="divide-y divide-[rgba(243,239,230,0.08)]">
            {orgs.map((o) => (
              <div key={o.id} className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 text-sm">
                <div>
                  <div className="font-medium text-[#F3EFE6]">{o.name}</div>
                  <div className="mt-0.5 text-xs text-[#A8A095] tabular-nums">
                    {o.org_type === "NGO" ? "NGO" : o.org_type === "DONOR" ? "Donor" : "Platform"} ({o.verified_status.toLowerCase()})
                    {o.fssai_number ? `, FSSAI ${o.fssai_number}` : ""}, {o.area_hint}
                  </div>
                </div>
                {session?.user.role === "ADMIN" && o.org_type !== "PLATFORM" && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setVerification(o.id, "VERIFIED")}
                      className="min-h-10 rounded-lg bg-[#C9A461] px-3.5 text-xs font-semibold text-[#0D0C0A] hover:bg-[#D6B472]"
                    >
                      Verify
                    </button>
                    <button
                      type="button"
                      onClick={() => setVerification(o.id, "SUSPENDED")}
                      className="min-h-10 rounded-lg bg-[#F87171]/15 px-3.5 text-xs font-medium text-[#FCA5A5] hover:bg-[#F87171]/25"
                    >
                      Suspend
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-xl border border-[rgba(243,239,230,0.09)] bg-[#151310]">
          <div className="border-b border-[rgba(243,239,230,0.09)] px-6 py-4">
            <h2 className="text-lg font-medium text-[#F3EFE6]">Audit log</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[rgba(243,239,230,0.09)] text-xs text-[#A8A095]">
                <tr>
                  <th className="px-6 py-3 font-medium">Time (IST)</th>
                  <th className="px-6 py-3 font-medium">Actor</th>
                  <th className="px-6 py-3 font-medium">Action</th>
                  <th className="px-6 py-3 font-medium">State transition</th>
                  <th className="px-6 py-3 font-medium">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[rgba(243,239,230,0.08)]">
                {audits.map((a) => (
                  <tr key={a.id} className="hover:bg-white/[0.02]">
                    <td className="px-6 py-3 text-xs text-[#A8A095] tabular-nums">{formatIST(a.created_at)}</td>
                    <td className="px-6 py-3 text-xs text-[#F3EFE6]">{formatRoleLabel(a.actor_role)}</td>
                    <td className="px-6 py-3 text-xs font-medium text-[#F3EFE6]">
                      {formatAuditAction(a.action)}
                      {a.donation_id ? ` (Batch ${a.donation_id})` : ""}
                    </td>
                    <td className="px-6 py-3 text-xs text-[#A8A095]">
                      {formatStatusLabel(a.old_state)} to {formatStatusLabel(a.new_state)}
                    </td>
                    <td className="px-6 py-3 text-xs text-[#A8A095]">{a.reason || "—"}</td>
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
