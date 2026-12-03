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
      setError("A written reason (>= 3 chars) is mandatory for every admin decision.");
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
      <div className="space-y-6">
        <div className="border-b border-[#E7E5E4] pb-4">
          <h1 className="text-2xl font-semibold text-[#1C2420]">Admin review queue</h1>
          <p className="mt-1 text-sm text-[#5F6B63]">
            Listings held by deterministic rules or visual AI concern flags require an explicit written reason.
          </p>
        </div>

        {error && (
          <p role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF3F2] px-4 py-3 text-xs text-[#B42318]">
            {error}
          </p>
        )}

        {items.length === 0 ? (
          <div className="rounded-xl border border-[#E7E5E4] bg-white p-8 text-center text-sm text-[#5F6B63]">
            No listings currently waiting for admin review.
          </div>
        ) : (
          <div className="space-y-6">
            {items.map((d) => (
              <article key={d.id} className="space-y-4 rounded-xl border border-[#E7E5E4] bg-white p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono-tabular text-xs text-[#5F6B63]">#{d.id}</span>
                    <h2 className="text-lg font-semibold text-[#1C2420]">{d.food_name}</h2>
                    <StatusBadge status={d.status} />
                  </div>
                  <Link href={`/donations/${d.id}`} className="text-xs font-medium text-[#14532D] hover:underline">
                    Full detail
                  </Link>
                </div>

                <div className="text-xs text-[#5F6B63] tabular-nums">
                  {d.donor_org_name} · {d.weight_kg} kg · {d.storage_method}{" "}
                  {d.temperature_unknown ? "(Temp unknown)" : `(${d.temperature_c}°C)`} · Use-by{" "}
                  {formatIST(d.use_by_at)}
                </div>

                <AdvisoryPanel ai={d.latest_ai_analysis} review={d.latest_review} />

                <div className="flex flex-col gap-2 pt-2 sm:flex-row">
                  <input
                    type="text"
                    value={reasons[d.id] || ""}
                    onChange={(e) => setReasons((prev) => ({ ...prev, [d.id]: e.target.value }))}
                    placeholder="Written reason for audit log (required)"
                    className="h-11 flex-1 rounded-lg px-3 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => decide(d.id, "APPROVE")}
                    className="min-h-11 rounded-lg bg-[#14532D] px-4 text-sm font-medium text-white hover:bg-[#166534]"
                  >
                    Approve listing
                  </button>
                  <button
                    type="button"
                    onClick={() => decide(d.id, "REJECT")}
                    className="min-h-11 rounded-lg border border-[#FECACA] bg-[#FEF3F2] px-4 text-sm font-medium text-[#B42318]"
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
