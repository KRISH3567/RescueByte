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
import { PageBannerOverlay } from "@/components/PageBannerOverlay";
import { StatusBadge } from "@/components/status-badge";

const DETERMINISTIC_GATES = [
  { code: "R-EXPIRY", title: "Pickup window buffer", rule: "Minimum remaining safe window before use-by deadline" },
  { code: "R-TEMP-COLD", title: "Cold & hot thermal probe limits", rule: "Cold-stored batches must read <= 5.0 °C and hot-held >= 60.0 °C or block handover" },
  { code: "R-HOT-HOLD", title: "Hot-held kitchen audit", rule: "Hot-held items route through internal oversight clearance automatically" },
  { code: "R-NO-PHOTO", title: "Missing container proof", rule: "Listings submitted without photo trigger coordinator audit note" },
  { code: "R-AI-CONCERN", title: "Advisory vision screen", rule: "Any visible condensation/spoilage cue requires written sign-off" },
] as const;

export default function AdminReviewQueuePage() {
  const { session } = useAuth();
  const [items, setItems] = useState<DonationDto[]>([]);
  const [reasons, setReasons] = useState<Record<number, string>>({});
  const [authPrompt, setAuthPrompt] = useState(false);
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
    if (!session) {
      setAuthPrompt(true);
      return;
    }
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
    <AppShell allowPublic fullBleed onLiveRefresh={load}>
      <PageBannerOverlay
        imageSrc="/images/food-inspection.webp"
        eyebrow="Safety & Compliance Desk"
        title="Coordinator review queue"
        subtitle="Inspect FSSAI thermal safety rules (≤ 5.0 °C cold / ≥ 60.0 °C hot) and flagged batch workflows freely. Sign in as Admin when recording clearance or rejection."
        rightSlot={
          <dl className="flex flex-wrap gap-6 rounded-xl border border-white/15 bg-white/10 px-5 py-3.5 text-xs backdrop-blur-md">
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
        }
      />

      <div className="mx-auto max-w-7xl px-6 py-8 lg:px-8">
        {error && (
          <p role="alert" className="mb-6 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]">
            {error}
          </p>
        )}

        {authPrompt && !session && (
          <div role="alert" className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#BBF7D0] bg-[#ECFDF3] p-5 text-sm text-[#14532D]">
            <div>
              <div className="font-semibold">Coordinator or Admin sign-in required to record decisions</div>
              <p className="mt-0.5 text-xs text-[#166534]">Every decision logs a verified reviewer audit record.</p>
            </div>
            <Link
              href="/login?next=/review"
              className="inline-flex min-h-10 items-center rounded-lg bg-[#134E32] px-4 text-xs font-medium text-white hover:bg-[#0D3824]"
            >
              Sign in to review
            </Link>
          </div>
        )}

        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-8">
            {items.length === 0 ? (
              <div className="space-y-6">
                <div className="relative overflow-hidden rounded-2xl border border-[#DCE0DD] bg-[#10281B] text-white shadow-sm">
                  <img
                    src="/images/backdrop-harvest.webp"
                    alt="Clean surplus produce trays ready after deterministic checks"
                    className="h-52 w-full object-cover opacity-45"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0D2016] via-[#0D2016]/65 to-transparent"
                  />
                  <div className="absolute inset-x-0 bottom-0 p-6 space-y-1.5">
                    <span className="inline-block rounded-md border border-white/20 bg-white/10 px-2.5 py-0.5 font-num text-xs font-medium text-[#86EFAC] backdrop-blur-md">
                      All Deterministic Rules Nominal
                    </span>
                    <h2 className="font-display text-2xl font-medium text-white">
                      No batches currently waiting for review
                    </h2>
                    <p className="max-w-xl text-xs leading-relaxed text-[#DCE5DF]">
                      Batches meeting temperature and proof rules publish straight to Live Dispatch. Any flagged exception streams here immediately for coordinator sign-off.
                    </p>
                  </div>
                </div>

                <div className="overflow-hidden rounded-2xl border border-[#DCE0DD] bg-white shadow-sm">
                  <div className="flex items-center justify-between border-b border-[#DCE0DD] px-5 py-3.5 text-sm">
                    <span className="flex items-center gap-2 font-medium text-[#141715]">
                      <ShieldCheck className="h-4 w-4 text-[#134E32]" strokeWidth={1.75} />
                      Active Rule Matrix (Policy 2026.12)
                    </span>
                    <span className="font-num text-xs text-[#6A726D]">Server Enforced</span>
                  </div>
                  <div className="divide-y divide-[#DCE0DD]">
                    {DETERMINISTIC_GATES.map((g) => (
                      <div key={g.code} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 text-xs">
                        <span className="font-num font-semibold text-[#134E32]">{g.code}</span>
                        <span className="font-medium text-[#141715]">{g.title}</span>
                        <span className="text-[#48504B]">{g.rule}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              items.map((d) => (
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
              ))
            )}
          </div>

          <aside className="space-y-5 lg:col-span-4 lg:sticky lg:top-24">
            <div className="rounded-2xl border border-[#DCE0DD] bg-white p-6 shadow-sm space-y-3">
              <h3 className="font-display text-base font-medium text-[#141715]">Audit Accountability</h3>
              <p className="text-xs leading-relaxed text-[#48504B]">
                Every approval or rejection records your verified coordinator identity, timestamp in IST, and written reason in the immutable Audit Log.
              </p>
              <Link href="/admin" className="inline-block text-xs font-medium text-[#134E32] hover:underline">
                Open Admin &amp; Audit Log →
              </Link>
            </div>
          </aside>
        </div>
      </div>
    </AppShell>
  );
}
