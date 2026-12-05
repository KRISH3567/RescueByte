"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowRight, Printer } from "lucide-react";
import { API_BASE, apiFetch, ApiError } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { formatDistanceKm, formatIST } from "@/lib/format";
import type { DonationDto, PublicListingDto, PublicOverviewDto } from "@/lib/types";
import { AdvisoryPanel } from "@/components/advisory-panel";
import { AppShell } from "@/components/app-shell";
import { PageBannerOverlay } from "@/components/PageBannerOverlay";
import { DonorHandoverPanel, ReceiverHandoverVerifyPanel } from "@/components/handover-panel";
import { DemoPaymentModal } from "@/components/demo-payment-modal";
import { RescuePassRedeemPanel } from "@/components/rescue-pass-panel";
import { InspectionForm } from "@/components/inspection-form";
import { PhotoScanUpload } from "@/components/PhotoScanUpload";
import { CountdownChip, StatusBadge } from "@/components/status-badge";

export default function DonationDetailPage() {
  const params = useParams<{ id: string }>();
  const donationId = Number(params.id);
  const { session, serverOffsetMs } = useAuth();
  const [donation, setDonation] = useState<DonationDto | null>(null);
  const [publicPreview, setPublicPreview] = useState<PublicListingDto | null>(null);
  const [loadedPublic, setLoadedPublic] = useState(false);
  const [labelData, setLabelData] = useState<Record<string, unknown> | null>(null);
  const [showLabel, setShowLabel] = useState(false);
  const [error, setError] = useState("");
  const [actionMsg, setActionMsg] = useState("");
  const [receivedWeight, setReceivedWeight] = useState("");
  const [conditionNotes, setConditionNotes] = useState("");
  const [failureReason, setFailureReason] = useState("");
  const [distQty, setDistQty] = useState("");
  const [distArea, setDistArea] = useState("");
  const [cancelReason, setCancelReason] = useState("");
  const [pgOpen, setPgOpen] = useState(false);
  const [flagBusy, setFlagBusy] = useState(false);

  const [newPhoto, setNewPhoto] = useState<File | null>(null);
  const [newPhotoPreview, setNewPhotoPreview] = useState<string | null>(null);
  const [photoRev, setPhotoRev] = useState(0);

  const load = useCallback(async () => {
    if (Number.isNaN(donationId)) return;
    try {
      if (!session) {
        const overview = await apiFetch<PublicOverviewDto>("/api/v1/public/overview");
        const found = overview.available_listings.find((item) => item.id === donationId) ?? null;
        setPublicPreview(found);
        setLoadedPublic(true);
        setError("");
        return;
      }
      const d = await apiFetch<DonationDto>(`/api/v1/donations/${donationId}`);
      setDonation(d);
      setPublicPreview(null);
      setReceivedWeight(String(d.latest_inspection?.measured_weight_kg || d.weight_kg));
      setDistQty(String(d.delivery?.received_weight_kg || d.weight_kg));
      setError("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load listing.");
    }
  }, [session, donationId]);

  useEffect(() => {
    load();
  }, [load]);

  const role = session?.user.role;
  const isOwnerDonor =
    Boolean(session && donation && donation.created_by_user_id === session.user.id) ||
    (session?.user.login_role === "donor" && donation?.donor_org_id === session?.organization.id);
  const isClaimingNgo =
    role === "NGO_COORDINATOR" && donation?.active_claim?.ngo_org_id === session?.organization.id;
  const isClaimingReceiver = Boolean(
    session &&
      donation?.active_claim &&
      (donation.active_claim.receiver_user_id === session.user.id ||
        donation.active_claim.claimed_by_user_id === session.user.id ||
        isClaimingNgo),
  );

  const submitDraft = async () => {
    try {
      await apiFetch(`/api/v1/donations/${donationId}/submit`, { method: "POST" });
      await load();
    } catch (err) {
      setActionMsg(err instanceof ApiError ? err.message : "Submit failed.");
    }
  };

  const cancelListing = async () => {
    if (cancelReason.trim().length < 3) {
      setActionMsg("Provide a cancellation reason of at least 3 characters.");
      return;
    }
    try {
      await apiFetch(`/api/v1/donations/${donationId}/cancel`, {
        method: "POST",
        body: JSON.stringify({ reason: cancelReason }),
      });
      await load();
    } catch (err) {
      setActionMsg(err instanceof ApiError ? err.message : "Cancel failed.");
    }
  };

  const confirmDelivery = async (outcome: "COMPLETED" | "DELIVERY_FAILED") => {
    setActionMsg("");
    try {
      await apiFetch(`/api/v1/donations/${donationId}/delivery`, {
        method: "POST",
        body: JSON.stringify({
          outcome,
          received_weight_kg: outcome === "COMPLETED" ? Number(receivedWeight) : null,
          condition_notes: conditionNotes || null,
          failure_reason: outcome === "DELIVERY_FAILED" ? failureReason : null,
        }),
      });
      await load();
    } catch (err) {
      setActionMsg(err instanceof ApiError ? err.message : "Delivery confirmation failed.");
    }
  };

  const saveDistribution = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch(`/api/v1/donations/${donationId}/distribution`, {
        method: "POST",
        body: JSON.stringify({
          distributed_qty_kg: Number(distQty),
          distribution_area: distArea,
          distributed_at: new Date().toISOString(),
        }),
      });
      setActionMsg("Distribution record saved.");
      await load();
    } catch (err) {
      setActionMsg(err instanceof ApiError ? err.message : "Failed to save distribution.");
    }
  };

  const openPrintableLabel = async () => {
    try {
      const data = await apiFetch<Record<string, unknown>>(`/api/v1/donations/${donationId}/label`);
      setLabelData(data);
      setShowLabel(true);
    } catch (err) {
      setActionMsg(err instanceof ApiError ? err.message : "Label unavailable.");
    }
  };

  return (
    <AppShell onLiveRefresh={load} allowPublic>
      {error ? (
        <div role="alert" className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-5 text-sm text-[#991B1B]">
          {error}
        </div>
      ) : !donation && !session ? (
        !loadedPublic ? (
          <div className="border border-[#DCE0DD] bg-[#FFFFFF] rounded-xl p-6 text-sm text-[#4A554E]">
            Loading batch details...
          </div>
        ) : publicPreview ? (
          <div className="space-y-8">
            <div className="overflow-hidden rounded-xl border border-[#DCE0DD] bg-white">
              <PageBannerOverlay
                imageSrc="/images/food-inspection.webp"
                eyebrow={`BATCH #${publicPreview.id}`}
                title={publicPreview.food_name}
                subtitle={`${publicPreview.donor_org_name} · ${publicPreview.weight_kg} kg ${publicPreview.diet_type} (${publicPreview.storage_form.toLowerCase()})`}
                rightSlot={<StatusBadge status={publicPreview.status} />}
              />
              <div className="grid gap-6 p-6 md:grid-cols-2">
                <dl className="grid gap-4 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-xs text-[#4A554E]">Pickup area hint</dt>
                    <dd className="mt-1 font-medium text-[#141917]">{publicPreview.pickup_area_hint}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#4A554E]">Category</dt>
                    <dd className="mt-1 font-medium text-[#141917]">{publicPreview.category}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#4A554E]">Use-by (IST)</dt>
                    <dd className="mt-1 font-medium text-[#141917] tabular-nums">{formatIST(publicPreview.use_by_at)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#4A554E]">Pickup deadline (IST)</dt>
                    <dd className="mt-1 font-medium text-[#141917] tabular-nums">{formatIST(publicPreview.pickup_deadline)}</dd>
                  </div>
                </dl>
                {publicPreview.has_photo ? (
                  <div className="flex items-center rounded-lg border border-[#DCE0DD] bg-[#F7F9F8] p-4 text-xs text-[#4A554E]">
                    EXIF-scrubbed tray photo is stored safely on server. Sign in as a verified NGO or receiver to inspect full photo &amp; claim.
                  </div>
                ) : (
                  <div className="flex items-center rounded-lg border border-[#DCE0DD] bg-[#F7F9F8] p-4 text-xs text-[#4A554E]">
                    Exact pickup address, thermometer telemetry, and OTP handover unlock after NGO claim & operator sign-in.
                  </div>
                )}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#DCE0DD] bg-[#F7F9F8] px-6 py-4">
                <span className="text-xs text-[#4A554E]">
                  Sign in only when claiming this batch, submitting a field inspection, or verifying handover OTP.
                </span>
                <div className="flex flex-wrap items-center gap-3">
                  <Link
                    href="/dispatch"
                    className="inline-flex items-center gap-1 rounded-lg border border-[#DCE0DD] bg-white px-3.5 py-2 text-xs font-medium text-[#141715] hover:border-[#134E32]"
                  >
                    Open NGO dispatch
                  </Link>
                  <Link
                    href={`/login?next=/donations/${donationId}`}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#134E32] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0D3824]"
                  >
                    Sign in to claim or inspect
                    <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-[#DCE0DD] bg-white">
            <PageBannerOverlay
              imageSrc="/images/food-inspection.webp"
              eyebrow="CUSTODY LEDGER"
              title={`Batch #${donationId} inspection record`}
              subtitle="Completed, cancelled, or claim-locked batches hide donor pickup details on the public ledger until operator authentication."
            />
            <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-5">
              <p className="text-sm text-[#4A554E]">
                Return to active dispatch listings or sign in to view full custody logs for Batch #{donationId}.
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <Link
                  href="/"
                  className="rounded-lg border border-[#DCE0DD] bg-white px-3.5 py-2 text-xs font-medium text-[#141715] hover:border-[#134E32]"
                >
                  Back to overview
                </Link>
                <Link
                  href={`/login?next=/donations/${donationId}`}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#134E32] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0D3824]"
                >
                  Sign in to inspect batch
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                </Link>
              </div>
            </div>
          </div>
        )
      ) : !donation ? (
        <div className="border border-[#DCE0DD] bg-[#FFFFFF] rounded-xl p-6 text-sm text-[#4A554E]">
          Loading batch details...
        </div>
      ) : (
        <div className="space-y-8">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#DCE0DD] pb-5">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-3">
                <h1 className="text-3xl font-semibold tracking-[-0.02em] text-[#141917]">{donation.food_name}</h1>
                <StatusBadge status={donation.status} />
              </div>
              <p className="text-sm text-[#4A554E] tabular-nums">
                {donation.donor_org_name}, {donation.remaining_kg.toFixed(1)}/{donation.weight_kg} kg {donation.diet_type} ·{" "}
                {donation.asking_price > 0
                  ? `₹${donation.asking_price.toFixed(2)}/kg (MRP ₹${donation.retail_price.toFixed(0)})`
                  : "₹0 Free Donation"}{" "}
                · {donation.routing_mode === "walkin_micro" ? "Walk-In Micro Slots" : "Bulk NGO (<5 km)"}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <CountdownChip
                targetIso={donation.claim_deadline || donation.pickup_deadline}
                serverOffsetMs={serverOffsetMs}
                label={donation.claim_deadline ? "Claim window" : "Pickup deadline"}
              />
              {(isOwnerDonor || isClaimingNgo || role === "ADMIN") && (
                <button
                  type="button"
                  onClick={openPrintableLabel}
                  className="no-print inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[#D8D4CC] bg-[#FFFFFF] px-3.5 text-sm font-medium text-[#141917] hover:border-[rgba(247,243,234,0.34)]"
                >
                  <Printer className="h-4 w-4 text-[#134E32]" strokeWidth={1.5} aria-hidden="true" />
                  Print label
                </button>
              )}
            </div>
          </div>

          {actionMsg && (
            <div className="rounded-lg border border-[#BBF7D0] bg-[#ECFDF5] px-4 py-3 text-sm font-medium text-[#166534]">
              {actionMsg}
            </div>
          )}

          <div className="grid gap-6 lg:grid-cols-3">
            <section className="space-y-5 rounded-xl border border-[#DCE0DD] bg-[#FFFFFF] p-6 lg:col-span-2">
              <div className="flex items-center justify-between border-b border-[#DCE0DD] pb-3">
                <h2 className="text-lg font-medium text-[#141917]">Handling details</h2>
                <span className="text-xs text-[#4A554E]">
                  {donation.facts_locked_at ? "Locked on claim" : "Donor supplied"}
                </span>
              </div>

              <dl className="grid gap-4 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-[#4A554E]">Storage & temperature</dt>
                  <dd className="mt-1 font-medium text-[#141917] tabular-nums">
                    {donation.storage_method}, {donation.temperature_unknown ? "unknown" : `${donation.temperature_c}°C`}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[#4A554E]">Packaging & allergens</dt>
                  <dd className="mt-1 font-medium text-[#141917]">
                    {donation.packaging_condition} (allergens: {donation.allergens})
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[#4A554E]">Area & distance</dt>
                  <dd className="mt-1 font-medium text-[#141917] tabular-nums">
                    {donation.pickup_area_hint}
                    {donation.distance_km !== null ? `, ${formatDistanceKm(donation.distance_km)}` : ""}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[#4A554E]">Exact pickup address</dt>
                  <dd className="mt-1 font-medium text-[#134E32]">
                    {donation.pickup_address || "Hidden until claimed by your NGO"}
                  </dd>
                </div>
                {donation.storage_form === "PACKAGED" && (
                  <>
                    <div>
                      <dt className="text-xs text-[#4A554E]">Manufacturer & batch</dt>
                      <dd className="mt-1 text-xs text-[#141917] tabular-nums">
                        {donation.manufacturer}, batch {donation.batch_number}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-[#4A554E]">Ingredients</dt>
                      <dd className="mt-1 text-xs text-[#141917]">{donation.ingredients}</dd>
                    </div>
                  </>
                )}
              </dl>

              {donation.has_photo ? (
                <div className="pt-2">
                  <img
                    src={`${API_BASE}/api/v1/donations/${donation.id}/photo?v=${photoRev}`}
                    alt={`Food listing photo for ${donation.food_name}`}
                    className="max-h-72 max-w-full rounded-lg bg-[#FFFFFF] object-contain"
                  />
                </div>
              ) : (
                <p className="rounded-lg bg-[#FFFFFF] px-3.5 py-2.5 text-xs text-[#4A554E]">
                  No photo attached: {donation.no_photo_reason || "No reason provided"}
                </p>
              )}
            </section>

            <section className="space-y-4 rounded-xl border border-[#DCE0DD] bg-[#FFFFFF] p-6">
              <h2 className="border-b border-[#DCE0DD] pb-3 text-lg font-medium text-[#141917]">
                Timeline (IST)
              </h2>
              <dl className="space-y-2.5 text-sm tabular-nums">
                <div className="flex justify-between gap-2">
                  <dt className="text-[#4A554E]">Prepared</dt>
                  <dd className="text-[#141917]">{formatIST(donation.prepared_at)}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#4A554E]">Use-by</dt>
                  <dd className="text-[#141917]">{formatIST(donation.use_by_at)}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#4A554E]">Pickup deadline</dt>
                  <dd className="text-[#141917]">{formatIST(donation.pickup_deadline)}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#4A554E]">Claimed</dt>
                  <dd className="text-[#141917]">{formatIST(donation.claimed_at)}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#4A554E]">Inspected</dt>
                  <dd className="text-[#141917]">{formatIST(donation.inspected_at)}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#4A554E]">Picked up</dt>
                  <dd className="text-[#141917]">{formatIST(donation.picked_up_at)}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#4A554E]">Delivered</dt>
                  <dd className="text-[#141917]">{formatIST(donation.delivered_at)}</dd>
                </div>
              </dl>
            </section>
          </div>

          {isOwnerDonor && !donation.facts_locked_at && (
            <PhotoScanUpload
              file={newPhoto}
              previewUrl={newPhotoPreview}
              onSelectFile={(f, url) => {
                setNewPhoto(f);
                setNewPhotoPreview(url);
              }}
              donationId={donation.id}
              onAttachedToDonation={(updated) => {
                setDonation(updated);
                setPhotoRev((n) => n + 1);
              }}
              compact
              title="Replace listing photo"
              subtitle="Uploads sanitize image metadata before review."
            />
          )}

          <AdvisoryPanel ai={donation.latest_ai_analysis} review={donation.latest_review} />

          {isOwnerDonor && donation.status === "DRAFT" && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={submitDraft}
                className="min-h-11 rounded-lg bg-[#134E32] px-6 text-sm font-semibold text-[#FFFFFF] hover:bg-[#0D3824]"
              >
                Submit draft for review
              </button>
            </div>
          )}

          {donation.active_claim && donation.active_claim.is_paid && (
            <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#FCD34D] bg-[#FFFBEB] p-5">
              <div className="space-y-1 text-xs">
                <div className="font-semibold text-[#92400E]">
                  Demo Payment Escrow · Order {donation.active_claim.pg_order_id || "—"} ({donation.active_claim.payment_status})
                </div>
                <p className="text-[#78350F] tabular-nums">
                  Claim Amount: ₹{donation.active_claim.total_amount_inr.toFixed(2)} · Funds auto-refund 100% if 5/5 audit fails.
                </p>
              </div>
              {(donation.active_claim.payment_status === "PENDING" ||
                donation.active_claim.payment_status === "FAILED") &&
                donation.active_claim.pg_order_id && (
                  <button
                    type="button"
                    onClick={() => setPgOpen(true)}
                    className="min-h-10 rounded-lg bg-[#134E32] px-4 text-xs font-semibold text-white hover:bg-[#0D3824]"
                  >
                    {donation.active_claim.payment_status === "FAILED"
                      ? "Retry Demo Escrow Checkout"
                      : "Open Demo Escrow Checkout"}
                  </button>
                )}
            </section>
          )}

          {session && donation.asking_price > 0 && !isOwnerDonor && (
            <div className="flex justify-end">
              <button
                type="button"
                disabled={flagBusy}
                onClick={async () => {
                  setFlagBusy(true);
                  setError("");
                  try {
                    const res = await apiFetch<{ price_flag_count: number; is_price_flagged: boolean }>(
                      `/api/v1/donations/${donation.id}/price-flag`,
                      { method: "POST", body: JSON.stringify({ reason: "Price appears inflated above local 40% fair ceiling" }) },
                    );
                    setActionMsg(`Recorded 1-tap fair-price flag (total flags: ${res.price_flag_count}).`);
                    await load();
                  } catch (err) {
                    setError(err instanceof ApiError ? err.message : "Could not flag price.");
                  } finally {
                    setFlagBusy(false);
                  }
                }}
                className="min-h-9 rounded-lg border border-[#FCD34D] bg-[#FFFBEB] px-3.5 text-xs font-medium text-[#92400E] hover:bg-[#FEF3C7]"
              >
                {flagBusy ? "Flagging..." : `Flag Fair-Price Anomaly (${donation.price_flag_count})`}
              </button>
            </div>
          )}

          {isOwnerDonor && (
            <DonorHandoverPanel donationId={donation.id} status={donation.status} />
          )}

          {(isOwnerDonor || role === "ADMIN") &&
            donation.routing_mode === "walkin_micro" &&
            donation.remaining_kg > 0 &&
            ["AVAILABLE", "CLAIMED"].includes(donation.status) && (
              <RescuePassRedeemPanel
                donationId={donation.id}
                defaultLat={session?.organization.latitude ?? donation.pickup_lat}
                defaultLng={session?.organization.longitude ?? donation.pickup_lng}
                onRedeemed={load}
              />
            )}

          {isClaimingReceiver &&
            donation.active_claim &&
            donation.active_claim.status === "ACTIVE" &&
            (!donation.active_claim.is_paid ||
              donation.active_claim.payment_status === "ESCROW_HELD" ||
              donation.active_claim.payment_status === "SETTLED") &&
            (donation.status === "AVAILABLE" ||
              donation.status === "CLAIMED" ||
              donation.status === "INSPECTION_PASSED") && (
              <InspectionForm
                donationId={donation.id}
                defaultWeightKg={donation.active_claim.claimed_qty_kg || donation.weight_kg}
                defaultTempC={donation.temperature_c}
                storageMethod={donation.storage_method as "cold" | "hot" | "ambient"}
                allowProbeWaiver={
                  session?.user.account_subtype === "individual_buyer" ||
                  (donation.routing_mode === "walkin_micro" && donation.storage_form === "PACKAGED")
                }
                onSubmitted={load}
              />
            )}

          {isClaimingReceiver && donation.status === "INSPECTION_PASSED" && (
            <ReceiverHandoverVerifyPanel donationId={donation.id} onVerified={load} />
          )}

          {donation.active_claim?.pg_order_id && (
            <DemoPaymentModal
              open={pgOpen}
              pgOrderId={donation.active_claim.pg_order_id}
              foodName={donation.food_name}
              amountInr={donation.active_claim.total_amount_inr}
              onClose={() => setPgOpen(false)}
              onCompleted={async (tx, outcome) => {
                setPgOpen(false);
                await load();
                if (outcome === "FAILURE") {
                  setActionMsg("");
                  setError(`Demo Gateway: FAILURE (${tx.status}). Retry Demo Escrow Checkout before 5/5 audit.`);
                } else {
                  setError("");
                  setActionMsg(`Demo Gateway: SUCCESS (${tx.status}). Proceed to 5/5 inspection.`);
                }
              }}
            />
          )}

          {isClaimingNgo && donation.status === "PICKED_UP" && (
            <section className="space-y-4 rounded-xl border border-[#DCE0DD] bg-[#FFFFFF] p-6">
              <h2 className="text-lg font-medium text-[#141917]">Confirm NGO delivery receipt</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm">
                  <span className="font-medium text-[#141917]">Received weight (kg)</span>
                  <input
                    type="number"
                    step="0.1"
                    value={receivedWeight}
                    onChange={(e) => setReceivedWeight(e.target.value)}
                    className="mt-1.5 block h-11 w-full px-3 text-sm tabular-nums"
                  />
                </label>
                <label className="block text-sm">
                  <span className="font-medium text-[#141917]">Condition notes</span>
                  <input
                    type="text"
                    value={conditionNotes}
                    onChange={(e) => setConditionNotes(e.target.value)}
                    placeholder="Intact, cold box sealed"
                    className="mt-1.5 block h-11 w-full px-3 text-sm"
                  />
                </label>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => confirmDelivery("COMPLETED")}
                  className="min-h-11 rounded-lg bg-[#134E32] px-5 text-sm font-semibold text-[#FFFFFF] hover:bg-[#0D3824]"
                >
                  Confirm receipt
                </button>
                <input
                  type="text"
                  value={failureReason}
                  onChange={(e) => setFailureReason(e.target.value)}
                  placeholder="Reason if damaged or late"
                  className="h-11 flex-1 px-3 text-sm"
                />
                <button
                  type="button"
                  onClick={() => confirmDelivery("DELIVERY_FAILED")}
                  className="min-h-11 rounded-lg bg-[#FEF2F2] border border-[#FECACA] px-4 text-sm font-medium text-[#991B1B] hover:bg-[#F87171]/25"
                >
                  Mark failed
                </button>
              </div>
            </section>
          )}

          {isClaimingNgo && donation.status === "COMPLETED" && (
            <form onSubmit={saveDistribution} className="space-y-4 rounded-xl border border-[#DCE0DD] bg-[#FFFFFF] p-6">
              <h2 className="text-lg font-medium text-[#141917]">Record community distribution</h2>
              <div className="grid gap-4 sm:grid-cols-3">
                <label className="block text-sm">
                  <span className="font-medium text-[#141917]">Distributed qty (kg)</span>
                  <input
                    type="number"
                    step="0.1"
                    required
                    value={distQty}
                    onChange={(e) => setDistQty(e.target.value)}
                    className="mt-1.5 block h-11 w-full px-3 text-sm tabular-nums"
                  />
                </label>
                <label className="block text-sm sm:col-span-2">
                  <span className="font-medium text-[#141917]">Distribution area</span>
                  <input
                    type="text"
                    required
                    value={distArea}
                    onChange={(e) => setDistArea(e.target.value)}
                    placeholder="Ulsoor Community Kitchen"
                    className="mt-1.5 block h-11 w-full px-3 text-sm"
                  />
                </label>
              </div>
              <button
                type="submit"
                className="min-h-11 rounded-lg bg-[#134E32] px-5 text-sm font-semibold text-[#FFFFFF] hover:bg-[#0D3824]"
              >
                Save distribution log
              </button>
            </form>
          )}

          {isOwnerDonor &&
            ["DRAFT", "PENDING_REVIEW", "AVAILABLE", "CLAIMED", "INSPECTION_PASSED"].includes(donation.status) && (
              <div className="no-print flex flex-wrap items-center gap-3 rounded-xl border border-[#DCE0DD] bg-[#FFFFFF] p-4">
                <input
                  type="text"
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Cancellation reason"
                  className="h-10 flex-1 px-3 text-sm"
                />
                <button
                  type="button"
                  onClick={cancelListing}
                  className="min-h-10 rounded-lg bg-[#FEF2F2] border border-[#FECACA] px-4 text-sm font-medium text-[#991B1B] hover:bg-[#F87171]/25"
                >
                  Cancel listing
                </button>
              </div>
            )}

          {showLabel && labelData && (
            <section className="rounded-xl border border-[#D97706] bg-[#FFFFFF] p-6">
              <div className="flex items-center justify-between border-b border-[#DCE0DD] pb-3">
                <h2 className="text-lg font-medium text-[#141917]">
                  Printable handover label
                </h2>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="no-print rounded-lg bg-[#134E32] px-4 py-2 text-xs font-semibold text-[#FFFFFF]"
                >
                  Print label
                </button>
              </div>
              <pre className="mt-3 whitespace-pre-wrap font-code text-xs text-[#141917]">
                {JSON.stringify(labelData, null, 2)}
              </pre>
            </section>
          )}
        </div>
      )}
    </AppShell>
  );
}
