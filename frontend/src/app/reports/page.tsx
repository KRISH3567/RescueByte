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
      <div className="space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#DCE0DD] pb-5">
          <div>
            <h1 className="text-3xl font-semibold tracking-[-0.02em] text-[#141917]">Impact and daily report</h1>
            <p className="mt-1.5 text-sm text-[#4A554E]">
              Calculated directly from recorded batch deliveries and physical weights.
            </p>
          </div>
          <div className="no-print flex flex-wrap items-center gap-2.5">
            <input
              type="date"
              aria-label="Report date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="h-10 px-3 text-sm tabular-nums"
            />
            <select
              aria-label="Report timezone"
              value={tz}
              onChange={(e) => setTz(e.target.value)}
              className="h-10 bg-[#FFFFFF] px-3 text-sm text-[#141917]"
            >
              <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
              <option value="UTC">UTC</option>
            </select>
            <a
              href={`${API_BASE}/api/v1/reports/eod.csv?date=${encodeURIComponent(date)}&tz=${encodeURIComponent(tz)}`}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#D8D4CC] bg-[#FFFFFF] px-3.5 text-sm font-medium text-[#141917] hover:border-[rgba(247,243,234,0.34)]"
            >
              <Download className="h-4 w-4 text-[#134E32]" strokeWidth={1.5} aria-hidden="true" />
              Export CSV
            </a>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#134E32] px-4 text-sm font-semibold text-[#FFFFFF] hover:bg-[#0D3824]"
            >
              <Printer className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              Print
            </button>
          </div>
        </div>

        {error && (
          <p role="alert" className="rounded-lg bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 text-sm text-[#991B1B]">
            {error}
          </p>
        )}

        {summary && (
          <dl className="grid grid-cols-2 gap-6 border-b border-[#DCE0DD] pb-6 sm:grid-cols-4">
            <div className="min-w-0">
              <dt className="text-xs text-[#4A554E]">Total rescued (measured)</dt>
              <dd className="mt-1 text-2xl font-medium tracking-tight text-[#141917] tabular-nums">
                {summary.rescued_weight_kg.toFixed(1)} kg
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs text-[#4A554E]">Estimated servings</dt>
              <dd className="mt-1 text-2xl font-medium tracking-tight text-[#141917] tabular-nums">
                {summary.estimated_servings.toFixed(0)}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs text-[#4A554E]">Rejection rate</dt>
              <dd className="mt-1 text-2xl font-medium tracking-tight text-[#141917] tabular-nums">
                {summary.rejection_rate !== null ? `${(summary.rejection_rate * 100).toFixed(0)}%` : "—"}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-xs text-[#4A554E]">Median claim-to-delivery</dt>
              <dd className="mt-1 text-2xl font-medium tracking-tight text-[#134E32] tabular-nums">
                {summary.median_claim_to_delivery_min !== null ? `${summary.median_claim_to_delivery_min} min` : "—"}
              </dd>
            </div>
          </dl>
        )}

        {report && (
          <section className="border border-[#DCE0DD] bg-[#FFFFFF] rounded-xl">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCE0DD] px-5 py-4 text-sm">
              <h2 className="font-medium text-[#141917]">
                Daily ledger ({report.date}, {report.timezone})
              </h2>
              <span className="text-xs text-[#4A554E] tabular-nums">
                {report.totals.completed_rescues} completed rescues, {report.totals.total_rescued_kg} kg total
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[#DCE0DD] text-xs text-[#4A554E]">
                  <tr>
                    <th className="px-5 py-3 font-medium">Food item</th>
                    <th className="px-5 py-3 font-medium">Donor</th>
                    <th className="px-5 py-3 font-medium">NGO</th>
                    <th className="px-5 py-3 font-medium">Status</th>
                    <th className="px-5 py-3 text-right font-medium">Declared (kg)</th>
                    <th className="px-5 py-3 text-right font-medium">Received (kg)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE0DD]">
                  {report.rows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-5 py-8 text-center text-[#4A554E]">
                        No activity recorded on {report.date} in {report.timezone}.
                      </td>
                    </tr>
                  ) : (
                    report.rows.map((r) => (
                      <tr key={r.donation_id} className="hover:bg-[#F6F5F0]">
                        <td className="px-5 py-3.5 font-medium text-[#141917]">{r.food_name}</td>
                        <td className="px-5 py-3.5 text-[#4A554E]">{r.donor_name}</td>
                        <td className="px-5 py-3.5 text-[#4A554E]">{r.ngo_name || "—"}</td>
                        <td className="px-5 py-3.5">
                          <StatusBadge status={r.status} />
                        </td>
                        <td className="px-5 py-3.5 text-right text-[#141917] tabular-nums">
                          {r.declared_weight_kg.toFixed(1)}
                        </td>
                        <td className="px-5 py-3.5 text-right text-[#141917] tabular-nums">
                          {r.received_weight_kg.toFixed(1)}
                        </td>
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
