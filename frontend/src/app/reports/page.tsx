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
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E7E5E4] pb-4">
          <div>
            <h1 className="text-2xl font-semibold text-[#1C2420]">Impact & daily EOD report</h1>
            <p className="mt-1 text-sm text-[#5F6B63]">
              Derived strictly from stored database records. Running reports twice changes nothing.
            </p>
          </div>
          <div className="no-print flex flex-wrap items-center gap-2">
            <input
              type="date"
              aria-label="Report date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="h-10 rounded-lg px-3 font-mono-tabular text-xs"
            />
            <select
              aria-label="Report timezone"
              value={tz}
              onChange={(e) => setTz(e.target.value)}
              className="h-10 rounded-lg px-3 text-xs"
            >
              <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
              <option value="UTC">UTC</option>
            </select>
            <a
              href={`${API_BASE}/api/v1/reports/eod.csv?date=${encodeURIComponent(date)}&tz=${encodeURIComponent(tz)}`}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#E7E5E4] bg-white px-3 text-xs font-medium text-[#1C2420] hover:bg-[#F4F2ED]"
            >
              <Download className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
              Export CSV
            </a>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#14532D] px-3 text-xs font-medium text-white hover:bg-[#166534]"
            >
              <Printer className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
              Print view
            </button>
          </div>
        </div>

        {error && (
          <p role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF3F2] px-4 py-3 text-xs text-[#B42318]">
            {error}
          </p>
        )}

        {summary && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-[#E7E5E4] bg-white p-4">
              <div className="text-xs text-[#5F6B63]">Total rescued (Measured)</div>
              <div className="mt-1 font-mono-tabular text-2xl font-semibold text-[#1C2420]">
                {summary.rescued_weight_kg.toFixed(1)} kg
              </div>
            </div>
            <div className="rounded-xl border border-[#E7E5E4] bg-white p-4">
              <div className="text-xs text-[#5F6B63]">Estimated servings (Estimate)</div>
              <div className="mt-1 font-mono-tabular text-2xl font-semibold text-[#1C2420]">
                {summary.estimated_servings.toFixed(0)}
              </div>
            </div>
            <div className="rounded-xl border border-[#E7E5E4] bg-white p-4">
              <div className="text-xs text-[#5F6B63]">Rejection rate (Measured)</div>
              <div className="mt-1 font-mono-tabular text-2xl font-semibold text-[#1C2420]">
                {summary.rejection_rate !== null ? `${(summary.rejection_rate * 100).toFixed(0)}%` : "—"}
              </div>
            </div>
            <div className="rounded-xl border border-[#E7E5E4] bg-white p-4">
              <div className="text-xs text-[#5F6B63]">Median claim-to-delivery</div>
              <div className="mt-1 font-mono-tabular text-2xl font-semibold text-[#1C2420]">
                {summary.median_claim_to_delivery_min !== null ? `${summary.median_claim_to_delivery_min} min` : "—"}
              </div>
            </div>
          </div>
        )}

        {report && (
          <section className="rounded-xl border border-[#E7E5E4] bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E7E5E4] px-5 py-3.5 text-xs">
              <span className="font-semibold text-[#1C2420]">
                Daily ledger: {report.date} ({report.timezone})
              </span>
              <span className="font-mono-tabular text-[#5F6B63]">
                Completed: {report.totals.completed_rescues} · Rescued: {report.totals.total_rescued_kg} kg
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E7E5E4] bg-[#F4F2ED] text-[#5F6B63]">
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
                <tbody className="divide-y divide-[#E7E5E4]">
                  {report.rows.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-[#5F6B63]">
                        No activity recorded on {report.date} in {report.timezone}.
                      </td>
                    </tr>
                  ) : (
                    report.rows.map((r) => (
                      <tr key={r.donation_id}>
                        <td className="px-4 py-2.5 font-mono-tabular text-[#5F6B63]">#{r.donation_id}</td>
                        <td className="px-4 py-2.5 font-medium text-[#1C2420]">{r.food_name}</td>
                        <td className="px-4 py-2.5 text-[#5F6B63]">{r.donor_name}</td>
                        <td className="px-4 py-2.5 text-[#5F6B63]">{r.ngo_name || "—"}</td>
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
