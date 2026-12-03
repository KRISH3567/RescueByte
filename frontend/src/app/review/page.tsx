"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Mail, ShieldCheck } from "lucide-react";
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
    <AppShell fullBleed onLiveRefresh={load}>
      <section className="w-full border-b border-white/10 bg-[#10281B] text-[#F4F6F4]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-end justify-between gap-6 px-6 py-9 lg:px-8">
          <div className="max-w-2xl space-y-2">
            <p className="font-num text-xs font-medium tracking-[0.04em] uppercase text-[#C4D6CC]">
              Safety & Compliance Desk
            </p>
            <h1 className="font-display text-3xl font-medium leading-tight tracking-[-0.025em] text-white sm:text-4xl">
              Coordinator review queue
            </h1>
            <p className="text-sm text-[#D8E3DC]">
              Batches flagged by temperature rules, missing photos, or AI visual screening wait here for a written audit decision before reaching NGOs.
            </p>
          </div>

          <dl className="flex flex-wrap gap-6 rounded-xl border border-white/15 bg-white/5 px-5 py-3.5 text-xs">
            <div>
              <dt className="text-[#BCE0CA]">Awaiting decision</dt>
              <dd className="mt-0.5 font-num text-2xl font-medium text-[#E59F3E] tabular-nums">{items.length}</dd>
            </div>
            <div className="border-l border-white/15 pl-6 flex items-center">
              <a
                href="mailto:ks19782008@gmail.com?subject=RescueByte%20Safety%20Review%20Escalation"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#86EFAC] hover:text-white"
              >
                <Mail className="h-3.5 w-3.5" strokeWidth={1.75} />
                Escalate to ks19782008@gmail.com
              </a>
            </div>
          </dl>
        </div>
      </section>

      <div className="mx-auto max-w-7xl space-y-6 px-6 py-8 lg:px-8">
        {error && (
          <p role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]">
            {error}
          </p>
        )}

        {items.length === 0 ? (
          <div className="rounded-2xl border border-[#DCE0DD] bg-white p-10 text-center space-y-3 shadow-sm">
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-[#ECFDF3] text-[#134E32]">
              <ShieldCheck className="h-5 w-5" strokeWidth={1.75} />
            </div>
            <p className="text-sm font-medium text-[#141715]">No batches currently waiting for coordinator review.</p>
            <p className="text-xs text-[#48504B]">
              Clean batches route directly to Live Dispatch; any flagged items stream here immediately.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {items.map((d) => (
              <article key={d.id} className="space-y-5 rounded-2xl border border-[#DCE0DD] bg-white p-6 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <h2 className="font-display text-xl font-medium text-[#141715]">{d.food_name}</h2>
                    <StatusBadge status={d.status} />
                  </div>
                  <Link href={`/donations/${d.id}`} className="text-sm font-medium text-[#134E32] hover:underline">
                    View full details →
                  </Link>
                </div>

                <p className="text-sm text-[#48504B] font-num tabular-nums">
                  {d.donor_org_name} · {d.weight_kg.toFixed(1)} kg · {d.storage_method.toLowerCase()} storage (
                  {d.temperature_unknown ? "temperature unknown" : `${d.temperature_c}°C`}) · use by{" "}
                  {formatIST(d.use_by_at)}
                </p>

                <AdvisoryPanel ai={d.latest_ai_analysis} review={d.latest_review} />

                <div className="flex flex-col gap-3 border-t border-[#EAECEB] pt-4 sm:flex-row">
                  <input
                    type="text"
                    value={reasons[d.id] || ""}
                    onChange={(e) => setReasons((prev) => ({ ...prev, [d.id]: e.target.value }))}
                    placeholder="Written reason for audit record (required)"
                    className="h-11 flex-1 rounded-lg border border-[#C4C9C5] bg-white px-3 text-sm text-[#141715]"
                  />
                  <button
                    type="button"
                    onClick={() => decide(d.id, "APPROVE")}
                    className="min-h-11 rounded-lg bg-[#134E32] px-5 text-sm font-medium text-white hover:bg-[#0D3824]"
                  >
                    Approve listing
                  </button>
                  <button
                    type="button"
                    onClick={() => decide(d.id, "REJECT")}
                    className="min-h-11 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-5 text-sm font-medium text-[#991B1B] hover:bg-[#FEE2E2]"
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
