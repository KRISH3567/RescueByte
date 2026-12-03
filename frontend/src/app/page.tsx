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

const FOOD_SOURCES = [
  {
    title: "Shops & Bakeries",
    detail: "Bread, buns, and fresh trays close to their use-by time that did not sell.",
  },
  {
    title: "Hotels & Kitchens",
    detail: "Clean untouched cooked dishes left after lunch or dinner service.",
  },
  {
    title: "Offices & Events",
    detail: "Sealed extra catering meals packed after meetings and gatherings.",
  },
] as const;

const PROTOCOL_STEPS = [
  {
    num: "01",
    title: "Free food photo check",
    body: "Anyone can scan or upload a food photo with no sign-in to run an advisory visual check.",
  },
  {
    num: "02",
    title: "Donor shop verification & proof",
    body: "Shops and donors verify their kitchen details, attach food proof, and submit the batch to NGOs.",
  },
  {
    num: "03",
    title: "NGO claim & volunteer 5 checks",
    body: "A nearby NGO claims the batch and a registered volunteer arrives to run five physical quality checks.",
  },
  {
    num: "04",
    title: "Handover code & EOD reports",
    body: "A one-time pickup code logs delivery straight into live dispatch, admin audit logs, and daily reports.",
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
    <AppShell allowPublic fullBleed onLiveRefresh={loadData}>
      {/* 1. First Page Above-the-Fold Scene Hero: 2-3 Line Motive + Free Photo Intake Directly Inside First Viewport */}
      <section className="relative w-full overflow-hidden bg-[#121714] text-[#F4F5F4]">
        <img
          src="/images/backdrop-kitchen.webp"
          alt="Stainless kitchen trays of cooked vegetables and herbs ready for food rescue"
          className="absolute inset-0 h-full w-full object-cover object-center opacity-60"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "linear-gradient(100deg, rgba(16, 21, 18, 0.96) 0%, rgba(16, 21, 18, 0.88) 52%, rgba(16, 21, 18, 0.72) 100%)",
          }}
        />

        <div className="relative mx-auto grid max-w-7xl grid-cols-1 items-center gap-10 px-6 py-12 lg:grid-cols-12 lg:px-8 lg:py-16">
          {/* Left: Concise 2-3 Line Motive & Clear Paths */}
          <div className="space-y-5 lg:col-span-6">
            <p className="font-num text-xs font-medium text-[#E59F3E]">
              Free food check · Verified donors · 5 km NGO & volunteer dispatch
            </p>
            <h1 className="font-display text-3xl font-medium leading-[1.08] tracking-[-0.028em] text-white sm:text-5xl">
              Route surplus food to nearby NGOs before time runs out
            </h1>
            <p className="max-w-xl text-[15.5px] leading-[1.6] text-[#DCE2DE]">
              Good food goes to waste every day when use-by dates come near. RescueByte lets anyone scan food photos free, lets verified shops donate with proof, and sends local NGOs and volunteers within 5 km to share meals.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href={session ? "/donate" : "/login?tab=donor"}
                className="inline-flex min-h-11 items-center rounded-lg bg-[#E59F3E] px-5 py-2.5 text-sm font-semibold text-[#141715] hover:bg-[#EDA94C]"
              >
                {session ? "Donate & attach proof" : "Verify shop & donate"}
              </Link>
              <Link
                href={session?.user.role === "VOLUNTEER" ? "/volunteer" : "/login?tab=volunteer"}
                className="inline-flex min-h-11 items-center rounded-lg border border-white/25 px-4 py-2.5 text-sm font-medium text-white hover:border-[#E59F3E] hover:text-[#E59F3E]"
              >
                {session?.user.role === "VOLUNTEER" ? "Volunteer tasks" : "Register as volunteer"}
              </Link>
              <Link
                href="/dispatch"
                className="inline-flex min-h-11 items-center gap-1.5 px-2 py-2.5 text-sm font-medium text-[#D7DDD9] hover:text-white"
              >
                Live dispatch
                <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </Link>
            </div>
          </div>

          {/* Right: Photo Intake Right Inside First Screen (Free Visual Check for All Visitors) */}
          <div id="photo-intake" className="space-y-3 lg:col-span-6">
            {attachableDonations.length > 0 && (
              <label className="block text-xs font-medium text-[#D7DDD9]">
                Attach photo to your open batch
                <select
                  value={selectedDraftId}
                  onChange={(e) => setSelectedDraftId(e.target.value)}
                  className="mt-1.5 block h-10 w-full bg-white px-3 text-sm text-[#141715]"
                >
                  <option value="">Free photo scan / new donation draft</option>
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
              enablePublicScan={!targetAttachId}
              title="Photo intake & free food scan"
              subtitle="Scan or upload any food tray photo free for visual screening—no account needed. Verify your shop only if you want to assign an NGO."
            />

            {stagedPreview && !targetAttachId && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#BBF7D0] bg-[#ECFDF3] px-4 py-2.5">
                <span className="text-xs font-medium text-[#14532D]">
                  {session
                    ? "Photo ready to submit with donation proof"
                    : "Verify your shop details to route this food to an NGO"}
                </span>
                <button
                  type="button"
                  onClick={() => router.push(session ? "/donate" : "/login?tab=donor")}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#134E32] px-3.5 text-xs font-medium text-white hover:bg-[#0D3824]"
                >
                  {session ? "Donate & add proof" : "Verify & donate"}
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 2. Edge-to-Edge Main Sources Band */}
      <section className="w-full border-b border-[#DCE0DD] bg-[#EAECEB]">
        <div className="mx-auto grid max-w-7xl grid-cols-1 gap-6 px-6 py-8 sm:grid-cols-3 lg:px-8">
          {FOOD_SOURCES.map((source) => (
            <div key={source.title} className="space-y-1">
              <div className="text-sm font-semibold text-[#141715]">{source.title}</div>
              <p className="text-xs leading-relaxed text-[#48504B]">{source.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 3. Open Telemetry & Hairline Batch Ledger */}
      <div className="mx-auto max-w-7xl space-y-12 px-6 py-10 lg:px-8">
        {summary && (
          <dl className="grid grid-cols-2 gap-6 border-b border-[#DCE0DD] pb-8 lg:grid-cols-4">
            <div className="min-w-0">
              <dt className="text-xs font-medium text-[#48504B]">Rescued food</dt>
              <dd className="mt-1.5 font-num text-[34px] font-medium leading-none tracking-[-0.025em] text-[#141715] tabular-nums">
                {summary.rescued_weight_kg.toFixed(1)} kg
              </dd>
            </div>

            <div className="min-w-0 lg:border-l lg:border-[#DCE0DD] lg:pl-6">
              <dt className="text-xs font-medium text-[#48504B]">Estimated meals</dt>
              <dd className="mt-1.5 font-num text-[34px] font-medium leading-none tracking-[-0.025em] text-[#141715] tabular-nums">
                {summary.estimated_servings.toFixed(0)}
              </dd>
            </div>

            <div className="min-w-0 lg:border-l lg:border-[#DCE0DD] lg:pl-6">
              <dt className="text-xs font-medium text-[#48504B]">Active batches</dt>
              <dd className="mt-1.5 font-num text-[34px] font-medium leading-none tracking-[-0.025em] text-[#141715] tabular-nums">
                {activeCount}
              </dd>
            </div>

            <div className="min-w-0 lg:border-l lg:border-[#DCE0DD] lg:pl-6">
              <dt className="text-xs font-medium text-[#48504B]">Inspection pass rate</dt>
              <dd className="mt-1.5 font-num text-[34px] font-medium leading-none tracking-[-0.025em] text-[#134E32] tabular-nums">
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

        <section>
          <div className="mb-4 flex items-baseline justify-between gap-4">
            <h2 className="font-display text-2xl font-medium text-[#141715]">
              Active and recent batches
            </h2>
            <span className="font-num text-xs text-[#6A726D] tabular-nums">
              {session ? `${donations.length} listed` : `${publicListings.length} open`}
            </span>
          </div>

          {session ? (
            donations.length === 0 ? (
              <div className="border-y border-[#DCE0DD] py-10 text-center">
                <p className="text-sm text-[#48504B]">
                  No surplus batches recorded yet. Scan or upload a photo above to start one.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#DCE0DD] border-y border-[#DCE0DD]">
                {donations.map((d) => (
                  <div
                    key={d.id}
                    className="flex flex-col justify-between gap-3 py-4 transition-colors hover:bg-[#EAECEB]/60 sm:flex-row sm:items-center sm:px-2"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="truncate text-sm font-medium text-[#141715]">{d.food_name}</span>
                        <StatusBadge status={d.status} />
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#48504B]">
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
                        <span className="font-num text-xs text-[#6A726D] tabular-nums">
                          {formatIST(d.pickup_deadline)}
                        </span>
                      )}
                      <Link
                        href={d.status === "PENDING_REVIEW" && session.user.role === "ADMIN" ? "/review" : `/donations/${d.id}`}
                        className="inline-flex min-h-9 items-center gap-1 text-xs font-medium text-[#134E32] hover:text-[#0D3824]"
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
            <div className="border-y border-[#DCE0DD] py-10 text-center">
              <p className="text-sm text-[#48504B]">
                No open batches available right now. Open Donate Food to submit a batch.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#DCE0DD] border-y border-[#DCE0DD]">
              {publicListings.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col justify-between gap-3 py-4 transition-colors hover:bg-[#EAECEB]/60 sm:flex-row sm:items-center sm:px-2"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="truncate text-sm font-medium text-[#141715]">{item.food_name}</span>
                      <StatusBadge status={item.status} />
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#48504B]">
                      <span className="font-num tabular-nums">{item.weight_kg.toFixed(1)} kg</span>
                      <span>{item.diet_type}</span>
                      <span>{item.pickup_area_hint}</span>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-4">
                    <span className="font-num text-xs text-[#6A726D] tabular-nums">
                      {formatIST(item.pickup_deadline)}
                    </span>
                    <Link
                      href="/dispatch"
                      className="inline-flex min-h-9 items-center gap-1 text-xs font-medium text-[#134E32] hover:text-[#0D3824]"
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
      </div>

      {/* 4. Full-Bleed Architectural Verification Band */}
      <section className="w-full border-t border-white/10 bg-[#171E1A] text-[#F4F5F4]">
        <div className="mx-auto max-w-7xl px-6 py-14 lg:px-8">
          <div className="flex flex-wrap items-baseline justify-between gap-4">
            <h2 className="font-display text-2xl font-medium text-white">
              How every batch is verified
            </h2>
            <div className="flex flex-wrap items-center gap-5 text-sm">
              <Link
                href="/login?tab=volunteer"
                className="font-medium text-[#D7DDD9] hover:text-white"
              >
                Join as volunteer
              </Link>
              <Link
                href="/donate"
                className="inline-flex items-center gap-1.5 font-medium text-[#A7D8B8] hover:text-white"
              >
                Start a batch
                <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </Link>
            </div>
          </div>

          <div className="mt-7 grid grid-cols-1 gap-8 border-t border-white/15 pt-7 sm:grid-cols-2 lg:grid-cols-4">
            {PROTOCOL_STEPS.map((s) => (
              <div key={s.num} className="space-y-2">
                <div className="font-num text-sm font-medium text-[#E59F3E] tabular-nums">{s.num}</div>
                <h3 className="font-display text-base font-medium text-white">{s.title}</h3>
                <p className="text-xs leading-relaxed text-[#BFC6C1]">{s.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </AppShell>
  );
}
