"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Plus } from "lucide-react";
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
        {/* Direct Operational Header */}
        <section className="flex flex-wrap items-end justify-between gap-6 border-b border-[rgba(243,239,230,0.09)] pb-6">
          <div className="space-y-1.5">
            <h1 className="font-display text-3xl leading-tight tracking-tight text-[#F3EFE6] sm:text-4xl">
              Food rescue dispatch
            </h1>
            <p className="max-w-xl text-sm leading-relaxed text-[#A8A095]">
              Verified surplus matching, automated photo screening, and mandatory physical arrival checks.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            {!session && (
              <Link
                href="/donate"
                className="inline-flex h-10 items-center gap-1.5 text-sm font-medium text-[#C8C0B4] transition-colors hover:text-[#F3EFE6]"
              >
                Open donor form
                <ArrowRight className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              </Link>
            )}
            <Link
              href={session ? primaryAction.href : "/login?next=/donate"}
              className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#C9A461] pl-3.5 pr-4 text-sm font-semibold text-[#0D0C0A] hover:bg-[#D6B472]"
            >
              <Plus className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              {session ? primaryAction.label : "Sign in to dispatch"}
            </Link>
          </div>
        </section>

        {/* Quiet Tabular Metrics Strip */}
        {summary && (
          <dl className="grid grid-cols-2 gap-6 border-b border-[rgba(243,239,230,0.09)] pb-6 sm:grid-cols-4">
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

        {error && (
          <p role="alert" className="rounded-lg border border-[#F87171]/25 bg-[#F87171]/12 px-4 py-3 text-sm text-[#FCA5A5]">
            {error}
          </p>
        )}

        {/* Primary Two-Column Operational Workbench */}
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:items-start">
          {/* Live Ledger (Main Column) */}
          <div className="min-w-0 space-y-8">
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
                      No surplus batches recorded yet. Stage a photo on the right or submit a new donor batch.
                    </p>
                    {session.user.role === "DONOR" && (
                      <Link
                        href="/donate"
                        className="mt-4 inline-flex min-h-10 items-center rounded-lg bg-[#C9A461] px-5 text-sm font-semibold text-[#0D0C0A] hover:bg-[#D6B472]"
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
                    className="mt-4 inline-flex min-h-10 items-center rounded-lg bg-[#C9A461] px-5 text-sm font-semibold text-[#0D0C0A] hover:bg-[#D6B472]"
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

            {/* Compact Protocol Reference */}
            <section className="grid gap-6 border-t border-[rgba(243,239,230,0.09)] pt-6 text-sm sm:grid-cols-3">
              <div className="min-w-0">
                <div className="text-xs text-[#A8A095]">Cold-chain ceiling</div>
                <div className="mt-1 font-medium text-[#F3EFE6] tabular-nums">7.0 °C maximum</div>
                <p className="mt-1 text-xs leading-relaxed text-[#A8A095]">
                  Hot-held or undated batches route automatically to coordinator review.
                </p>
              </div>
              <div className="min-w-0">
                <div className="text-xs text-[#A8A095]">Visual & EXIF screening</div>
                <div className="mt-1 font-medium text-[#F3EFE6]">GPS stripped server-side</div>
                <p className="mt-1 text-xs leading-relaxed text-[#A8A095]">
                  Cloud vision screening flags visible spoilage or packaging mismatches before pickup.
                </p>
              </div>
              <div className="min-w-0">
                <div className="text-xs text-[#A8A095]">Custody lock</div>
                <div className="mt-1 font-medium text-[#F3EFE6] tabular-nums">5 checks + 6-char OTP</div>
                <p className="mt-1 text-xs leading-relaxed text-[#A8A095]">
                  Single-use handover codes stay locked until on-site arrival inspection passes.
                </p>
              </div>
            </section>
          </div>

          {/* Photo Intake Rail */}
          <aside className="min-w-0 space-y-4">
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
              subtitle="Capture via camera or pick an image file before filling in batch details."
            />

            {stagedPreview && !targetAttachId && (
              <div className="surface-panel flex flex-wrap items-center justify-between gap-3 rounded-xl border-[#C9A461]/30 px-4 py-3">
                <span className="text-sm text-[#F3EFE6]">Photo staged for listing</span>
                <button
                  type="button"
                  onClick={() => router.push(session ? "/donate" : "/login?next=/donate")}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#C9A461] px-4 text-xs font-semibold text-[#0D0C0A] hover:bg-[#D6B472]"
                >
                  {session ? "Continue on form" : "Sign in and attach"}
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
                </button>
              </div>
            )}
          </aside>
        </div>
      </div>
    </AppShell>
  );
}
