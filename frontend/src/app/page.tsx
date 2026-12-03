"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Plus, ShieldCheck } from "lucide-react";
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
      <div className="space-y-8">
        {/* Atmospheric Food-Photography Hero with Bespoke Emblem & What RescueByte Does */}
        <section className="surface-panel relative overflow-hidden rounded-2xl bg-[#080706] p-6 sm:p-10">
          {/* Overlapped Merged Darkroom Culinary Background Layers */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
            <img
              src="/images/backdrop-harvest.webp"
              alt=""
              className="absolute inset-y-0 left-0 h-full w-full object-cover opacity-[0.68] brightness-[0.84] contrast-[1.12] sm:w-[68%]"
              style={{
                maskImage: "linear-gradient(104deg, rgba(0,0,0,0.85) 18%, rgba(0,0,0,0.95) 52%, rgba(0,0,0,0) 94%)",
                WebkitMaskImage: "linear-gradient(104deg, rgba(0,0,0,0.85) 18%, rgba(0,0,0,0.95) 52%, rgba(0,0,0,0) 94%)",
              }}
            />
            <img
              src="/images/backdrop-kitchen.webp"
              alt=""
              className="absolute inset-y-0 right-0 h-full w-full object-cover opacity-[0.76] brightness-[0.86] contrast-[1.12] mix-blend-screen sm:w-[68%]"
              style={{
                maskImage: "linear-gradient(256deg, rgba(0,0,0,0.98) 28%, rgba(0,0,0,0.65) 62%, rgba(0,0,0,0) 94%)",
                WebkitMaskImage: "linear-gradient(256deg, rgba(0,0,0,0.98) 28%, rgba(0,0,0,0.65) 62%, rgba(0,0,0,0) 94%)",
              }}
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#070605]/88 via-[#070605]/55 to-[#070605]/20" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#070605]/80 via-transparent to-[#070605]/35" />
          </div>

          <div className="relative z-10 flex flex-col gap-7 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl space-y-5">
              <div className="flex flex-wrap items-center gap-3.5">
                <img
                  src="/images/rescuebyte-logo.png"
                  alt="RescueByte logo"
                  width={48}
                  height={48}
                  className="h-12 w-12 shrink-0 rounded-xl object-cover ring-1 ring-inset ring-white/15 shadow-lg"
                />
                <span className="inline-flex items-center gap-2 rounded-md border border-[rgba(243,239,230,0.16)] bg-[#14120F]/90 px-3 py-1 text-xs font-medium text-[#E7E0D3]">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#C9A461]" strokeWidth={1.5} aria-hidden="true" />
                  Food rescue &amp; verification network
                </span>
              </div>

              <div className="space-y-3">
                <h1 className="font-display text-3xl leading-[1.12] tracking-tight text-[#F3EFE6] sm:text-4xl">
                  Food rescue dispatch
                </h1>
                <p className="text-sm leading-relaxed text-[#D4CCC0] sm:text-base">
                  RescueByte connects hotels, bakeries, and event kitchens with verified local NGOs within 5 km before safe food expires. Every batch clears deterministic cold-chain checks and cloud photo screening, requires a mandatory on-site physical inspection by an assigned volunteer, and unlocks pickup only through a single-use handover code.
                </p>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-3">
              {!session && (
                <Link
                  href="/donate"
                  className="inline-flex h-11 items-center gap-1.5 rounded-lg border border-[rgba(243,239,230,0.20)] bg-[#151310]/85 px-4 text-sm font-medium text-[#F3EFE6] hover:border-[rgba(243,239,230,0.36)]"
                >
                  Open donor form
                  <ArrowRight className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                </Link>
              )}
              <Link
                href={session ? primaryAction.href : "/login?next=/donate"}
                className="inline-flex h-11 items-center gap-2 rounded-lg bg-[#F3EFE6] pl-4 pr-5 text-sm font-semibold text-[#0D0C0A] hover:bg-[#E5DED2]"
              >
                <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                {session ? primaryAction.label : "Sign in to dispatch"}
              </Link>
            </div>
          </div>
        </section>

        {/* Photo Intake Up Top (Directly After Food Rescue Badge & Summary) + Live Telemetry */}
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:items-start">
          <div className="min-w-0 space-y-4">
            {attachableDonations.length > 0 && (
              <label className="block text-xs text-[#A8A095]">
                Attach photo to
                <select
                  value={selectedDraftId}
                  onChange={(e) => setSelectedDraftId(e.target.value)}
                  className="mt-1.5 block h-11 w-full bg-[#151310] px-3 text-base text-[#F3EFE6] sm:text-sm"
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
              subtitle="Scan with camera or upload a container photo first — GPS metadata is stripped automatically and screened before pickup."
            />

            {stagedPreview && !targetAttachId && (
              <div className="surface-panel flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3">
                <span className="text-sm text-[#F3EFE6]">Photo staged for your new batch listing</span>
                <button
                  type="button"
                  onClick={() => router.push(session ? "/donate" : "/login?next=/donate")}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#F3EFE6] px-4 text-xs font-semibold text-[#0D0C0A] hover:bg-[#E5DED2]"
                >
                  {session ? "Continue on form" : "Sign in and attach"}
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
                </button>
              </div>
            )}
          </div>

          {/* Quiet Tabular Metrics & Platform Safeguards */}
          <div className="surface-panel min-w-0 rounded-xl p-5 sm:p-6">
            <h2 className="text-sm font-medium text-[#A8A095]">Live network ledger</h2>
            {summary && (
              <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-5 border-b border-[rgba(243,239,230,0.09)] pb-5">
                <div className="min-w-0">
                  <dt className="text-xs text-[#A8A095]">Rescued food</dt>
                  <dd className="mt-1 text-2xl font-medium tracking-tight text-[#F3EFE6] tabular-nums">
                    {summary.rescued_weight_kg.toFixed(1)} kg
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-xs text-[#A8A095]">Estimated meals</dt>
                  <dd className="mt-1 text-2xl font-medium tracking-tight text-[#F3EFE6] tabular-nums">
                    {summary.estimated_servings.toFixed(0)}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-xs text-[#A8A095]">Active claims</dt>
                  <dd className="mt-1 text-2xl font-medium tracking-tight text-[#F3EFE6] tabular-nums">
                    {summary.active_claims}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-xs text-[#A8A095]">
                    {session ? "Inspection pass rate" : "Verified NGOs"}
                  </dt>
                  <dd className="mt-1 text-2xl font-medium tracking-tight text-[#C9A461] tabular-nums">
                    {session
                      ? summary.inspection_pass_rate !== null
                        ? `${(summary.inspection_pass_rate * 100).toFixed(0)}%`
                        : "—"
                      : publicOverview?.verified_ngos_count ?? 0}
                  </dd>
                </div>
              </dl>
            )}

            <dl className="mt-4 space-y-2.5 text-xs">
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-[#A8A095]">Matching radius</dt>
                <dd className="font-medium text-[#F3EFE6] tabular-nums">5.0 km verified NGOs</dd>
              </div>
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-[#A8A095]">Cold-chain ceiling</dt>
                <dd className="font-medium text-[#F3EFE6] tabular-nums">7.0 °C maximum</dd>
              </div>
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-[#A8A095]">Custody release</dt>
                <dd className="font-medium text-[#F3EFE6] tabular-nums">5 physical checks + 6-char OTP</dd>
              </div>
            </dl>
          </div>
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
            <span className="text-sm text-[#A8A095] tabular-nums">
              {session ? `${donations.length} listed` : `${publicListings.length} active`}
            </span>
          </div>

          {session ? (
            donations.length === 0 ? (
              <div className="surface-panel rounded-xl px-6 py-10 text-center">
                <p className="mx-auto max-w-md text-sm text-[#A8A095]">
                  No surplus batches recorded yet. Scan or upload a photo above to start one.
                </p>
                {session.user.role === "DONOR" && (
                  <Link
                    href="/donate"
                    className="mt-4 inline-flex min-h-10 items-center rounded-lg bg-[#F3EFE6] px-5 text-sm font-semibold text-[#0D0C0A] hover:bg-[#E5DED2]"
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
                      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-[#A8A095] tabular-nums">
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
                        <span className="text-xs text-[#A8A095]">Closed</span>
                      )}
                      <Link
                        href={`/donations/${d.id}`}
                        className="inline-flex min-h-10 items-center gap-1 text-sm font-medium text-[#C9A461] hover:text-[#D6B472]"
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
              <p className="mx-auto max-w-md text-sm text-[#A8A095]">
                No open batches right now. Sign in as a donor organization to create a listing.
              </p>
              <Link
                href="/login?next=/donate"
                className="mt-4 inline-flex min-h-10 items-center rounded-lg bg-[#F3EFE6] px-5 text-sm font-semibold text-[#0D0C0A] hover:bg-[#E5DED2]"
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
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-[#A8A095] tabular-nums">
                      <span>{item.donor_org_name}</span>
                      <span>{item.weight_kg} kg {item.diet_type}</span>
                      <span>{item.pickup_area_hint}</span>
                      <span>Pickup by {formatIST(item.pickup_deadline)}</span>
                    </div>
                  </div>
                  <Link
                    href="/login?next=/dispatch"
                    className="inline-flex min-h-10 shrink-0 items-center gap-1 text-sm font-medium text-[#C9A461] hover:text-[#D6B472]"
                  >
                    Sign in to claim
                    <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                  </Link>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* How RescueByte Moves Surplus Food */}
        <section className="grid gap-6 border-t border-[rgba(243,239,230,0.09)] pt-6 text-sm sm:grid-cols-3">
          <div className="min-w-0">
            <div className="text-xs text-[#C9A461]">Kitchen declaration</div>
            <div className="mt-1 font-medium text-[#F3EFE6]">Handling facts and photo check</div>
            <p className="mt-1 text-xs leading-relaxed text-[#A8A095]">
              Donors log temperature, allergens, and container seals. Cloud vision screening adds advisory concerns without ever approving food as safe.
            </p>
          </div>
          <div className="min-w-0">
            <div className="text-xs text-[#C9A461]">Verified dispatch</div>
            <div className="mt-1 font-medium text-[#F3EFE6]">One-claim radius matching</div>
            <p className="mt-1 text-xs leading-relaxed text-[#A8A095]">
              Approved NGOs within 5 km see neighborhood hints first. Exact kitchen street addresses unlock only when a single organization commits with an ETA.
            </p>
          </div>
          <div className="min-w-0">
            <div className="text-xs text-[#C9A461]">Custody release</div>
            <div className="mt-1 font-medium text-[#F3EFE6]">Physical inspection and OTP</div>
            <p className="mt-1 text-xs leading-relaxed text-[#A8A095]">
              Volunteers verify temperature, odor, packaging seal, and labels on arrival before the single-use pickup token is issued.
            </p>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
