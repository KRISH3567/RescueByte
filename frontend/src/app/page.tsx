"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  ClipboardCheck,
  KeyRound,
  Leaf,
  Plus,
  ScanEye,
  ShieldCheck,
  Thermometer,
  Truck,
  Utensils,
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
    title: "Capture or upload food photo",
    detail:
      "Donors click Scan photo or upload a batch image along with declared storage temperature, weight, and consumption deadline.",
    icon: Thermometer,
    badgeClass: "bg-[#ECFDF5] text-[#14532D] border-[#BBF7D0]",
  },
  {
    title: "AI visual freshness screening",
    detail:
      "Location EXIF metadata is removed on upload, and Gemini Vision screens for spoilage, damaged seals, or factual mismatch before listing.",
    icon: ScanEye,
    badgeClass: "bg-[#FFF7ED] text-[#C2410C] border-[#FED7AA]",
  },
  {
    title: "Nearby registered volunteer pickup check",
    detail:
      "Once a verified NGO within 5 km claims the batch, the order routes to a nearby registered volunteer who completes 5 physical checks on site.",
    icon: ClipboardCheck,
    badgeClass: "bg-[#F0FDFA] text-[#0F766E] border-[#99F6E4]",
  },
  {
    title: "Single-use handover code and inspection",
    detail:
      "Passing inspections unlock the one-time pickup token for custody handover; all active and recent batches can be inspected below.",
    icon: KeyRound,
    badgeClass: "bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]",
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
      <div className="space-y-8">
        {/* Bright Daylight Editorial Hero with Crisp Merged Food Showcase */}
        <section className="surface-panel overflow-hidden rounded-2xl">
          <div className="grid gap-6 p-6 sm:p-9 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:items-center">
            <div className="min-w-0 space-y-5">
              <div className="flex flex-wrap items-center gap-3">
                <img
                  src="/images/rescuebyte-logo.png"
                  alt="RescueByte emblem"
                  width={48}
                  height={48}
                  className="h-12 w-12 shrink-0 object-contain"
                />
                <span className="inline-flex items-center gap-2 rounded-full border border-[#BBF7D0] bg-[#ECFDF5] px-3.5 py-1 text-xs font-semibold text-[#14532D]">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#16A34A]" strokeWidth={1.75} aria-hidden="true" />
                  Food rescue and verification network
                </span>
              </div>

              <div className="space-y-2.5">
                <h1 className="font-display text-3xl leading-[1.12] tracking-tight text-[#0F172A] sm:text-4xl">
                  Food rescue dispatch
                </h1>
                <p className="text-sm leading-relaxed text-[#475569] sm:text-base">
                  Edible surplus food goes to waste daily while nearby community kitchens need fresh meals. RescueByte routes surplus from hotels, bakeries, and caterers to verified NGOs and nearby volunteers within 5 km — tested by AI screening and mandatory pickup inspection before delivery.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href={session ? primaryAction.href : "/login?next=/donate"}
                  className="btn-primary inline-flex h-11 items-center gap-2 rounded-lg pl-4 pr-5 text-sm font-semibold"
                >
                  <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  {session ? primaryAction.label : "Sign in to dispatch"}
                </Link>
                <Link
                  href="/#testing"
                  className="inline-flex h-11 items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-[#FFFFFF] px-4 text-sm font-medium text-[#0F172A] hover:border-[#14532D] hover:bg-[#F8FAFC]"
                >
                  How batches are tested
                  <ArrowRight className="h-4 w-4 text-[#14532D]" strokeWidth={1.5} aria-hidden="true" />
                </Link>
              </div>
            </div>

            {/* Bright Merged Culinary Collage Card */}
            <div className="relative h-60 w-full overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] sm:h-72">
              <img
                src="/images/backdrop-harvest.webp"
                alt="Fresh sourdough loaves, greens, and orchard apples ready for surplus rescue"
                className="absolute inset-y-0 left-0 h-full w-[62%] object-cover"
              />
              <img
                src="/images/backdrop-kitchen.webp"
                alt="Commercial kitchen stainless trays prepared for dispatch"
                className="absolute inset-y-0 right-0 h-full w-[64%] object-cover"
                style={{
                  maskImage: "linear-gradient(90deg, rgba(0,0,0,0) 0%, rgba(0,0,0,0.92) 28%, rgba(0,0,0,1) 100%)",
                  WebkitMaskImage: "linear-gradient(90deg, rgba(0,0,0,0) 0%, rgba(0,0,0,0.92) 28%, rgba(0,0,0,1) 100%)",
                }}
              />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0F172A]/85 via-[#0F172A]/40 to-transparent p-4">
                <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#FFFFFF]">
                  <span className="rounded-md bg-[#14532D] px-2.5 py-1">5.0 km local match</span>
                  <span className="rounded-md bg-[#B43B0B] px-2.5 py-1">Mandatory 5-check arrival verification</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* STEP 1: Photo Intake Directly Above Rescued Food & Estimate Meals */}
        <section aria-label="Photo intake workbench" className="space-y-4">
          {attachableDonations.length > 0 && (
            <label className="block max-w-md text-xs font-medium text-[#475569]">
              Attach photo to existing unlocked batch
              <select
                value={selectedDraftId}
                onChange={(e) => setSelectedDraftId(e.target.value)}
                className="mt-1.5 block h-11 w-full bg-[#FFFFFF] px-3 text-base text-[#0F172A] sm:text-sm"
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
            subtitle="Step 1 — Click Scan photo or upload a batch container image first. Location EXIF is stripped automatically before AI freshness screening."
          />

          {stagedPreview && !targetAttachId && (
            <div className="surface-panel flex flex-wrap items-center justify-between gap-3 rounded-xl border-[#BBF7D0] bg-[#ECFDF5] px-4 py-3">
              <span className="text-sm font-medium text-[#14532D]">Photo staged for your new surplus batch listing</span>
              <button
                type="button"
                onClick={() => router.push(session ? "/donate" : "/login?next=/donate")}
                className="btn-primary inline-flex min-h-9 items-center gap-1.5 rounded-lg px-4 text-xs font-semibold"
              >
                {session ? "Continue on form" : "Sign in and attach"}
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
              </button>
            </div>
          )}
        </section>

        {/* STEP 2 (Immediately After Photo Intake): Rescued Food & Estimate Meals Strip */}
        {summary && (
          <section aria-label="Rescued food metrics">
            <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="surface-panel flex items-center gap-4 rounded-xl p-5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[#BBF7D0] bg-[#ECFDF5] text-[#14532D]">
                  <Leaf className="h-5 w-5" strokeWidth={1.6} aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <dt className="text-xs font-medium text-[#475569]">Rescued food</dt>
                  <dd className="mt-0.5 text-2xl font-semibold tracking-tight text-[#0F172A] tabular-nums">
                    {summary.rescued_weight_kg.toFixed(1)} kg
                  </dd>
                </div>
              </div>

              <div className="surface-panel flex items-center gap-4 rounded-xl p-5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[#FED7AA] bg-[#FFF7ED] text-[#EA580C]">
                  <Utensils className="h-5 w-5" strokeWidth={1.6} aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <dt className="text-xs font-medium text-[#475569]">Estimated meals</dt>
                  <dd className="mt-0.5 text-2xl font-semibold tracking-tight text-[#0F172A] tabular-nums">
                    {summary.estimated_servings.toFixed(0)}
                  </dd>
                </div>
              </div>

              <div className="surface-panel flex items-center gap-4 rounded-xl p-5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[#99F6E4] bg-[#F0FDFA] text-[#0F766E]">
                  <Truck className="h-5 w-5" strokeWidth={1.6} aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <dt className="text-xs font-medium text-[#475569]">Active claims</dt>
                  <dd className="mt-0.5 text-2xl font-semibold tracking-tight text-[#0F172A] tabular-nums">
                    {summary.active_claims}
                  </dd>
                </div>
              </div>

              <div className="surface-panel flex items-center gap-4 rounded-xl p-5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[#FDE68A] bg-[#FFFBEB] text-[#D97706]">
                  <ShieldCheck className="h-5 w-5" strokeWidth={1.6} aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <dt className="text-xs font-medium text-[#475569]">
                    {session ? "Inspection pass rate" : "Verified NGOs"}
                  </dt>
                  <dd className="mt-0.5 text-2xl font-semibold tracking-tight text-[#14532D] tabular-nums">
                    {session
                      ? summary.inspection_pass_rate !== null
                        ? `${(summary.inspection_pass_rate * 100).toFixed(0)}%`
                        : "—"
                      : publicOverview?.verified_ngos_count ?? 0}
                  </dd>
                </div>
              </div>
            </dl>
          </section>
        )}

        {/* Testing Section (#testing): How Every Batch Is Tested */}
        <section id="testing" className="surface-panel scroll-mt-20 rounded-2xl p-6 sm:p-7">
          <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-[#E2E8F0] pb-4">
            <div>
              <h2 className="font-display text-2xl text-[#0F172A]">How every batch is tested</h2>
              <p className="mt-1 text-sm text-[#475569]">
                Every food batch passes automated screening and nearby registered volunteer verification before custody changes.
              </p>
            </div>
            <Link
              href={session ? "/donate" : "/login?next=/donate"}
              className="btn-accent inline-flex h-10 items-center gap-1.5 rounded-lg px-4 text-xs font-semibold"
            >
              Test a live batch
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            </Link>
          </div>

          <div className="mt-6 grid gap-x-8 gap-y-6 sm:grid-cols-2">
            {TEST_GATES.map((gate) => {
              const Icon = gate.icon;
              return (
                <div key={gate.title} className="flex items-start gap-3.5">
                  <div
                    className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${gate.badgeClass}`}
                  >
                    <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-[#0F172A]">{gate.title}</h3>
                    <p className="mt-1 text-xs leading-relaxed text-[#475569]">{gate.detail}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {error && (
          <p role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]">
            {error}
          </p>
        )}

        {/* Active & Recent Batches Ledger */}
        <section>
          <div className="mb-3 flex items-baseline justify-between gap-4">
            <h2 className="font-display text-2xl text-[#0F172A]">
              {session ? "Active and recent batches" : "Available verified surplus"}
            </h2>
            <span className="text-sm font-medium text-[#475569] tabular-nums">
              {session ? `${donations.length} listed` : `${publicListings.length} active`}
            </span>
          </div>

          {session ? (
            donations.length === 0 ? (
              <div className="surface-panel rounded-xl px-6 py-10 text-center">
                <p className="mx-auto max-w-md text-sm text-[#475569]">
                  No surplus batches recorded yet. Scan or upload a photo above to start one.
                </p>
                {session.user.role === "DONOR" && (
                  <Link
                    href="/donate"
                    className="btn-primary mt-4 inline-flex min-h-10 items-center rounded-lg px-5 text-sm font-semibold"
                  >
                    Create first batch
                  </Link>
                )}
              </div>
            ) : (
              <div className="surface-panel divide-y divide-[#E2E8F0] rounded-xl">
                {donations.map((d) => (
                  <div
                    key={d.id}
                    className="flex flex-col justify-between gap-3 px-5 py-4 transition-colors hover:bg-[#F8FAFC] sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="truncate text-base font-semibold text-[#0F172A]">{d.food_name}</span>
                        <StatusBadge status={d.status} />
                      </div>
                      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-[#475569] tabular-nums">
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
                        <span className="text-xs text-[#475569]">Closed</span>
                      )}
                      <Link
                        href={`/donations/${d.id}`}
                        className="inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-[#14532D] hover:text-[#166534]"
                      >
                        Inspect
                        <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : publicListings.length === 0 ? (
            <div className="surface-panel rounded-xl px-6 py-10 text-center">
              <p className="mx-auto max-w-md text-sm text-[#475569]">
                No open batches right now. Sign in as a donor organization to create a listing.
              </p>
              <Link
                href="/login?next=/donate"
                className="btn-primary mt-4 inline-flex min-h-10 items-center rounded-lg px-5 text-sm font-semibold"
              >
                Sign in as donor
              </Link>
            </div>
          ) : (
            <div className="surface-panel divide-y divide-[#E2E8F0] rounded-xl">
              {publicListings.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col justify-between gap-3 px-5 py-4 transition-colors hover:bg-[#F8FAFC] sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="truncate text-base font-semibold text-[#0F172A]">{item.food_name}</span>
                      <StatusBadge status={item.status} />
                    </div>
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-[#475569] tabular-nums">
                      <span>{item.donor_org_name}</span>
                      <span>{item.weight_kg} kg {item.diet_type}</span>
                      <span>{item.pickup_area_hint}</span>
                      <span>Pickup by {formatIST(item.pickup_deadline)}</span>
                    </div>
                  </div>
                  <Link
                    href="/login?next=/dispatch"
                    className="inline-flex min-h-10 shrink-0 items-center gap-1 text-sm font-semibold text-[#14532D] hover:text-[#166534]"
                  >
                    Sign in to claim
                    <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  </Link>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* About Section (#about) */}
        <section
          id="about"
          className="scroll-mt-20 border-t border-[#E2E8F0] pt-8"
        >
          <div className="grid gap-6 md:grid-cols-2 md:items-center">
            <div className="space-y-2.5">
              <h2 className="font-display text-2xl text-[#0F172A]">About RescueByte</h2>
              <p className="text-sm leading-relaxed text-[#475569]">
                Every day, fresh surplus meals from hospitality venues and bakeries are discarded simply because coordination happens too late. RescueByte bridges kitchens, verified NGO coordinators, and nearby registered volunteers so good food moves safely within tight local pickup windows.
              </p>
            </div>
            <div className="grid gap-4 text-xs sm:grid-cols-2">
              <div className="surface-panel rounded-xl p-4">
                <div className="font-semibold text-[#14532D]">Advisory AI boundary</div>
                <p className="mt-1 leading-relaxed text-[#475569]">
                  Cloud vision screens uploaded container photos for visible concerns only and never overrides cold-chain rules or physical checks.
                </p>
              </div>
              <div className="surface-panel rounded-xl p-4">
                <div className="font-semibold text-[#0F766E]">Traceable custody</div>
                <p className="mt-1 leading-relaxed text-[#475569]">
                  Street addresses stay protected until claim, every inspection check is logged in the audit ledger, and pickup requires a one-time code.
                </p>
              </div>
            </div>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
