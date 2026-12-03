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
        <div className="border-b border-[rgba(243,239,230,0.14)] pb-4">
          <span className="font-mono-tabular text-[11px] uppercase tracking-[0.2em] text-[#C9A461]">
            Moderation Ledger
          </span>
          <h1 className="mt-1 font-display text-3xl text-[#F3EFE6]">Admin review queue</h1>
          <p className="mt-1 text-sm text-[#9E978B]">
            Listings held by deterministic rules or Gemini concern flags require an explicit written reason.
          </p>
        </div>

        {error && (
          <p role="alert" className="border border-[rgba(248,113,113,0.4)] bg-[#181612] px-4 py-3 text-xs text-[#F87171]">
            {error}
          </p>
        )}

        {items.length === 0 ? (
          <div className="border border-[rgba(243,239,230,0.14)] bg-[#11100D] p-8 text-center text-sm text-[#9E978B]">
            No listings currently waiting for admin review.
          </div>
        ) : (
          <div className="space-y-6">
            {items.map((d) => (
              <article key={d.id} className="space-y-4 border border-[rgba(243,239,230,0.16)] bg-[#11100D] p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-mono-tabular text-xs text-[#C9A461]">#{d.id}</span>
                    <h2 className="font-display text-xl text-[#F3EFE6]">{d.food_name}</h2>
                    <StatusBadge status={d.status} />
                  </div>
                  <Link href={`/donations/${d.id}`} className="text-xs font-medium text-[#C9A461] hover:underline">
                    Full detail
                  </Link>
                </div>

                <div className="text-xs text-[#9E978B] tabular-nums">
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
                    className="h-11 flex-1 px-3 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => decide(d.id, "APPROVE")}
                    className="min-h-11 border border-[#C9A461] bg-[#C9A461] px-4 text-xs font-semibold uppercase tracking-[0.14em] text-[#0D0C0A] hover:bg-[#D6B472]"
                  >
                    Approve listing
                  </button>
                  <button
                    type="button"
                    onClick={() => decide(d.id, "REJECT")}
                    className="min-h-11 border border-[rgba(248,113,113,0.45)] bg-[#181612] px-4 text-xs font-medium text-[#F87171]"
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
