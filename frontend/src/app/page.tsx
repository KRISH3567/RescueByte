"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Plus, ShieldCheck } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { formatIST } from "@/lib/format";
import type { DashboardSummaryDto, DonationDto, ModelStatusDto } from "@/lib/types";
import { AppShell } from "@/components/app-shell";
import { CountdownChip, StatusBadge } from "@/components/status-badge";

export default function OverviewPage() {
  const { session, serverOffsetMs } = useAuth();
  const [donations, setDonations] = useState<DonationDto[]>([]);
  const [summary, setSummary] = useState<DashboardSummaryDto | null>(null);
  const [modelStatus, setModelStatus] = useState<ModelStatusDto | null>(null);
  const [error, setError] = useState("");

  const loadData = useCallback(async () => {
    if (!session) return;
    try {
      const [dList, sum, ms] = await Promise.all([
        apiFetch<DonationDto[]>("/api/v1/donations"),
        apiFetch<DashboardSummaryDto>("/api/v1/dashboard/summary"),
        apiFetch<ModelStatusDto>("/api/v1/system/model-status"),
      ]);
      setDonations(dList);
      setSummary(sum);
      setModelStatus(ms);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load workspace data.");
    }
  }, [session]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const role = session?.user.role;
  const primaryAction =
    role === "DONOR"
      ? { href: "/donate", label: "List surplus food" }
      : role === "NGO_COORDINATOR"
        ? { href: "/dispatch", label: "Open NGO dispatch" }
        : role === "VOLUNTEER"
          ? { href: "/volunteer", label: "Open pickup task" }
          : role === "ADMIN"
            ? { href: "/review", label: "Review held listings" }
            : { href: "/admin", label: "Demo controls" };

  return (
    <AppShell onLiveRefresh={loadData}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E7E5E4] pb-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-[#1C2420]">
              Operations overview
            </h1>
            <p className="mt-1 text-sm text-[#5F6B63]">
              {session?.organization.name} · Verification: {session?.organization.verified_status} · IST display
            </p>
          </div>
          <Link
            href={primaryAction.href}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#14532D] px-4 text-sm font-medium text-white hover:bg-[#166534]"
          >
            <Plus className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            {primaryAction.label}
          </Link>
        </div>

        {modelStatus && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E7E5E4] bg-white px-4 py-3 text-xs">
            <div className="flex items-center gap-2 text-[#1C2420]">
              <ShieldCheck className="h-4 w-4 text-[#14532D]" strokeWidth={1.5} aria-hidden="true" />
              <span className="font-medium">{modelStatus.ml_status}</span>
              <span className="text-[#5F6B63]">· Policy {modelStatus.policy_version}</span>
            </div>
            <div className="font-mono-tabular text-[#5F6B63]">
              Vision AI: <span className="font-medium text-[#1C2420]">{modelStatus.status}</span> ({modelStatus.active_provider})
            </div>
          </div>
        )}

        {summary && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-[#E7E5E4] bg-white p-4">
              <div className="flex items-center justify-between text-xs text-[#5F6B63]">
                <span>Rescued weight</span>
                <span>Measured</span>
              </div>
              <div className="mt-2 font-mono-tabular text-2xl font-semibold text-[#1C2420]">
                {summary.rescued_weight_kg.toFixed(1)} kg
              </div>
            </div>

            <div className="rounded-xl border border-[#E7E5E4] bg-white p-4">
              <div className="flex items-center justify-between text-xs text-[#5F6B63]">
                <span>Estimated servings</span>
                <span>Estimate</span>
              </div>
              <div className="mt-2 font-mono-tabular text-2xl font-semibold text-[#1C2420]">
                {summary.estimated_servings.toFixed(0)}
              </div>
            </div>

            <div className="rounded-xl border border-[#E7E5E4] bg-white p-4">
              <div className="flex items-center justify-between text-xs text-[#5F6B63]">
                <span>Active claims</span>
                <span>Live count</span>
              </div>
              <div className="mt-2 font-mono-tabular text-2xl font-semibold text-[#1C2420]">
                {summary.active_claims}
              </div>
            </div>

            <div className="rounded-xl border border-[#E7E5E4] bg-white p-4">
              <div className="flex items-center justify-between text-xs text-[#5F6B63]">
                <span>Inspection pass rate</span>
                <span>Measured</span>
              </div>
              <div className="mt-2 font-mono-tabular text-2xl font-semibold text-[#1C2420]">
                {summary.inspection_pass_rate !== null
                  ? `${(summary.inspection_pass_rate * 100).toFixed(0)}%`
                  : "—"}
              </div>
            </div>
          </div>
        )}

        {error && (
          <p role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF3F2] px-4 py-3 text-sm text-[#B42318]">
            {error}
          </p>
        )}

        <section className="rounded-xl border border-[#E7E5E4] bg-white">
          <div className="flex items-center justify-between border-b border-[#E7E5E4] px-5 py-3.5">
            <h2 className="text-base font-semibold text-[#1C2420]">Active & recent listings</h2>
            <span className="font-mono-tabular text-xs text-[#5F6B63]">{donations.length} visible</span>
          </div>
          {donations.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#5F6B63]">
              No listings currently visible for your role.
            </div>
          ) : (
            <div className="divide-y divide-[#E7E5E4]">
              {donations.map((d) => (
                <div
                  key={d.id}
                  className="flex flex-col justify-between gap-3 px-5 py-4 sm:flex-row sm:items-center"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-tabular text-xs text-[#5F6B63]">#{d.id}</span>
                      <span className="font-medium text-[#1C2420]">{d.food_name}</span>
                      <StatusBadge status={d.status} />
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-[#5F6B63] tabular-nums">
                      <span>{d.weight_kg} kg · {d.diet_type}</span>
                      <span>Area: {d.pickup_area_hint}</span>
                      <span>Pickup by: {formatIST(d.pickup_deadline)}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-4">
                    {!["COMPLETED", "REJECTED", "REJECTED_AT_PICKUP", "DELIVERY_FAILED", "CANCELLED", "EXPIRED"].includes(d.status) ? (
                      <CountdownChip
                        targetIso={d.claim_deadline || d.pickup_deadline}
                        serverOffsetMs={serverOffsetMs}
                        label={d.claim_deadline ? "Claim" : "Pickup"}
                      />
                    ) : (
                      <span className="font-mono-tabular text-xs text-[#5F6B63]">Closed</span>
                    )}
                    <Link
                      href={`/donations/${d.id}`}
                      className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-[#E7E5E4] bg-[#FAF9F6] px-3 text-xs font-medium text-[#1C2420] hover:bg-[#F4F2ED]"
                    >
                      Open
                      <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
