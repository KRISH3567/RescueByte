"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Clock, RotateCcw } from "lucide-react";
import { apiFetch, ApiError } from "@/lib/api-client";
import { OrganizationDto, useAuth, UserDto } from "@/lib/auth-context";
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
  const [users, setUsers] = useState<UserDto[]>([]);
  const [audits, setAudits] = useState<AuditRow[]>([]);
  const [confirmReset, setConfirmReset] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!session) return;
    try {
      const [oList, uList, aList] = await Promise.all([
        apiFetch<OrganizationDto[]>("/api/v1/admin/organizations"),
        apiFetch<UserDto[]>("/api/v1/admin/users"),
        apiFetch<AuditRow[]>("/api/v1/admin/audit?limit=40"),
      ]);
      setOrgs(oList);
      setUsers(uList);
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
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#DCE0DD] pb-5">
          <div>
            <h1 className="font-display text-3xl font-medium tracking-[-0.02em] text-[#141715]">
              Organizations, volunteers & audit log
            </h1>
            <p className="mt-1.5 text-sm text-[#48504B]">
              Verify donor shops and partner NGOs, view active volunteers, and inspect recorded rescue transitions.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs font-medium">
            <Link
              href="/review"
              className="inline-flex items-center gap-1 rounded-lg border border-[#DCE0DD] bg-white px-3 py-2 text-[#141715] hover:border-[#134E32]"
            >
              Review queue
              <ArrowRight className="h-3.5 w-3.5 text-[#134E32]" strokeWidth={1.75} />
            </Link>
            <Link
              href="/reports"
              className="inline-flex items-center gap-1 rounded-lg bg-[#134E32] px-3.5 py-2 text-white hover:bg-[#0D3824]"
            >
              Reports & EOD CSV
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
            </Link>
          </div>
        </div>

        {error && (
          <p role="alert" className="rounded-lg bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 text-sm text-[#991B1B]">
            {error}
          </p>
        )}
        {msg && (
          <p className="rounded-lg bg-[#ECFDF5] border border-[#BBF7D0] px-4 py-3 text-sm text-[#166534]">
            {msg}
          </p>
        )}

        {session?.demo_mode && (
          <section className="space-y-4 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-lg font-medium text-[#92400E]">
                <Clock className="h-4 w-4 text-[#D97706]" strokeWidth={1.5} aria-hidden="true" />
                Demo clock and database controls
              </h2>
              <span className="text-xs font-medium text-[#92400E] tabular-nums">
                Offset: {session.clock_offset_minutes} min
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => shiftClock(15)}
                className="min-h-10 rounded-lg border border-[#D8D4CC] bg-[#EFECE6] px-3.5 text-sm text-[#141917]"
              >
                +15 min
              </button>
              <button
                type="button"
                onClick={() => shiftClock(60)}
                className="min-h-10 rounded-lg border border-[#D8D4CC] bg-[#EFECE6] px-3.5 text-sm text-[#141917]"
              >
                +60 min
              </button>
              <button
                type="button"
                onClick={() => shiftClock(0, true)}
                className="min-h-10 rounded-lg border border-[#D8D4CC] bg-[#EFECE6] px-3.5 text-sm text-[#141917]"
              >
                Reset clock
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-4 border-t border-[#DCE0DD] pt-4">
              <label className="inline-flex items-center gap-2 text-xs text-[#4A554E]">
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
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-[#F87171] px-4 text-xs font-semibold text-[#FFFFFF]"
              >
                <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                Reset demo seed
              </button>
            </div>
          </section>
        )}

        <section className="border border-[#DCE0DD] bg-[#FFFFFF] rounded-xl">
          <div className="border-b border-[#DCE0DD] px-6 py-4">
            <h2 className="text-lg font-medium text-[#141917]">Organizations</h2>
          </div>
          <div className="divide-y divide-[#DCE0DD]">
            {orgs.map((o) => (
              <div key={o.id} className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 text-sm">
                <div>
                  <div className="font-medium text-[#141917]">{o.name}</div>
                  <div className="mt-0.5 text-xs text-[#4A554E] tabular-nums">
                    {o.org_type === "NGO" ? "NGO" : o.org_type === "DONOR" ? "Donor" : "Platform"} ({o.verified_status.toLowerCase()})
                    {o.fssai_number ? `, FSSAI ${o.fssai_number}` : ""}, {o.area_hint}
                  </div>
                </div>
                {session?.user.role === "ADMIN" && o.org_type !== "PLATFORM" && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setVerification(o.id, "VERIFIED")}
                      className="min-h-10 rounded-lg bg-[#134E32] px-3.5 text-xs font-semibold text-[#FFFFFF] hover:bg-[#0D3824]"
                    >
                      Verify
                    </button>
                    <button
                      type="button"
                      onClick={() => setVerification(o.id, "SUSPENDED")}
                      className="min-h-10 rounded-lg bg-[#FEF2F2] border border-[#FECACA] px-3.5 text-xs font-medium text-[#991B1B] hover:bg-[#F87171]/25"
                    >
                      Suspend
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>

        <section className="border border-[#DCE0DD] bg-[#FFFFFF] rounded-xl">
          <div className="flex items-center justify-between border-b border-[#DCE0DD] px-6 py-4">
            <h2 className="text-lg font-medium text-[#141715]">Registered volunteers & operators</h2>
            <span className="font-num text-xs text-[#6A726D] tabular-nums">{users.length} accounts</span>
          </div>
          <div className="divide-y divide-[#DCE0DD]">
            {users.map((u) => (
              <div key={u.id} className="flex flex-wrap items-center justify-between gap-4 px-6 py-3.5 text-sm">
                <div>
                  <div className="font-medium text-[#141715]">{u.full_name}</div>
                  <div className="font-num text-xs text-[#48504B]">{u.email}</div>
                </div>
                <span className="rounded-md bg-[#F4F5F4] px-2.5 py-1 text-xs font-medium text-[#134E32]">
                  {formatRoleLabel(u.role)}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="border border-[#DCE0DD] bg-[#FFFFFF] rounded-xl">
          <div className="border-b border-[#DCE0DD] px-6 py-4">
            <h2 className="text-lg font-medium text-[#141917]">Audit log</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#DCE0DD] text-xs text-[#4A554E]">
                <tr>
                  <th className="px-6 py-3 font-medium">Time (IST)</th>
                  <th className="px-6 py-3 font-medium">Actor</th>
                  <th className="px-6 py-3 font-medium">Action</th>
                  <th className="px-6 py-3 font-medium">State transition</th>
                  <th className="px-6 py-3 font-medium">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE0DD]">
                {audits.map((a) => (
                  <tr key={a.id} className="hover:bg-[#F6F5F0]">
                    <td className="px-6 py-3 text-xs text-[#4A554E] tabular-nums">{formatIST(a.created_at)}</td>
                    <td className="px-6 py-3 text-xs text-[#141917]">{formatRoleLabel(a.actor_role)}</td>
                    <td className="px-6 py-3 text-xs font-medium text-[#141917]">
                      {formatAuditAction(a.action)}
                      {a.donation_id ? ` (Batch ${a.donation_id})` : ""}
                    </td>
                    <td className="px-6 py-3 text-xs text-[#4A554E]">
                      {formatStatusLabel(a.old_state)} to {formatStatusLabel(a.new_state)}
                    </td>
                    <td className="px-6 py-3 text-xs text-[#4A554E]">{a.reason || "—"}</td>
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
