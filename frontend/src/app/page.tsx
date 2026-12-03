"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { formatIST } from "@/lib/format";
import {
  loadPendingPhoto,
  pendingPhotoToFile,
} from "@/lib/pending-photo";
import type {
  DashboardSummaryDto,
  DonationDto,
  PublicListingDto,
  PublicOverviewDto,
} from "@/lib/types";
import { AppShell } from "@/components/app-shell";
import { PhotoScanUpload } from "@/components/PhotoScanUpload";
import { CountdownChip, StatusBadge } from "@/components/status-badge";

const PROTOCOL_STEPS = [
  {
    num: "01",
    title: "Log and photograph batch",
    body: "Enter weight, temperature, deadline, and tray photo; location EXIF is removed on upload.",
  },
  {
    num: "02",
    title: "Advisory AI and rules gate",
    body: "Cloud vision flags visible spoilage or seal concerns; rules enforce temperature and deadline holds.",
  },
  {
    num: "03",
    title: "5 km NGO claim and check",
    body: "Nearby NGO claims with ETA; an assigned volunteer arrives and passes five on-site safety checks.",
  },
  {
    num: "04",
    title: "One-time handover custody",
    body: "Passing inspections unlock a single-use pickup code; verified delivery logs directly into daily totals.",
  },
] as const;

export default function OverviewPage() {
  const { session, loading: authLoading, serverOffsetMs } = useAuth();
  const router = useRouter();

  const [donations, setDonations] = useState<DonationDto[]>([]);
  const [publicOverview, setPublicOverview] = useState<PublicOverviewDto | null>(null);
  const [summary, setSummary] = useState<DashboardSummaryDto | null>(null);
  const [error, setError] = useState("");

  const [stagedFile, setStagedFile] = useState<File | null>(null);
  const [stagedPreview, setStagedPreview] = useState<string | null>(null);
  const [selectedDraftId, setSelectedDraftId] = useState<string>("");

  useEffect(() => {
    const existing = loadPendingPhoto();
    if (existing) {
      try {
        setStagedFile(pendingPhotoToFile(existing));
        setStagedPreview(existing.dataUrl);
      } catch {
        // ignore invalid staged payload
      }
    }
  }, []);

  const loadData = useCallback(async () => {
    if (authLoading) return;
    try {
      if (session) {
        const [dList, sum] = await Promise.all([
          apiFetch<DonationDto[]>("/api/v1/donations"),
          apiFetch<DashboardSummaryDto>("/api/v1/dashboard/summary"),
        ]);
        setDonations(dList);
        setSummary(sum);
        setPublicOverview(null);
      } else {
        const pub = await apiFetch<PublicOverviewDto>("/api/v1/public/overview");
        setPublicOverview(pub);
        setSummary(pub.summary);
        setDonations([]);
      }
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load dispatch ledger.");
    }
  }, [authLoading, session]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const attachableDonations =
    session?.user.role === "DONOR"
      ? donations.filter(
          (d) =>
            d.donor_org_id === session.organization.id &&
            !d.facts_locked_at &&
            !["CANCELLED", "EXPIRED", "REJECTED", "COMPLETED"].includes(d.status),
        )
      : [];

  const targetAttachId = selectedDraftId ? Number(selectedDraftId) : null;
  const publicListings: PublicListingDto[] = publicOverview?.available_listings || [];

  const activeCount = session
    ? donations.filter((d) =>
        ["PENDING_REVIEW", "AVAILABLE", "CLAIMED", "INSPECTION_PASSED", "PICKED_UP"].includes(d.status),
      ).length
    : publicListings.length;

  return (
    <AppShell allowPublic onLiveRefresh={loadData}>
      <div className="space-y-12">
        {/* 1. Editorial Hero (Cabinet Grotesk Display + Satoshi Copy + Unobstructed Kitchen Photo) */}
        <section className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-6">
            <p className="font-num text-xs font-medium text-[#134E32]">
              Surplus food recovery across verified 5 km local zones
            </p>
            <h1 className="font-display text-4xl font-bold leading-[1.06] tracking-[-0.032em] text-[#141917] lg:text-[50px]">
              Route surplus food to nearby NGOs before time runs out.
            </h1>
            <p className="text-[16px] leading-[1.6] text-[#4A554E]">
              Hotels, bakeries, and caterers list surplus batches in seconds. Cloud vision screens photos, nearby NGOs claim within 5 km, and volunteers complete five physical checks before handover.
            </p>
            <div className="flex flex-wrap items-center gap-5">
              <Link
                href="/donate"
                className="inline-flex items-center rounded-lg bg-[#134E32] px-5 py-3 text-sm font-medium text-white hover:bg-[#0D3824]"
              >
                List surplus food
              </Link>
              <Link
                href="/dispatch"
                className="inline-flex items-center gap-1.5 text-sm font-medium text-[#141917] hover:text-[#134E32]"
              >
                View dispatch queue
                <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </Link>
            </div>
            <div className="grid grid-cols-3 gap-4 border-t border-[#E3E6E3] pt-5 font-num text-xs text-[#4A554E]">
              <span>5.0 km match radius</span>
              <span>5-check arrival audit</span>
              <span>1-time handover code</span>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="overflow-hidden rounded-xl border border-[#E3E6E3] bg-white">
              <img
                src="/images/backdrop-kitchen.webp"
                alt="Commercial kitchen stainless trays prepared for cold-chain food rescue"
                className="aspect-[16/10] w-full object-cover"
              />
            </div>
          </div>
        </section>

        {/* 2. Uncut Sans Open Typographic Telemetry Row (Zero Boxy Borders) */}
        {summary && (
          <dl className="grid grid-cols-2 gap-6 border-y border-[#E3E6E3] py-7 lg:grid-cols-4">
            <div className="min-w-0">
              <dt className="text-xs font-medium text-[#4A554E]">Rescued food</dt>
              <dd className="mt-1.5 font-num text-[34px] font-semibold leading-none tracking-[-0.025em] text-[#141917] tabular-nums">
                {summary.rescued_weight_kg.toFixed(1)} kg
              </dd>
            </div>

            <div className="min-w-0 lg:border-l lg:border-[#E3E6E3] lg:pl-6">
              <dt className="text-xs font-medium text-[#4A554E]">Estimated meals</dt>
              <dd className="mt-1.5 font-num text-[34px] font-semibold leading-none tracking-[-0.025em] text-[#141917] tabular-nums">
                {summary.estimated_servings.toFixed(0)}
              </dd>
            </div>

            <div className="min-w-0 lg:border-l lg:border-[#E3E6E3] lg:pl-6">
              <dt className="text-xs font-medium text-[#4A554E]">Active batches</dt>
              <dd className="mt-1.5 font-num text-[34px] font-semibold leading-none tracking-[-0.025em] text-[#141917] tabular-nums">
                {activeCount}
              </dd>
            </div>

            <div className="min-w-0 lg:border-l lg:border-[#E3E6E3] lg:pl-6">
              <dt className="text-xs font-medium text-[#4A554E]">Inspection pass rate</dt>
              <dd className="mt-1.5 font-num text-[34px] font-semibold leading-none tracking-[-0.025em] text-[#134E32] tabular-nums">
                {summary.inspection_pass_rate !== null
                  ? `${(summary.inspection_pass_rate * 100).toFixed(0)}%`
                  : "—"}
              </dd>
            </div>
          </dl>
        )}

        {error && (
          <p role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]">
            {error}
          </p>
        )}

        {/* 3. Two-Column Operations Desk */}
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
          {/* Left: Clean Editorial Ledger */}
          <section className="lg:col-span-8">
            <div className="mb-3 flex items-baseline justify-between gap-4">
              <h2 className="font-display text-2xl font-bold text-[#141917]">
                Active and recent batches
              </h2>
              <span className="font-num text-xs text-[#6E7872] tabular-nums">
                {session ? `${donations.length} listed` : `${publicListings.length} open`}
              </span>
            </div>

            {session ? (
              donations.length === 0 ? (
                <div className="border-y border-[#E3E6E3] py-10 text-center">
                  <p className="text-sm text-[#4A554E]">
                    No surplus batches recorded yet. Stage a photo on the right to start one.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[#E3E6E3] border-y border-[#E3E6E3]">
                  {donations.map((d) => (
                    <div
                      key={d.id}
                      className="flex flex-col justify-between gap-3 py-4 transition-colors hover:bg-[#EFF1EF]/60 sm:flex-row sm:items-center sm:px-2"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="truncate text-sm font-semibold text-[#141917]">{d.food_name}</span>
                          <StatusBadge status={d.status} />
                        </div>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#4A554E]">
                          <span className="font-num tabular-nums">{d.weight_kg.toFixed(1)} kg</span>
                          <span>{d.diet_type}</span>
                          <span>{d.pickup_area_hint}</span>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-4">
                        {!["COMPLETED", "REJECTED", "REJECTED_AT_PICKUP", "DELIVERY_FAILED", "CANCELLED", "EXPIRED"].includes(d.status) ? (
                          <CountdownChip
                            targetIso={d.claim_deadline || d.pickup_deadline}
                            serverOffsetMs={serverOffsetMs}
                            label="Due"
                          />
                        ) : (
                          <span className="font-num text-xs text-[#6E7872] tabular-nums">
                            {formatIST(d.pickup_deadline)}
                          </span>
                        )}
                        <Link
                          href={d.status === "PENDING_REVIEW" && session.user.role === "ADMIN" ? "/review" : `/donations/${d.id}`}
                          className="inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-[#134E32] hover:text-[#0D3824]"
                        >
                          {d.status === "PENDING_REVIEW" && session.user.role === "ADMIN" ? "Review" : "Inspect"}
                          <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )
            ) : publicListings.length === 0 ? (
              <div className="border-y border-[#E3E6E3] py-10 text-center">
                <p className="text-sm text-[#4A554E]">
                  No open batches available right now. Open Donate Food to submit a batch.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#E3E6E3] border-y border-[#E3E6E3]">
                {publicListings.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-col justify-between gap-3 py-4 transition-colors hover:bg-[#EFF1EF]/60 sm:flex-row sm:items-center sm:px-2"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="truncate text-sm font-semibold text-[#141917]">{item.food_name}</span>
                        <StatusBadge status={item.status} />
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#4A554E]">
                        <span className="font-num tabular-nums">{item.weight_kg.toFixed(1)} kg</span>
                        <span>{item.diet_type}</span>
                        <span>{item.pickup_area_hint}</span>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-4">
                      <span className="font-num text-xs text-[#6E7872] tabular-nums">
                        {formatIST(item.pickup_deadline)}
                      </span>
                      <Link
                        href="/dispatch"
                        className="inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-[#134E32] hover:text-[#0D3824]"
                      >
                        Dispatch
                        <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Right: Clean Surplus Intake */}
          <aside className="space-y-4 lg:col-span-4">
            {attachableDonations.length > 0 && (
              <label className="block text-xs font-medium text-[#4A554E]">
                Attach photo to batch
                <select
                  value={selectedDraftId}
                  onChange={(e) => setSelectedDraftId(e.target.value)}
                  className="mt-1.5 block h-11 w-full bg-white px-3 text-base text-[#141917] sm:text-sm"
                >
                  <option value="">Stage for new listing form</option>
                  {attachableDonations.map((d) => (
                    <option key={d.id} value={String(d.id)}>
                      {d.food_name} (Batch {d.id})
                    </option>
                  ))}
                </select>
              </label>
            )}

            <PhotoScanUpload
              file={stagedFile}
              previewUrl={stagedPreview}
              onSelectFile={(f, url) => {
                setStagedFile(f);
                setStagedPreview(url);
              }}
              donationId={targetAttachId}
              onAttachedToDonation={() => void loadData()}
              persistToSession={!targetAttachId}
              title="Photo intake"
              subtitle="Capture or choose a food tray photograph to attach before listing submission."
            />

            {stagedPreview && !targetAttachId && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#BBF7D0] bg-[#ECFDF3] px-4 py-3">
                <span className="text-xs font-medium text-[#15803D]">Photo staged for listing form</span>
                <button
                  type="button"
                  onClick={() => router.push("/donate")}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#134E32] px-3.5 text-xs font-medium text-white hover:bg-[#0D3824]"
                >
                  Continue
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
              </div>
            )}
          </aside>
        </div>

        {/* 4. Deep Forest Verification Band */}
        <section className="rounded-2xl bg-[#0F291E] p-8 text-[#F8F9F8] lg:p-10">
          <div className="flex flex-wrap items-baseline justify-between gap-4">
            <h2 className="font-display text-2xl font-bold text-[#F8F9F8]">
              How every batch is verified
            </h2>
            <Link
              href="/donate"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-[#86EFAC] hover:text-white"
            >
              Start a batch
              <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </Link>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-8 border-t border-white/15 pt-6 sm:grid-cols-2 lg:grid-cols-4">
            {PROTOCOL_STEPS.map((s) => (
              <div key={s.num} className="space-y-2">
                <div className="font-num text-sm font-semibold text-[#86EFAC] tabular-nums">{s.num}</div>
                <h3 className="font-display text-base font-bold text-[#F8F9F8]">{s.title}</h3>
                <p className="text-xs leading-relaxed text-[#B8C7BE]">{s.body}</p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
