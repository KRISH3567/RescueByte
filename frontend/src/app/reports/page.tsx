"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Download, Mail, Printer, Send } from "lucide-react";
import { API_BASE, apiFetch, ApiError } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { IST_TZ, toLocalDateInputValue } from "@/lib/format";
import type { DashboardSummaryDto, EmailOwnerReportResponseDto } from "@/lib/types";
import { AppShell } from "@/components/app-shell";
import { StatusBadge } from "@/components/status-badge";

interface EODReportDto {
  date: string;
  timezone: string;
  rows: Array<{
    donation_id: number;
    food_name: string;
    donor_name: string;
    ngo_name: string;
    status: string;
    diet_type: string;
    declared_weight_kg: number;
    received_weight_kg: number;
    anchor_time_local: string;
    distributed_area: string | null;
  }>;
  totals: {
    total_listings: number;
    completed_rescues: number;
    rejected_listings: number;
    total_declared_kg: number;
    total_rescued_kg: number;
    estimated_servings: number;
  };
}

type FilterKey = "ALL" | "COMPLETED" | "ACTIVE" | "REJECTED";

export default function ReportsPage() {
  const { session } = useAuth();
  const [date, setDate] = useState(() => toLocalDateInputValue(new Date(), IST_TZ));
  const [tz, setTz] = useState(IST_TZ);
  const [filter, setFilter] = useState<FilterKey>("ALL");
  const [summary, setSummary] = useState<DashboardSummaryDto | null>(null);
  const [report, setReport] = useState<EODReportDto | null>(null);
  const [error, setError] = useState("");

  const [ownerNote, setOwnerNote] = useState("");
  const [emailBusy, setEmailBusy] = useState(false);
  const [emailResult, setEmailResult] = useState<EmailOwnerReportResponseDto | null>(null);

  const load = useCallback(async () => {
    if (!session) return;
    try {
      const [sum, rep] = await Promise.all([
        apiFetch<DashboardSummaryDto>("/api/v1/dashboard/summary"),
        apiFetch<EODReportDto>(`/api/v1/reports/eod?date=${encodeURIComponent(date)}&tz=${encodeURIComponent(tz)}`),
      ]);
      setSummary(sum);
      setReport(rep);
      setError("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load report.");
    }
  }, [session, date, tz]);

  useEffect(() => {
    load();
  }, [load]);

  const sendReportToOwner = async () => {
    setError("");
    setEmailResult(null);
    setEmailBusy(true);
    try {
      const res = await apiFetch<EmailOwnerReportResponseDto>("/api/v1/reports/email-owner", {
        method: "POST",
        body: JSON.stringify({
          date,
          tz,
          note: ownerNote.trim() || null,
        }),
      });
      setEmailResult(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to prepare owner email report.");
    } finally {
      setEmailBusy(false);
    }
  };

  const filteredRows = (report?.rows || []).filter((r) => {
    if (filter === "COMPLETED") return r.status === "COMPLETED";
    if (filter === "REJECTED") return ["REJECTED", "REJECTED_AT_PICKUP", "DELIVERY_FAILED", "CANCELLED", "EXPIRED"].includes(r.status);
    if (filter === "ACTIVE") return ["PENDING_REVIEW", "AVAILABLE", "CLAIMED", "INSPECTION_PASSED", "PICKED_UP"].includes(r.status);
    return true;
  });

  const declaredTotal = report?.totals.total_declared_kg || 0;
  const rescuedTotal = report?.totals.total_rescued_kg || 0;
  const recoveryPct = declaredTotal > 0 ? Math.min(100, Math.round((rescuedTotal / declaredTotal) * 100)) : 0;

  return (
    <AppShell fullBleed onLiveRefresh={load}>
      <section className="w-full border-b border-white/10 bg-[#10281B] text-[#F4F6F4]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-end justify-between gap-6 px-6 py-9 lg:px-8">
          <div className="max-w-2xl space-y-2">
            <p className="font-num text-xs font-medium tracking-[0.04em] uppercase text-[#C4D6CC]">
              Impact Analytics & Audit Reconciliation
            </p>
            <h1 className="font-display text-3xl font-medium leading-tight tracking-[-0.025em] text-white sm:text-4xl">
              Report management & impact ledger
            </h1>
            <p className="text-sm text-[#D8E3DC]">
              Measured weights verified during physical volunteer checks and one-time delivery handovers—ready for CSV export or owner analysis dispatch to ks19782008@gmail.com.
            </p>
          </div>

          <div className="no-print flex flex-wrap items-center gap-2.5">
            <input
              type="date"
              aria-label="Report date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="h-10 bg-white px-3 text-sm text-[#141715] tabular-nums"
            />
            <select
              aria-label="Report timezone"
              value={tz}
              onChange={(e) => setTz(e.target.value)}
              className="h-10 bg-white px-3 text-sm text-[#141715]"
            >
              <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
              <option value="UTC">UTC</option>
            </select>
            <a
              href={`${API_BASE}/api/v1/reports/eod.csv?date=${encodeURIComponent(date)}&tz=${encodeURIComponent(tz)}`}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-3.5 text-sm font-medium text-white hover:bg-white/20"
            >
              <Download className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              Export CSV
            </a>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#E59F3E] px-4 text-sm font-medium text-[#111A15] hover:bg-[#EDA94C]"
            >
              <Printer className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              Print
            </button>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl space-y-6 px-6 py-8 lg:px-8">
        {error && (
          <p role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]">
            {error}
          </p>
        )}

        {summary && (
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div className="rounded-2xl border border-[#DCE0DD] bg-white p-5 shadow-sm">
              <dt className="text-xs text-[#48504B]">Total rescued (measured)</dt>
              <dd className="mt-1 font-num text-2xl font-medium tracking-tight text-[#141715] tabular-nums">
                {summary.rescued_weight_kg.toFixed(1)} kg
              </dd>
            </div>
            <div className="rounded-2xl border border-[#DCE0DD] bg-white p-5 shadow-sm">
              <dt className="text-xs text-[#48504B]">Estimated servings</dt>
              <dd className="mt-1 font-num text-2xl font-medium tracking-tight text-[#141715] tabular-nums">
                {summary.estimated_servings.toFixed(0)}
              </dd>
            </div>
            <div className="rounded-2xl border border-[#DCE0DD] bg-white p-5 shadow-sm">
              <dt className="text-xs text-[#48504B]">Rejection rate</dt>
              <dd className="mt-1 font-num text-2xl font-medium tracking-tight text-[#141715] tabular-nums">
                {summary.rejection_rate !== null ? `${(summary.rejection_rate * 100).toFixed(0)}%` : "—"}
              </dd>
            </div>
            <div className="rounded-2xl border border-[#DCE0DD] bg-white p-5 shadow-sm">
              <dt className="text-xs text-[#48504B]">Median claim-to-delivery</dt>
              <dd className="mt-1 font-num text-2xl font-medium tracking-tight text-[#134E32] tabular-nums">
                {summary.median_claim_to_delivery_min !== null ? `${summary.median_claim_to_delivery_min} min` : "—"}
              </dd>
            </div>
          </dl>
        )}

        {/* Owner Full Analysis Email Dispatch */}
        <section className="no-print rounded-2xl border border-[#DCE0DD] bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-medium text-[#141715]">
                <Mail className="h-4 w-4 text-[#134E32]" strokeWidth={1.75} />
                <span>Dispatch full daily analysis to owner (ks19782008@gmail.com)</span>
              </div>
              <p className="text-xs text-[#48504B]">
                Compiles all batch metrics, weights, rejection counts, and audit statuses into one report for ks19782008@gmail.com.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <input
                type="text"
                value={ownerNote}
                onChange={(e) => setOwnerNote(e.target.value)}
                placeholder="Optional note for owner..."
                aria-label="Optional coordinator note for owner"
                className="h-10 w-56 px-3 text-xs"
              />
              <button
                type="button"
                disabled={emailBusy}
                onClick={sendReportToOwner}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#134E32] px-4 text-xs font-medium text-white hover:bg-[#0D3824] disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" strokeWidth={1.75} />
                {emailBusy ? "Preparing report..." : "Email full analysis to ks19782008@gmail.com"}
              </button>
            </div>
          </div>

          {emailResult && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#BBF7D0] bg-[#ECFDF3] px-4 py-3 text-xs text-[#14532D]">
              <span>
                {emailResult.delivered_via_smtp
                  ? `Full analysis delivered via SMTP to ${emailResult.recipient} for ${emailResult.report_date}.`
                  : `Report compiled & logged for ${emailResult.recipient} (${emailResult.report_date}).`}
              </span>
              <a
                href={emailResult.mailto_url}
                className="font-semibold underline hover:text-[#10281B]"
              >
                Open formatted report in Gmail / mail app →
              </a>
            </div>
          )}
        </section>

        {report && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#DCE0DD] bg-white p-5 shadow-sm">
              <div className="min-w-[240px] flex-1 space-y-2">
                <div className="flex items-baseline justify-between text-xs">
                  <span className="font-medium text-[#141715]">
                    Daily weight recovery ({rescuedTotal.toFixed(1)} / {declaredTotal.toFixed(1)} kg declared)
                  </span>
                  <span className="font-num font-semibold text-[#134E32] tabular-nums">{recoveryPct}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#EAECEB]">
                  <div
                    className="h-full rounded-full bg-[#134E32]"
                    style={{ width: `${recoveryPct}%` }}
                  />
                </div>
              </div>

              <div className="no-print flex flex-wrap gap-2">
                {(
                  [
                    ["ALL", `All (${report.rows.length})`],
                    ["COMPLETED", `Completed (${report.totals.completed_rescues})`],
                    ["ACTIVE", "In dispatch"],
                    ["REJECTED", `Rejected (${report.totals.rejected_listings})`],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setFilter(k)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                      filter === k
                        ? "bg-[#134E32] text-white"
                        : "border border-[#DCE0DD] bg-[#F4F5F4] text-[#48504B] hover:text-[#141715]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <section className="rounded-2xl border border-[#DCE0DD] bg-white shadow-sm overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCE0DD] px-5 py-4 text-sm">
                <h2 className="font-medium text-[#141715]">
                  Daily ledger ({report.date}, {report.timezone})
                </h2>
                <span className="font-num text-xs text-[#48504B] tabular-nums">
                  {report.totals.completed_rescues} completed rescues · {report.totals.total_rescued_kg} kg total
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-[#DCE0DD] bg-[#F8FAF9] text-xs text-[#48504B]">
                    <tr>
                      <th className="px-5 py-3 font-medium">Food item</th>
                      <th className="px-5 py-3 font-medium">Donor shop</th>
                      <th className="px-5 py-3 font-medium">NGO</th>
                      <th className="px-5 py-3 font-medium">Area</th>
                      <th className="px-5 py-3 font-medium">Status</th>
                      <th className="px-5 py-3 text-right font-medium">Declared (kg)</th>
                      <th className="px-5 py-3 text-right font-medium">Received (kg)</th>
                      <th className="no-print px-5 py-3 text-right font-medium">Audit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#DCE0DD]">
                    {filteredRows.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="px-5 py-10 text-center text-[#48504B]">
                          No activity matching filter on {report.date} in {report.timezone}.
                        </td>
                      </tr>
                    ) : (
                      filteredRows.map((r) => (
                        <tr key={r.donation_id} className="hover:bg-[#EAECEB]/60">
                          <td className="px-5 py-3.5 font-medium text-[#141715]">{r.food_name}</td>
                          <td className="px-5 py-3.5 text-[#48504B]">{r.donor_name}</td>
                          <td className="px-5 py-3.5 text-[#48504B]">{r.ngo_name || "—"}</td>
                          <td className="px-5 py-3.5 text-[#48504B]">{r.distributed_area || "—"}</td>
                          <td className="px-5 py-3.5">
                            <StatusBadge status={r.status} />
                          </td>
                          <td className="px-5 py-3.5 text-right font-num text-[#141715] tabular-nums">
                            {r.declared_weight_kg.toFixed(1)}
                          </td>
                          <td className="px-5 py-3.5 text-right font-num text-[#141715] tabular-nums">
                            {r.received_weight_kg.toFixed(1)}
                          </td>
                          <td className="no-print px-5 py-3.5 text-right">
                            <Link
                              href={`/donations/${r.donation_id}`}
                              className="inline-flex items-center gap-1 text-xs font-medium text-[#134E32] hover:underline"
                            >
                              Proof
                              <ArrowRight className="h-3 w-3" strokeWidth={1.75} />
                            </Link>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}
      </div>
    </AppShell>
  );
}
