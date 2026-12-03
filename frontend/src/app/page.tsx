"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  ClipboardCheck,
  KeyRound,
  Plus,
  ScanEye,
  ShieldCheck,
  Thermometer,
} from "lucide-react";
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

const TEST_GATES = [
  {
    step: "01",
    title: "Cold-chain & lead-time rule gate",
    detail:
      "Temperature (cold ceiling 7.0 °C or hot/unknown hold), allergens, and pickup windows validate deterministically on submit.",
    icon: Thermometer,
  },
  {
    step: "02",
    title: "EXIF-stripped cloud photo screen",
    detail:
      "GPS metadata is stripped server-side; Gemini screens for spoilage, container damage, or mismatch with donor facts.",
    icon: ScanEye,
  },
  {
    step: "03",
    title: "Mandatory 5-point arrival inspection",
    detail:
      "Before pickup releases, an assigned volunteer checks appearance, smell, seal, labels, and measured temperature.",
    icon: ClipboardCheck,
  },
  {
    step: "04",
    title: "Single-use 6-char handover code",
    detail:
      "Only passing inspections unlock the one-time pickup token and NGO delivery receipt confirmation.",
    icon: KeyRound,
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

  const role = session?.user.role;
  const primaryAction = !session
    ? { href: "/donate", label: "List surplus food" }
    : role === "DONOR"
      ? { href: "/donate", label: "List surplus food" }
      : role === "NGO_COORDINATOR"
        ? { href: "/dispatch", label: "Open dispatch" }
        : role === "VOLUNTEER"
          ? { href: "/volunteer", label: "Open pickup tasks" }
          : role === "ADMIN"
            ? { href: "/review", label: "Review held batches" }
            : { href: "/admin", label: "Admin controls" };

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

  return (
    <AppShell allowPublic onLiveRefresh={loadData}>
      <div className="space-y-6">
        {/* Editorial Food-Photography Showcase Banner */}
        <section className="relative overflow-hidden rounded-2xl border border-[rgba(201,164,97,0.22)] bg-[#0A0908] p-6 shadow-[0_24px_60px_-24px_rgba(0,0,0,0.9)] sm:px-9 sm:py-8">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
            <img
              src="/images/backdrop-harvest.webp"
              alt=""
              className="absolute inset-y-0 left-[12%] h-full w-full object-cover opacity-[0.65] brightness-[0.88] contrast-[1.12] sm:w-[58%]"
              style={{
                maskImage: "linear-gradient(100deg, rgba(0,0,0,0) 0%, rgba(0,0,0,0.92) 38%, rgba(0,0,0,0) 92%)",
                WebkitMaskImage: "linear-gradient(100deg, rgba(0,0,0,0) 0%, rgba(0,0,0,0.92) 38%, rgba(0,0,0,0) 92%)",
              }}
            />
            <img
              src="/images/backdrop-kitchen.webp"
              alt=""
              className="absolute inset-y-0 right-0 h-full w-full object-cover opacity-[0.82] brightness-[0.90] contrast-[1.14] mix-blend-screen sm:w-[66%]"
              style={{
                maskImage: "linear-gradient(260deg, rgba(0,0,0,1) 24%, rgba(0,0,0,0.68) 60%, rgba(0,0,0,0) 92%)",
                WebkitMaskImage: "linear-gradient(260deg, rgba(0,0,0,1) 24%, rgba(0,0,0,0.68) 60%, rgba(0,0,0,0) 92%)",
              }}
            />
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_82%_32%,rgba(201,164,97,0.16),transparent_54%)]" />
            <div className="absolute inset-0 bg-gradient-to-r from-[#090807] via-[#090807]/82 to-[#090807]/22" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#090807]/80 via-transparent to-[#090807]/30" />
          </div>

          <div className="relative z-10 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-xl space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <img
                  src="/images/rescuebyte-logo.png"
                  alt="RescueByte emblem"
                  width={44}
                  height={44}
                  className="h-11 w-11 shrink-0 rounded-xl object-cover ring-1 ring-inset ring-white/15 shadow-lg"
                />
                <span className="inline-flex items-center gap-2 rounded-md border border-[rgba(201,164,97,0.28)] bg-[#14120E]/90 px-3 py-1 text-xs font-medium text-[#EDE6D8] backdrop-blur-sm">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#C9A461]" strokeWidth={1.5} aria-hidden="true" />
                  Food rescue and verification network
                </span>
              </div>

              <div className="space-y-2">
                <h1 className="font-display text-3xl leading-[1.12] tracking-tight text-[#F3EFE6] sm:text-4xl">
                  Food rescue dispatch
                </h1>
                <p className="text-sm leading-relaxed text-[#D8D0C4] sm:text-[15px]">
                  RescueByte matches surplus food from hotels, bakeries, and commercial kitchens to verified local NGOs within 5 km before expiry — verified with cold-chain checks, EXIF-stripped Gemini photo screening, and mandatory physical inspection at pickup.
                </p>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-3">
              {!session && (
                <Link
                  href="/donate"
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[rgba(243,239,230,0.22)] bg-[#14120E]/80 px-4 text-sm font-medium text-[#F3EFE6] backdrop-blur-md hover:border-[rgba(201,164,97,0.5)]"
                >
                  Open donor form
                  <ArrowRight className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                </Link>
              )}
              <Link
                href={session ? primaryAction.href : "/login?next=/donate"}
                className="btn-bronze inline-flex h-10 items-center gap-2 rounded-lg pl-3.5 pr-4 text-sm font-semibold"
              >
                <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                {session ? primaryAction.label : "Sign in to dispatch"}
              </Link>
            </div>
          </div>
        </section>

        {/* Compact Full-Width Telemetry Bar (Zero Clipping Above the Fold) */}
        {summary && (
          <dl className="surface-panel grid grid-cols-2 gap-4 rounded-xl px-5 py-4 sm:grid-cols-4 sm:divide-x sm:divide-[rgba(243,239,230,0.08)]">
            <div className="min-w-0 sm:pr-4">
              <dt className="text-xs text-[#ABA398]">Rescued food</dt>
              <dd className="mt-0.5 text-xl font-medium tracking-tight text-[#F3EFE6] tabular-nums">
                {summary.rescued_weight_kg.toFixed(1)} kg
              </dd>
            </div>
            <div className="min-w-0 sm:px-5">
              <dt className="text-xs text-[#ABA398]">Estimated meals</dt>
              <dd className="mt-0.5 text-xl font-medium tracking-tight text-[#F3EFE6] tabular-nums">
                {summary.estimated_servings.toFixed(0)}
              </dd>
            </div>
            <div className="min-w-0 sm:px-5">
              <dt className="text-xs text-[#ABA398]">Active claims</dt>
              <dd className="mt-0.5 text-xl font-medium tracking-tight text-[#F3EFE6] tabular-nums">
                {summary.active_claims}
              </dd>
            </div>
            <div className="min-w-0 sm:pl-5">
              <dt className="text-xs text-[#ABA398]">
                {session ? "Inspection pass rate" : "Verified NGOs"}
              </dt>
              <dd className="mt-0.5 text-xl font-medium tracking-tight text-[#C9A461] tabular-nums">
                {session
                  ? summary.inspection_pass_rate !== null
                    ? `${(summary.inspection_pass_rate * 100).toFixed(0)}%`
                    : "—"
                  : publicOverview?.verified_ngos_count ?? 0}
              </dd>
            </div>
          </dl>
        )}

        {/* Photo Intake Up Top + How Every Batch Is Tested */}
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:items-start">
          <div className="min-w-0 space-y-4">
            {attachableDonations.length > 0 && (
              <label className="block text-xs text-[#ABA398]">
                Attach photo to
                <select
                  value={selectedDraftId}
                  onChange={(e) => setSelectedDraftId(e.target.value)}
                  className="mt-1.5 block h-11 w-full bg-[#13110E] px-3 text-base text-[#F3EFE6] sm:text-sm"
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
              subtitle="Scan with camera or upload a container photo to run EXIF stripping and visual screening."
            />

            {stagedPreview && !targetAttachId && (
              <div className="surface-panel flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3">
                <span className="text-sm text-[#F3EFE6]">Photo staged for your new batch listing</span>
                <button
                  type="button"
                  onClick={() => router.push(session ? "/donate" : "/login?next=/donate")}
                  className="btn-bronze inline-flex min-h-9 items-center gap-1.5 rounded-lg px-4 text-xs font-semibold"
                >
                  {session ? "Continue on form" : "Sign in and attach"}
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
                </button>
              </div>
            )}
          </div>

          {/* How Every Batch Is Tested (4-Stage Verification Protocol) */}
          <section className="surface-panel min-w-0 rounded-xl p-5 sm:p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[rgba(243,239,230,0.09)] pb-3">
              <h2 className="text-base font-medium text-[#F3EFE6]">How every batch is tested</h2>
              <Link
                href={session ? "/donate" : "/login?next=/donate"}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#C9A461] hover:text-[#DAB97B]"
              >
                Test a live batch
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
              </Link>
            </div>

            <div className="divide-y divide-[rgba(243,239,230,0.08)]">
              {TEST_GATES.map((gate) => {
                const Icon = gate.icon;
                return (
                  <div key={gate.step} className="flex items-start gap-3.5 py-3 first:pt-4 last:pb-1">
                    <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[rgba(201,164,97,0.28)] bg-[#1B1814] text-[#C9A461]">
                      <Icon className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-medium text-[#F3EFE6]">{gate.title}</h3>
                      <p className="mt-0.5 text-xs leading-relaxed text-[#ABA398]">{gate.detail}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        {error && (
          <p role="alert" className="rounded-lg border border-[#F87171]/25 bg-[#F87171]/12 px-4 py-3 text-sm text-[#FCA5A5]">
            {error}
          </p>
        )}

        {/* Active & Recent Batches Ledger */}
        <section>
          <div className="mb-3 flex items-baseline justify-between gap-4">
            <h2 className="font-display text-2xl text-[#F3EFE6]">
              {session ? "Active and recent batches" : "Available verified surplus"}
            </h2>
            <span className="text-sm text-[#ABA398] tabular-nums">
              {session ? `${donations.length} listed` : `${publicListings.length} active`}
            </span>
          </div>

          {session ? (
            donations.length === 0 ? (
              <div className="surface-panel rounded-xl px-6 py-10 text-center">
                <p className="mx-auto max-w-md text-sm text-[#ABA398]">
                  No surplus batches recorded yet. Scan or upload a photo above to start one.
                </p>
                {session.user.role === "DONOR" && (
                  <Link
                    href="/donate"
                    className="btn-bronze mt-4 inline-flex min-h-10 items-center rounded-lg px-5 text-sm font-semibold"
                  >
                    Create first batch
                  </Link>
                )}
              </div>
            ) : (
              <div className="surface-panel divide-y divide-[rgba(243,239,230,0.08)] rounded-xl">
                {donations.map((d) => (
                  <div
                    key={d.id}
                    className="flex flex-col justify-between gap-3 px-5 py-4 transition-colors hover:bg-white/[0.02] sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="truncate text-base font-medium text-[#F3EFE6]">{d.food_name}</span>
                        <StatusBadge status={d.status} />
                      </div>
                      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-[#ABA398] tabular-nums">
                        <span>{d.weight_kg} kg {d.diet_type}</span>
                        <span>{d.pickup_area_hint}</span>
                        <span>Pickup by {formatIST(d.pickup_deadline)}</span>
                        <span>{d.has_photo ? "Photo attached" : "No photo"}</span>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-5">
                      {!["COMPLETED", "REJECTED", "REJECTED_AT_PICKUP", "DELIVERY_FAILED", "CANCELLED", "EXPIRED"].includes(d.status) ? (
                        <CountdownChip
                          targetIso={d.claim_deadline || d.pickup_deadline}
                          serverOffsetMs={serverOffsetMs}
                          label={d.claim_deadline ? "Claim window" : "Pickup"}
                        />
                      ) : (
                        <span className="text-xs text-[#ABA398]">Closed</span>
                      )}
                      <Link
                        href={`/donations/${d.id}`}
                        className="inline-flex min-h-10 items-center gap-1 text-sm font-medium text-[#C9A461] hover:text-[#DAB97B]"
                      >
                        Inspect
                        <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : publicListings.length === 0 ? (
            <div className="surface-panel rounded-xl px-6 py-10 text-center">
              <p className="mx-auto max-w-md text-sm text-[#ABA398]">
                No open batches right now. Sign in as a donor organization to create a listing.
              </p>
              <Link
                href="/login?next=/donate"
                className="btn-bronze mt-4 inline-flex min-h-10 items-center rounded-lg px-5 text-sm font-semibold"
              >
                Sign in as donor
              </Link>
            </div>
          ) : (
            <div className="surface-panel divide-y divide-[rgba(243,239,230,0.08)] rounded-xl">
              {publicListings.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col justify-between gap-3 px-5 py-4 transition-colors hover:bg-white/[0.02] sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="truncate text-base font-medium text-[#F3EFE6]">{item.food_name}</span>
                      <StatusBadge status={item.status} />
                    </div>
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-[#ABA398] tabular-nums">
                      <span>{item.donor_org_name}</span>
                      <span>{item.weight_kg} kg {item.diet_type}</span>
                      <span>{item.pickup_area_hint}</span>
                      <span>Pickup by {formatIST(item.pickup_deadline)}</span>
                    </div>
                  </div>
                  <Link
                    href="/login?next=/dispatch"
                    className="inline-flex min-h-10 shrink-0 items-center gap-1 text-sm font-medium text-[#C9A461] hover:text-[#DAB97B]"
                  >
                    Sign in to claim
                    <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                  </Link>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
