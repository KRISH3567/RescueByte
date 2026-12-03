"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { apiFetch, ApiError } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { formatIST } from "@/lib/format";
import type { DonationDto } from "@/lib/types";
import { AdvisoryPanel } from "@/components/advisory-panel";
import { AppShell } from "@/components/app-shell";
import { StatusBadge } from "@/components/status-badge";

export default function AdminReviewQueuePage() {
  const { session } = useAuth();
  const [items, setItems] = useState<DonationDto[]>([]);
  const [reasons, setReasons] = useState<Record<number, string>>({});
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!session) return;
    try {
      const data = await apiFetch<DonationDto[]>("/api/v1/donations?status=PENDING_REVIEW");
      setItems(data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load review queue.");
    }
  }, [session]);

  useEffect(() => {
    load();
  }, [load]);

  const decide = async (id: number, decision: "APPROVE" | "REJECT") => {
    const reason = (reasons[id] || "").trim();
    if (reason.length < 3) {
      setError("Enter a short review reason (at least 3 characters) before deciding.");
      return;
    }
    setError("");
    try {
      await apiFetch(`/api/v1/donations/${id}/review`, {
        method: "POST",
        body: JSON.stringify({ decision, reason }),
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Review failed.");
    }
  };

  return (
    <AppShell onLiveRefresh={load}>
      <div className="space-y-8">
        <div className="border-b border-[#E5E2DC] pb-5">
          <h1 className="text-3xl font-semibold tracking-[-0.02em] text-[#141917]">Review queue</h1>
          <p className="mt-1.5 text-sm text-[#4A554E]">
            Batches flagged by eligibility checks or photo screening require a written decision before NGOs can claim them.
          </p>
        </div>

        {error && (
          <p role="alert" className="rounded-lg bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 text-sm text-[#991B1B]">
            {error}
          </p>
        )}

        {items.length === 0 ? (
          <div className="rounded-xl border border-[#E5E2DC] bg-[#FFFFFF] p-8 text-center text-sm text-[#4A554E]">
            No batches currently waiting for coordinator review.
          </div>
        ) : (
          <div className="divide-y divide-[#E5E2DC]">
            {items.map((d) => (
              <article key={d.id} className="space-y-5 py-7 first:pt-0">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <h2 className="text-xl font-medium text-[#141917]">{d.food_name}</h2>
                    <StatusBadge status={d.status} />
                  </div>
                  <Link href={`/donations/${d.id}`} className="text-sm font-medium text-[#134E32] hover:text-[#0D3824]">
                    View full details
                  </Link>
                </div>

                <p className="text-sm text-[#4A554E] tabular-nums">
                  {d.donor_org_name}, {d.weight_kg} kg, {d.storage_method.toLowerCase()} storage (
                  {d.temperature_unknown ? "temperature unknown" : `${d.temperature_c}°C`}), use by{" "}
                  {formatIST(d.use_by_at)}
                </p>

                <AdvisoryPanel ai={d.latest_ai_analysis} review={d.latest_review} />

                <div className="flex flex-col gap-3 pt-1 sm:flex-row">
                  <input
                    type="text"
                    value={reasons[d.id] || ""}
                    onChange={(e) => setReasons((prev) => ({ ...prev, [d.id]: e.target.value }))}
                    placeholder="Written reason for audit record (required)"
                    className="h-11 flex-1 rounded-lg border border-[#D8D4CC] bg-[#FFFFFF] px-3 text-sm text-[#141917] placeholder:text-[#4A554E]"
                  />
                  <button
                    type="button"
                    onClick={() => decide(d.id, "APPROVE")}
                    className="bg-[#134E32] text-white hover:bg-[#0D3824] min-h-11 rounded-lg px-5 text-sm font-semibold"
                  >
                    Approve listing
                  </button>
                  <button
                    type="button"
                    onClick={() => decide(d.id, "REJECT")}
                    className="min-h-11 rounded-lg bg-[#FEF2F2] border border-[#FECACA] px-5 text-sm font-medium text-[#991B1B] hover:bg-[#F87171]/25"
                  >
                    Reject listing
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
