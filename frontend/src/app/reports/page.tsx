"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Download, Printer } from "lucide-react";
import { API_BASE, apiFetch, ApiError } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { IST_TZ, toLocalDateInputValue } from "@/lib/format";
import type { DashboardSummaryDto } from "@/lib/types";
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

export default function ReportsPage() {
  const { session } = useAuth();
  const [date, setDate] = useState(() => toLocalDateInputValue(new Date(), IST_TZ));
  const [tz, setTz] = useState(IST_TZ);
  const [summary, setSummary] = useState<DashboardSummaryDto | null>(null);
  const [report, setReport] = useState<EODReportDto | null>(null);
  const [error, setError] = useState("");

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

  return (
    <AppShell onLiveRefresh={load}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[rgba(243,239,230,0.14)] pb-4">
          <div>
            <span className="font-mono-tabular text-[11px] uppercase tracking-[0.2em] text-[#C9A461]">
              Audit & CSV
            </span>
            <h1 className="mt-1 font-display text-3xl text-[#F3EFE6]">Impact & daily EOD report</h1>
            <p className="mt-1 text-sm text-[#9E978B]">
              Derived strictly from stored database records. Running reports twice changes nothing.
            </p>
          </div>
          <div className="no-print flex flex-wrap items-center gap-2">
            <input
              type="date"
              aria-label="Report date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="h-10 px-3 font-mono-tabular text-xs"
            />
            <select
              aria-label="Report timezone"
              value={tz}
              onChange={(e) => setTz(e.target.value)}
              className="h-10 bg-[#11100D] px-3 text-xs text-[#F3EFE6]"
            >
              <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
              <option value="UTC">UTC</option>
            </select>
            <a
              href={`${API_BASE}/api/v1/reports/eod.csv?date=${encodeURIComponent(date)}&tz=${encodeURIComponent(tz)}`}
              className="inline-flex h-10 items-center gap-1.5 border border-[rgba(243,239,230,0.22)] bg-[#11100D] px-3 text-xs font-medium text-[#F3EFE6] hover:border-[#C9A461]"
            >
              <Download className="h-3.5 w-3.5 text-[#C9A461]" strokeWidth={1.5} aria-hidden="true" />
              Export CSV
            </a>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex h-10 items-center gap-1.5 border border-[#C9A461] bg-[#C9A461] px-3 text-xs font-semibold uppercase tracking-[0.12em] text-[#0D0C0A] hover:bg-[#D6B472]"
            >
              <Printer className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
              Print view
            </button>
          </div>
        </div>

        {error && (
          <p role="alert" className="border border-[rgba(248,113,113,0.4)] bg-[#181612] px-4 py-3 text-xs text-[#F87171]">
            {error}
          </p>
        )}

        {summary && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="border border-[rgba(243,239,230,0.14)] bg-[#11100D] p-4">
              <div className="text-xs text-[#9E978B]">Total rescued (Measured)</div>
              <div className="mt-1 font-mono-tabular text-2xl font-medium text-[#F3EFE6]">
                {summary.rescued_weight_kg.toFixed(1)} kg
              </div>
            </div>
            <div className="border border-[rgba(243,239,230,0.14)] bg-[#11100D] p-4">
              <div className="text-xs text-[#9E978B]">Estimated servings (Estimate)</div>
              <div className="mt-1 font-mono-tabular text-2xl font-medium text-[#F3EFE6]">
                {summary.estimated_servings.toFixed(0)}
              </div>
            </div>
            <div className="border border-[rgba(243,239,230,0.14)] bg-[#11100D] p-4">
              <div className="text-xs text-[#9E978B]">Rejection rate (Measured)</div>
              <div className="mt-1 font-mono-tabular text-2xl font-medium text-[#F3EFE6]">
                {summary.rejection_rate !== null ? `${(summary.rejection_rate * 100).toFixed(0)}%` : "—"}
              </div>
            </div>
            <div className="border border-[rgba(243,239,230,0.14)] bg-[#11100D] p-4">
              <div className="text-xs text-[#9E978B]">Median claim-to-delivery</div>
              <div className="mt-1 font-mono-tabular text-2xl font-medium text-[#C9A461]">
                {summary.median_claim_to_delivery_min !== null ? `${summary.median_claim_to_delivery_min} min` : "—"}
              </div>
            </div>
          </div>
        )}

        {report && (
          <section className="border border-[rgba(243,239,230,0.14)] bg-[#11100D]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[rgba(243,239,230,0.14)] px-5 py-3.5 text-xs">
              <span className="font-medium text-[#F3EFE6]">
                Daily ledger: {report.date} ({report.timezone})
              </span>
              <span className="font-mono-tabular text-[#9E978B]">
                Completed: {report.totals.completed_rescues} · Rescued: {report.totals.total_rescued_kg} kg
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[rgba(243,239,230,0.14)] bg-[#181612] text-[#9E978B]">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">ID</th>
                    <th className="px-4 py-2.5 font-medium">Food item</th>
                    <th className="px-4 py-2.5 font-medium">Donor</th>
                    <th className="px-4 py-2.5 font-medium">NGO</th>
                    <th className="px-4 py-2.5 font-medium">Status</th>
                    <th className="px-4 py-2.5 text-right font-medium">Declared kg</th>
                    <th className="px-4 py-2.5 text-right font-medium">Received kg</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[rgba(243,239,230,0.12)]">
                  {report.rows.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-[#9E978B]">
                        No activity recorded on {report.date} in {report.timezone}.
                      </td>
                    </tr>
                  ) : (
                    report.rows.map((r) => (
                      <tr key={r.donation_id}>
                        <td className="px-4 py-2.5 font-mono-tabular text-[#9E978B]">#{r.donation_id}</td>
                        <td className="px-4 py-2.5 font-medium text-[#F3EFE6]">{r.food_name}</td>
                        <td className="px-4 py-2.5 text-[#9E978B]">{r.donor_name}</td>
                        <td className="px-4 py-2.5 text-[#9E978B]">{r.ngo_name || "—"}</td>
                        <td className="px-4 py-2.5">
                          <StatusBadge status={r.status} />
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono-tabular">{r.declared_weight_kg.toFixed(1)}</td>
                        <td className="px-4 py-2.5 text-right font-mono-tabular">{r.received_weight_kg.toFixed(1)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </AppShell>
  );
}
