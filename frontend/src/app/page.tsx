"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, Mail, MapPin, ShieldCheck } from "lucide-react";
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
  PublicNgoOptionDto,
  PublicOverviewDto,
} from "@/lib/types";
import { AppShell } from "@/components/app-shell";
import { PhotoScanUpload } from "@/components/PhotoScanUpload";
import { CountdownChip, StatusBadge } from "@/components/status-badge";

const CORE_POINTS = [
  "Free AI food photo scan — open to everyone",
  "Verified donor shops — list batch with photo proof",
  "Volunteers check quality in person within 5 km",
] as const;

const FOOD_SOURCES = [
  { label: "Bakeries", note: "Unsold loaves & daily packs" },
  { label: "Kitchens", note: "Fresh extra cooked food trays" },
  { label: "Events", note: "Sealed extra catering meals" },
] as const;

const SAMPLE_PREVIEW_BATCHES = [
  {
    id: "preview-1",
    food_name: "Steamed Basmati Rice & Dal Trays",
    weight_kg: 15.0,
    diet_type: "vegetarian",
    area: "Ashok Nagar → Asha Community Kitchen",
    stageLabel: "In Transit · 5-Check Inspection",
    progressPct: 75,
    status: "INSPECTION_PASSED",
    etaLabel: "ETA 14 min",
  },
  {
    id: "preview-2",
    food_name: "Artisan Whole-Wheat Loaves & Rolls",
    weight_kg: 12.5,
    diet_type: "vegan",
    area: "Residency Rd → Navjeevan Shelter Trust",
    stageLabel: "Claimed inside 5 km · En route",
    progressPct: 50,
    status: "CLAIMED",
    etaLabel: "ETA 18 min",
  },
  {
    id: "preview-3",
    food_name: "Chilled Veg Pulao Catering Boxes",
    weight_kg: 22.0,
    diet_type: "vegetarian",
    area: "Indiranagar → Asha Community Kitchen",
    stageLabel: "Handover Verified · Meals Delivered",
    progressPct: 100,
    status: "COMPLETED",
    etaLabel: "Delivered",
  },
] as const;

function statusProgressPct(status: string): number {
  switch (status) {
    case "COMPLETED":
      return 100;
    case "PICKED_UP":
      return 90;
    case "INSPECTION_PASSED":
      return 75;
    case "CLAIMED":
      return 50;
    case "AVAILABLE":
      return 25;
    default:
      return 15;
  }
}

const PROTOCOL_STEPS = [
  { num: "01", title: "Scan food photo free", body: "Instant visual check with no login." },
  { num: "02", title: "Verify shop & donate", body: "Attach tray proof to list food." },
  { num: "03", title: "NGO & volunteer check", body: "Claim in 5 km and 5 physical checks." },
  { num: "04", title: "Handover & live report", body: "One-time code updates impact log." },
] as const;

export default function OverviewPage() {
  const { session, loading: authLoading, serverOffsetMs } = useAuth();
  const router = useRouter();

  const [donations, setDonations] = useState<DonationDto[]>([]);
  const [publicOverview, setPublicOverview] = useState<PublicOverviewDto | null>(null);
  const [summary, setSummary] = useState<DashboardSummaryDto | null>(null);
  const [ngos, setNgos] = useState<PublicNgoOptionDto[]>([]);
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
      const pub = await apiFetch<PublicOverviewDto>("/api/v1/public/overview");
      setNgos(pub.verified_ngos || []);
      if (session) {
        const [dList, sum] = await Promise.all([
          apiFetch<DonationDto[]>("/api/v1/donations"),
          apiFetch<DashboardSummaryDto>("/api/v1/dashboard/summary"),
        ]);
        setDonations(dList);
        setSummary(sum);
        setPublicOverview(null);
      } else {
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
      {/* 1. Hero Above the Fold: Colored Simple Motive + Meaningful Rescue Photograph */}
      <section className="relative w-full overflow-hidden bg-[#10281B] text-[#F4F6F4]">
        <img
          src="/images/backdrop-kitchen.webp"
          alt=""
          aria-hidden="true"
          className="absolute inset-0 h-full w-full object-cover object-center opacity-35"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "linear-gradient(105deg, rgba(13, 36, 24, 0.96) 0%, rgba(18, 52, 35, 0.9) 55%, rgba(16, 40, 27, 0.78) 100%)",
          }}
        />

        <div className="relative mx-auto grid max-w-7xl grid-cols-1 items-center gap-8 px-6 py-8 lg:grid-cols-12 lg:px-8 lg:py-11">
          <div className="space-y-4 lg:col-span-6">
            <p className="font-num text-xs font-medium text-[#E59F3E]">
              Rescue surplus food · Zero waste
            </p>
            <h1 className="font-display text-3xl font-medium leading-[1.08] tracking-[-0.028em] text-white sm:text-[42px]">
              Don&apos;t waste the food —{" "}
              <span className="text-[#E59F3E]">give it to NGOs</span>{" "}
              <span className="text-[#86EFAC]">who feed people in need</span>
            </h1>
            <p className="text-[15px] leading-relaxed text-[#DCE5DF]">
              Fresh extra food reaches nearby shelters within 5 km instead of going to waste.
            </p>

            <ul className="space-y-1.5 text-sm text-[#EAF1EC]">
              {CORE_POINTS.map((pt) => (
                <li key={pt} className="flex items-center gap-2.5">
                  <Check className="h-4 w-4 shrink-0 text-[#86EFAC]" strokeWidth={2} aria-hidden="true" />
                  <span>{pt}</span>
                </li>
              ))}
            </ul>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href={session ? "/donate" : "/login?tab=donor"}
                className="inline-flex min-h-10 items-center rounded-lg bg-[#E59F3E] px-5 py-2 text-sm font-semibold text-[#111A15] hover:bg-[#EDA94C]"
              >
                {session ? "Donate & attach proof" : "Verify shop & donate"}
              </Link>
              <Link
                href={session?.user.role === "VOLUNTEER" ? "/volunteer" : "/login?tab=volunteer"}
                className="inline-flex min-h-10 items-center rounded-lg border border-white/25 px-4 py-2 text-sm font-medium text-white hover:border-[#86EFAC] hover:text-[#86EFAC]"
              >
                {session?.user.role === "VOLUNTEER" ? "Volunteer tasks" : "Join volunteer"}
              </Link>
              <Link
                href="/login?tab=ngo"
                className="inline-flex min-h-10 items-center gap-1.5 px-2 py-2 text-sm font-medium text-[#86EFAC] hover:text-white"
              >
                Partner NGO
                <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </Link>
            </div>
          </div>

          {/* Right inside First Screen: Compact Visual Mission Photo + Photo Intake / Free AI Food Scan */}
          <div id="photo-intake" className="space-y-3.5 lg:col-span-6">
            <div className="overflow-hidden rounded-xl ring-1 ring-white/20 shadow-lg">
              <div className="relative h-36 sm:h-40 w-full">
                <img
                  src="/images/backdrop-harvest.webp"
                  alt="Fresh bread loaves, crisp greens, and orchard fruit shared with local NGOs"
                  className="h-full w-full object-cover object-center"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0C1D14]/90 via-[#0C1D14]/25 to-transparent"
                />
                <p className="absolute bottom-2.5 left-3.5 right-3.5 font-num text-xs font-medium text-[#EAF1EC]">
                  Kitchens share extra food → verified NGOs claim in 5 km → volunteers deliver safely
                </p>
              </div>
            </div>

            {attachableDonations.length > 0 && (
              <label className="block text-xs font-medium text-[#DCE5DF]">
                Attach photo to open batch
                <select
                  value={selectedDraftId}
                  onChange={(e) => setSelectedDraftId(e.target.value)}
                  className="mt-1 block h-9 w-full bg-white px-3 text-sm text-[#141715]"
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
              compact
              title="Photo intake & free food scan"
              subtitle="Scan or upload a food photo free — sign in only to assign an NGO."
            />

            {stagedPreview && !targetAttachId && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#BBF7D0] bg-[#ECFDF3] px-3.5 py-2">
                <span className="text-xs font-medium text-[#14532D]">
                  {session ? "Photo ready for donation proof" : "Verify your shop to route this batch"}
                </span>
                <button
                  type="button"
                  onClick={() => router.push(session ? "/donate" : "/login?tab=donor")}
                  className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-[#16462F] px-3 text-xs font-medium text-white hover:bg-[#103423]"
                >
                  {session ? "Donate & proof" : "Verify & donate"}
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 3. Emerald Shield Impact & Sources Band */}
      <section className="w-full bg-[#16462F] text-white">
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-8 px-6 py-9 lg:grid-cols-12 lg:px-8">
          <div className="lg:col-span-7">
            {summary && (
              <dl className="grid grid-cols-2 gap-6 sm:grid-cols-4">
                <div>
                  <dt className="text-xs text-[#BCE0CA]">Rescued food</dt>
                  <dd className="mt-1 font-num text-3xl font-semibold text-white tabular-nums">
                    {summary.rescued_weight_kg.toFixed(1)} kg
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[#BCE0CA]">Meals served</dt>
                  <dd className="mt-1 font-num text-3xl font-semibold text-[#E59F3E] tabular-nums">
                    {summary.estimated_servings.toFixed(0)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[#BCE0CA]">Open batches</dt>
                  <dd className="mt-1 font-num text-3xl font-semibold text-white tabular-nums">
                    {activeCount}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[#BCE0CA]">Pass rate</dt>
                  <dd className="mt-1 font-num text-3xl font-semibold text-[#86EFAC] tabular-nums">
                    {summary.inspection_pass_rate !== null
                      ? `${(summary.inspection_pass_rate * 100).toFixed(0)}%`
                      : "—"}
                  </dd>
                </div>
              </dl>
            )}
          </div>

          <div className="grid grid-cols-3 gap-4 border-t border-white/15 pt-5 lg:col-span-5 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
            {FOOD_SOURCES.map((s) => (
              <div key={s.label}>
                <div className="text-sm font-semibold text-[#E59F3E]">{s.label}</div>
                <div className="mt-0.5 text-xs text-[#DCE5DF]">{s.note}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 4. Batches Ledger + Verified NGO Network & Contact Section */}
      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-10 px-6 py-12 lg:grid-cols-12 lg:px-8">
        <section className="lg:col-span-7">
          <div className="mb-4 flex items-baseline justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <span className="h-2 w-2 rounded-full bg-[#15803D]" aria-hidden="true" />
              <h2 className="font-display text-2xl font-medium text-[#141715]">
                Active and recent batches
              </h2>
            </div>
            <span className="font-num text-xs text-[#48504B] tabular-nums">
              {session
                ? `${donations.length} listed`
                : publicListings.length > 0
                  ? `${publicListings.length} live`
                  : "Sample workflow"}
            </span>
          </div>

          {error && (
            <p role="alert" className="mb-4 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]">
              {error}
            </p>
          )}

          {session ? (
            donations.length === 0 ? (
              <div className="border-y border-[#DCE0DD] py-10 text-center text-sm text-[#48504B]">
                No batches yet. Scan or upload a photo above to list food.
              </div>
            ) : (
              <div className="divide-y divide-[#DCE0DD] border-y border-[#DCE0DD]">
                {donations.map((d) => {
                  const pct = statusProgressPct(d.status);
                  return (
                    <div
                      key={d.id}
                      className="space-y-2.5 py-4 transition-colors hover:bg-[#EAECEB]/60 sm:px-2"
                    >
                      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <span className="truncate text-sm font-medium text-[#141715]">{d.food_name}</span>
                            <StatusBadge status={d.status} />
                          </div>
                          <div className="flex flex-wrap items-center gap-x-4 text-xs text-[#48504B]">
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
                            <span className="font-num text-xs text-[#48504B] tabular-nums">
                              {formatIST(d.pickup_deadline)}
                            </span>
                          )}
                          <Link
                            href={d.status === "PENDING_REVIEW" && session.user.role === "ADMIN" ? "/review" : `/donations/${d.id}`}
                            className="inline-flex min-h-9 items-center gap-1 text-xs font-medium text-[#16462F] hover:text-[#0E2E1F]"
                          >
                            {d.status === "PENDING_REVIEW" && session.user.role === "ADMIN" ? "Review" : "Inspect"}
                            <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                          </Link>
                        </div>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#DCE0DD]">
                        <div
                          className="h-full rounded-full bg-[#16462F]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : publicListings.length > 0 ? (
            <div className="divide-y divide-[#DCE0DD] border-y border-[#DCE0DD]">
              {publicListings.map((item) => {
                const pct = statusProgressPct(item.status);
                return (
                  <div
                    key={item.id}
                    className="space-y-2.5 py-4 transition-colors hover:bg-[#EAECEB]/60 sm:px-2"
                  >
                    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="truncate text-sm font-medium text-[#141715]">{item.food_name}</span>
                          <StatusBadge status={item.status} />
                        </div>
                        <div className="flex flex-wrap items-center gap-x-4 text-xs text-[#48504B]">
                          <span className="font-num tabular-nums">{item.weight_kg.toFixed(1)} kg</span>
                          <span>{item.diet_type}</span>
                          <span>{item.pickup_area_hint}</span>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-4">
                        <span className="font-num text-xs text-[#48504B] tabular-nums">
                          {formatIST(item.pickup_deadline)}
                        </span>
                        <Link
                          href="/dispatch"
                          className="inline-flex min-h-9 items-center gap-1 text-xs font-medium text-[#16462F] hover:text-[#0E2E1F]"
                        >
                          Dispatch
                          <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                        </Link>
                      </div>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#DCE0DD]">
                      <div
                        className="h-full rounded-full bg-[#16462F]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="divide-y divide-[#DCE0DD] rounded-xl border border-[#DCE0DD] bg-white px-4">
                {SAMPLE_PREVIEW_BATCHES.map((b) => (
                  <div key={b.id} className="space-y-2.5 py-4">
                    <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-sm font-medium text-[#141715]">{b.food_name}</span>
                          <StatusBadge status={b.status} />
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 text-xs text-[#48504B]">
                          <span className="font-num tabular-nums">{b.weight_kg.toFixed(1)} kg</span>
                          <span>{b.diet_type}</span>
                          <span>{b.area}</span>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-3 text-xs">
                        <span className="font-num font-medium text-[#16462F] tabular-nums">{b.etaLabel}</span>
                        <Link href="/donate" className="font-medium text-[#141715] hover:text-[#16462F]">
                          List live →
                        </Link>
                      </div>
                    </div>
                    <div className="space-y-1">
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#EAECEB]">
                        <div
                          className="h-full rounded-full bg-[#16462F]"
                          style={{ width: `${b.progressPct}%` }}
                        />
                      </div>
                      <div className="flex justify-between text-xs text-[#48504B]">
                        <span>{b.stageLabel}</span>
                        <span className="font-num tabular-nums">{b.progressPct}%</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              <p className="text-xs text-[#48504B]">
                Sample workflow preview shown until the first live shop batch is submitted.{" "}
                <Link href="/login?tab=donor" className="font-medium text-[#16462F] underline">
                  Post first batch now →
                </Link>
              </p>
            </div>
          )}
        </section>

        <aside id="ngo-network" className="space-y-5 lg:col-span-5">
          <div>
            <p className="font-num text-xs font-medium text-[#9A4316]">NGO Network & Contact</p>
            <h2 className="mt-1 font-display text-2xl font-medium text-[#141715]">
              How NGOs & donors connect
            </h2>
            <p className="mt-1 text-xs text-[#48504B]">
              NGOs claim nearby food within 5 km. Claiming unlocks pickup address and volunteer delivery.
            </p>
          </div>

          <div className="divide-y divide-[#DCE0DD] rounded-xl border border-[#DCE0DD] bg-white">
            {ngos.length === 0 ? (
              <div className="p-4 text-xs text-[#48504B]">Partner NGOs online across 5 km pickup zones.</div>
            ) : (
              ngos.map((ngo) => (
                <div key={ngo.id} className="flex items-start justify-between gap-3 p-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 text-sm font-medium text-[#141715]">
                      <ShieldCheck className="h-4 w-4 text-[#16462F]" strokeWidth={1.75} aria-hidden="true" />
                      <span>{ngo.name}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 text-xs text-[#48504B]">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                        {ngo.area_hint}
                      </span>
                      {ngo.capacity_kg && (
                        <span className="font-num tabular-nums">{ngo.capacity_kg} kg cap</span>
                      )}
                      {ngo.operating_hours?.open && (
                        <span className="font-num tabular-nums">
                          {ngo.operating_hours.open}–{ngo.operating_hours.close}
                        </span>
                      )}
                    </div>
                  </div>
                  <Link
                    href="/dispatch"
                    className="shrink-0 text-xs font-medium text-[#16462F] hover:underline"
                  >
                    Dispatch
                  </Link>
                </div>
              ))
            )}
          </div>

          <div className="rounded-xl border border-[#DCE0DD] bg-[#EAECEB] p-4 space-y-3">
            <div className="text-xs font-semibold text-[#141715]">Onboard or contact RescueByte NGO Desk</div>
            <div className="flex flex-wrap gap-2.5">
              <Link
                href="/login?tab=ngo"
                className="inline-flex min-h-9 items-center rounded-lg bg-[#16462F] px-3.5 text-xs font-medium text-white hover:bg-[#103423]"
              >
                Register your NGO
              </Link>
              <Link
                href="/login?tab=donor"
                className="inline-flex min-h-9 items-center rounded-lg border border-[#C4C9C5] bg-white px-3.5 text-xs font-medium text-[#141715] hover:border-[#16462F]"
              >
                Verify donor shop
              </Link>
              <a
                href="mailto:ops@rescuebyte.local"
                className="inline-flex min-h-9 items-center gap-1.5 text-xs font-medium text-[#16462F] hover:underline"
              >
                <Mail className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                ops@rescuebyte.local
              </a>
            </div>
          </div>
        </aside>
      </div>

      {/* 5. Compact 4-Step Verification Band */}
      <section className="w-full border-t border-white/10 bg-[#10281B] text-[#F4F6F4]">
        <div className="mx-auto max-w-7xl px-6 py-12 lg:px-8">
          <div className="flex flex-wrap items-baseline justify-between gap-4">
            <h2 className="font-display text-xl font-medium text-white">
              How every batch moves
            </h2>
            <div className="flex flex-wrap items-center gap-5 text-xs font-medium">
              <Link href="/dispatch" className="text-[#BCE0CA] hover:text-white">Live Dispatch</Link>
              <Link href="/reports" className="text-[#BCE0CA] hover:text-white">Reports</Link>
              <Link href="/login?tab=volunteer" className="text-[#E59F3E] hover:text-white">
                Register volunteer →
              </Link>
            </div>
          </div>

          <div className="mt-6 grid grid-cols-2 gap-6 border-t border-white/15 pt-6 lg:grid-cols-4">
            {PROTOCOL_STEPS.map((s) => (
              <div key={s.num} className="space-y-1.5">
                <div className="font-num text-xs font-semibold text-[#E59F3E] tabular-nums">{s.num}</div>
                <div className="font-display text-sm font-medium text-white">{s.title}</div>
                <p className="text-xs text-[#BCE0CA]">{s.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </AppShell>
  );
}
