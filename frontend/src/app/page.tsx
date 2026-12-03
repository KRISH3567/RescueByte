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
  ModelStatusDto,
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
  const [modelStatus, setModelStatus] = useState<ModelStatusDto | null>(null);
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
        const [dList, sum, ms] = await Promise.all([
          apiFetch<DonationDto[]>("/api/v1/donations"),
          apiFetch<DashboardSummaryDto>("/api/v1/dashboard/summary"),
          apiFetch<ModelStatusDto>("/api/v1/system/model-status"),
        ]);
        setDonations(dList);
        setSummary(sum);
        setModelStatus(ms);
        setPublicOverview(null);

        const editable = dList.find(
          (item) =>
            session.user.role === "DONOR" &&
            item.donor_org_id === session.organization.id &&
            !item.facts_locked_at &&
            !["CANCELLED", "EXPIRED", "REJECTED", "COMPLETED"].includes(item.status),
        );
        if (editable && !selectedDraftId) {
          setSelectedDraftId(String(editable.id));
        }
      } else {
        const pub = await apiFetch<PublicOverviewDto>("/api/v1/public/overview");
        setPublicOverview(pub);
        setSummary(pub.summary);
        setModelStatus(pub.model_status);
        setDonations([]);
      }
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load dispatch ledger.");
    }
  }, [authLoading, session, selectedDraftId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const role = session?.user.role;
  const primaryAction = !session
    ? { href: "/donate", label: "List surplus food" }
    : role === "DONOR"
      ? { href: "/donate", label: "List surplus food" }
      : role === "NGO_COORDINATOR"
        ? { href: "/dispatch", label: "Open NGO dispatch" }
        : role === "VOLUNTEER"
          ? { href: "/volunteer", label: "Open pickup task" }
          : role === "ADMIN"
            ? { href: "/review", label: "Review held listings" }
            : { href: "/admin", label: "Demo controls" };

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
      <div className="space-y-10">
        {/* Hero Split Console at y = 0 */}
        <section className="grid gap-8 border-b border-[rgba(243,239,230,0.14)] pb-10 lg:grid-cols-12 lg:items-start">
          <div className="space-y-6 lg:col-span-7">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-mono-tabular text-[11px] uppercase tracking-[0.22em] text-[#C9A461]">
                {session
                  ? `${session.organization.name} · ${session.organization.verified_status}`
                  : "Civic Surplus Food Dispatch"}
              </span>
              {modelStatus && (
                <span className="inline-flex items-center gap-1.5 border border-[rgba(243,239,230,0.16)] bg-[#11100D] px-2.5 py-0.5 font-mono-tabular text-[11px] text-[#9E978B]">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#C9A461]" strokeWidth={1.5} aria-hidden="true" />
                  {modelStatus.status} · {modelStatus.active_provider}
                </span>
              )}
            </div>

            <div>
              <h1 className="font-display text-3xl leading-[1.12] tracking-tight text-[#F3EFE6] sm:text-4xl lg:text-[42px]">
                Real-time surplus rescue with mandatory physical verification.
              </h1>
              <p className="mt-3 max-w-xl text-sm leading-relaxed text-[#9E978B] sm:text-base">
                Every commercial kitchen batch is screened by deterministic rules and Gemini vision advisory before claim, inspected physically on arrival, and sealed by single-use pickup code.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Link
                href={session ? primaryAction.href : "/login?next=/donate"}
                className="inline-flex min-h-11 items-center gap-2 border border-[#C9A461] bg-[#C9A461] px-5 text-xs font-semibold uppercase tracking-[0.16em] text-[#0D0C0A] hover:bg-[#D6B472]"
              >
                <Plus className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                {session ? primaryAction.label : "Sign in to dispatch"}
              </Link>
              {!session && (
                <Link
                  href="/donate"
                  className="inline-flex min-h-11 items-center gap-2 border border-[rgba(243,239,230,0.24)] bg-[#11100D] px-5 text-xs uppercase tracking-[0.16em] text-[#F3EFE6] hover:border-[#C9A461]"
                >
                  Open donor workbench
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                </Link>
              )}
            </div>

            {/* 4-Column Hairline Telemetry Grid */}
            {summary && (
              <div className="grid grid-cols-2 border border-[rgba(243,239,230,0.14)] bg-[#11100D] sm:grid-cols-4">
                <div className="border-b border-r border-[rgba(243,239,230,0.12)] p-4 sm:border-b-0">
                  <div className="font-mono-tabular text-[10px] uppercase tracking-[0.16em] text-[#9E978B]">
                    Rescued · Measured
                  </div>
                  <div className="mt-2 font-mono-tabular text-xl font-medium text-[#F3EFE6]">
                    {summary.rescued_weight_kg.toFixed(1)} kg
                  </div>
                </div>

                <div className="border-b border-[rgba(243,239,230,0.12)] p-4 sm:border-b-0 sm:border-r">
                  <div className="font-mono-tabular text-[10px] uppercase tracking-[0.16em] text-[#9E978B]">
                    Servings · Estimate
                  </div>
                  <div className="mt-2 font-mono-tabular text-xl font-medium text-[#F3EFE6]">
                    {summary.estimated_servings.toFixed(0)}
                  </div>
                </div>

                <div className="border-r border-[rgba(243,239,230,0.12)] p-4">
                  <div className="font-mono-tabular text-[10px] uppercase tracking-[0.16em] text-[#9E978B]">
                    Active · Live
                  </div>
                  <div className="mt-2 font-mono-tabular text-xl font-medium text-[#F3EFE6]">
                    {summary.active_claims}
                  </div>
                </div>

                <div className="p-4">
                  <div className="font-mono-tabular text-[10px] uppercase tracking-[0.16em] text-[#9E978B]">
                    {session ? "Pass rate · Measured" : "Verified NGOs"}
                  </div>
                  <div className="mt-2 font-mono-tabular text-xl font-medium text-[#C9A461]">
                    {session
                      ? summary.inspection_pass_rate !== null
                        ? `${(summary.inspection_pass_rate * 100).toFixed(0)}%`
                        : "—"
                      : publicOverview?.verified_ngos_count ?? 0}
                  </div>
                </div>
              </div>
            )}

            {modelStatus && (
              <p className="font-mono-tabular text-[11px] text-[#9E978B]">
                {modelStatus.ml_status} · Policy {modelStatus.policy_version} · IST display
              </p>
            )}
          </div>

          {/* Right Column: Live Scan Photo / Upload Photo Workbench */}
          <div className="space-y-3 lg:col-span-5">
            {attachableDonations.length > 0 && (
              <div className="border border-[rgba(243,239,230,0.14)] bg-[#11100D] px-4 py-3">
                <label className="block text-xs">
                  <span className="font-mono-tabular uppercase tracking-[0.16em] text-[#9E978B]">
                    Attach directly to unlocked listing
                  </span>
                  <select
                    value={selectedDraftId}
                    onChange={(e) => setSelectedDraftId(e.target.value)}
                    className="mt-1.5 block h-10 w-full bg-[#0D0C0A] px-3 text-xs text-[#F3EFE6]"
                  >
                    <option value="">Stage for new listing form (/donate)</option>
                    {attachableDonations.map((d) => (
                      <option key={d.id} value={String(d.id)}>
                        #{d.id} — {d.food_name} ({d.status})
                      </option>
                    ))}
                  </select>
                </label>
              </div>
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
              title="Scan or upload food photo"
              subtitle="Capture via camera or upload from disk. EXIF metadata is stripped cleanly before Gemini screening."
            />

            {stagedPreview && !targetAttachId && (
              <div className="flex flex-wrap items-center justify-between gap-3 border border-[rgba(201,164,97,0.38)] bg-[#181612] px-4 py-3">
                <span className="text-xs text-[#F3EFE6]">
                  Photo staged for backend attachment.
                </span>
                <button
                  type="button"
                  onClick={() => router.push(session ? "/donate" : "/login?next=/donate")}
                  className="inline-flex min-h-10 items-center gap-1.5 border border-[#C9A461] bg-[#C9A461] px-4 text-xs font-semibold uppercase tracking-[0.14em] text-[#0D0C0A] hover:bg-[#D6B472]"
                >
                  {session ? "Attach on Donate Form" : "Sign in & Attach"}
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
                </button>
              </div>
            )}
          </div>
        </section>

        {error && (
          <p role="alert" className="border border-[rgba(248,113,113,0.4)] bg-[#181612] px-4 py-3 text-sm text-[#F87171]">
            {error}
          </p>
        )}

        {/* Active & Recent Listings Ledger */}
        <section className="border border-[rgba(243,239,230,0.14)] bg-[#11100D]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[rgba(243,239,230,0.14)] px-5 py-4">
            <div>
              <span className="font-mono-tabular text-[10px] uppercase tracking-[0.2em] text-[#C9A461]">
                Live Queue
              </span>
              <h2 className="mt-0.5 font-display text-xl text-[#F3EFE6]">
                {session ? "Active & recent listings" : "Available verified surplus"}
              </h2>
            </div>
            <span className="font-mono-tabular text-xs text-[#9E978B]">
              {session ? `${donations.length} visible` : `${publicListings.length} active`}
            </span>
          </div>

          {session ? (
            donations.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <p className="text-sm text-[#9E978B]">
                  No listings recorded yet. Start by scanning or uploading a food photo above, or open the donor workbench.
                </p>
                {session.user.role === "DONOR" && (
                  <Link
                    href="/donate"
                    className="mt-4 inline-flex min-h-10 items-center gap-2 border border-[#C9A461] px-4 text-xs font-semibold uppercase tracking-[0.14em] text-[#C9A461] hover:bg-[#C9A461] hover:text-[#0D0C0A]"
                  >
                    Create first listing
                  </Link>
                )}
              </div>
            ) : (
              <div className="divide-y divide-[rgba(243,239,230,0.12)]">
                {donations.map((d) => (
                  <div
                    key={d.id}
                    className="flex flex-col justify-between gap-3 px-5 py-4 hover:bg-[#181612]/60 sm:flex-row sm:items-center"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="font-mono-tabular text-xs text-[#9E978B]">#{d.id}</span>
                        <span className="font-medium text-[#F3EFE6]">{d.food_name}</span>
                        <StatusBadge status={d.status} />
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-[#9E978B] tabular-nums">
                        <span>{d.weight_kg} kg · {d.diet_type}</span>
                        <span>Area: {d.pickup_area_hint}</span>
                        <span>Pickup by: {formatIST(d.pickup_deadline)}</span>
                        <span>{d.has_photo ? "Photo attached" : "No photo"}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-4">
                      {!["COMPLETED", "REJECTED", "REJECTED_AT_PICKUP", "DELIVERY_FAILED", "CANCELLED", "EXPIRED"].includes(d.status) ? (
                        <CountdownChip
                          targetIso={d.claim_deadline || d.pickup_deadline}
                          serverOffsetMs={serverOffsetMs}
                          label={d.claim_deadline ? "Claim" : "Pickup"}
                        />
                      ) : (
                        <span className="font-mono-tabular text-xs text-[#9E978B]">Closed</span>
                      )}
                      <Link
                        href={`/donations/${d.id}`}
                        className="inline-flex min-h-10 items-center gap-1 border border-[rgba(243,239,230,0.2)] bg-[#0D0C0A] px-3 text-xs font-medium text-[#F3EFE6] hover:border-[#C9A461] hover:text-[#C9A461]"
                      >
                        Open
                        <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : publicListings.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm text-[#9E978B]">
                Zero active public listings right now. Sign in as a donor to create a real batch or attach a scanned photo.
              </p>
              <Link
                href="/login?next=/donate"
                className="mt-4 inline-flex min-h-10 items-center gap-2 border border-[#C9A461] px-4 text-xs font-semibold uppercase tracking-[0.14em] text-[#C9A461] hover:bg-[#C9A461] hover:text-[#0D0C0A]"
              >
                Sign in as donor
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-[rgba(243,239,230,0.12)]">
              {publicListings.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col justify-between gap-3 px-5 py-4 sm:flex-row sm:items-center"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-mono-tabular text-xs text-[#9E978B]">#{item.id}</span>
                      <span className="font-medium text-[#F3EFE6]">{item.food_name}</span>
                      <StatusBadge status={item.status} />
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-[#9E978B] tabular-nums">
                      <span>{item.donor_org_name}</span>
                      <span>{item.weight_kg} kg · {item.diet_type}</span>
                      <span>Area: {item.pickup_area_hint}</span>
                      <span>Pickup by: {formatIST(item.pickup_deadline)}</span>
                    </div>
                  </div>
                  <Link
                    href={`/login?next=/dispatch`}
                    className="inline-flex min-h-10 items-center gap-1 border border-[rgba(243,239,230,0.2)] bg-[#0D0C0A] px-3 text-xs font-medium text-[#F3EFE6] hover:border-[#C9A461]"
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
