"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Printer } from "lucide-react";
import { API_BASE, apiFetch, ApiError } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { formatDistanceKm, formatIST } from "@/lib/format";
import type { DonationDto } from "@/lib/types";
import { AdvisoryPanel } from "@/components/advisory-panel";
import { AppShell } from "@/components/app-shell";
import { DonorHandoverPanel, VolunteerHandoverVerifyPanel } from "@/components/handover-panel";
import { InspectionForm } from "@/components/inspection-form";
import { PhotoScanUpload } from "@/components/PhotoScanUpload";
import { CountdownChip, StatusBadge } from "@/components/status-badge";

export default function DonationDetailPage() {
  const params = useParams<{ id: string }>();
  const donationId = Number(params.id);
  const { session, serverOffsetMs } = useAuth();
  const [donation, setDonation] = useState<DonationDto | null>(null);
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

  const [newPhoto, setNewPhoto] = useState<File | null>(null);
  const [newPhotoPreview, setNewPhotoPreview] = useState<string | null>(null);
  const [photoRev, setPhotoRev] = useState(0);

  const load = useCallback(async () => {
    if (!session || Number.isNaN(donationId)) return;
    try {
      const d = await apiFetch<DonationDto>(`/api/v1/donations/${donationId}`);
      setDonation(d);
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
  const isOwnerDonor = role === "DONOR" && donation?.donor_org_id === session?.organization.id;
  const isClaimingNgo =
    role === "NGO_COORDINATOR" && donation?.active_claim?.ngo_org_id === session?.organization.id;
  const isAssignedVol =
    role === "VOLUNTEER" && donation?.active_claim?.assigned_volunteer_id === session?.user.id;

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
      setActionMsg("Provide a cancellation reason (>= 3 chars).");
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
    <AppShell onLiveRefresh={load}>
      {error ? (
        <div role="alert" className="border border-[rgba(248,113,113,0.4)] bg-[#181612] p-5 text-sm text-[#F87171]">
          {error}
        </div>
      ) : !donation ? (
        <div className="border border-[rgba(243,239,230,0.14)] bg-[#11100D] p-6 text-sm text-[#9E978B]">
          Loading listing #{donationId}...
        </div>
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[rgba(243,239,230,0.14)] pb-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-mono-tabular text-xs text-[#C9A461]">#{donation.id}</span>
                <h1 className="font-display text-3xl text-[#F3EFE6]">{donation.food_name}</h1>
                <StatusBadge status={donation.status} />
              </div>
              <p className="text-sm text-[#9E978B]">
                {donation.donor_org_name} · {donation.weight_kg} kg · {donation.diet_type} ·{" "}
                {donation.storage_form}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <CountdownChip
                targetIso={donation.claim_deadline || donation.pickup_deadline}
                serverOffsetMs={serverOffsetMs}
                label={donation.claim_deadline ? "Claim window" : "Pickup deadline"}
              />
              {(isOwnerDonor || isClaimingNgo || role === "ADMIN") && (
                <button
                  type="button"
                  onClick={openPrintableLabel}
                  className="no-print inline-flex min-h-10 items-center gap-1.5 border border-[rgba(243,239,230,0.22)] bg-[#11100D] px-3 text-xs font-medium text-[#F3EFE6] hover:border-[#C9A461]"
                >
                  <Printer className="h-3.5 w-3.5 text-[#C9A461]" strokeWidth={1.5} aria-hidden="true" />
                  Donation label
                </button>
              )}
            </div>
          </div>

          {actionMsg && (
            <div className="border border-[rgba(245,158,11,0.38)] bg-[#181612] px-4 py-2.5 text-xs text-[#F59E0B]">
              {actionMsg}
            </div>
          )}

          <div className="grid gap-6 lg:grid-cols-3">
            <section className="space-y-4 border border-[rgba(243,239,230,0.16)] bg-[#11100D] p-5 lg:col-span-2">
              <div className="flex items-center justify-between border-b border-[rgba(243,239,230,0.12)] pb-3">
                <h2 className="font-display text-lg text-[#F3EFE6]">Donor-supplied handling facts</h2>
                <span className="font-mono-tabular text-[11px] text-[#9E978B]">
                  Donor supplied {donation.facts_locked_at ? "· Locked" : ""}
                </span>
              </div>

              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-[#9E978B]">Storage & temperature</dt>
                  <dd className="font-medium text-[#F3EFE6] tabular-nums">
                    {donation.storage_method} ·{" "}
                    {donation.temperature_unknown ? "Unknown" : `${donation.temperature_c}°C`}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[#9E978B]">Packaging & allergens</dt>
                  <dd className="font-medium text-[#F3EFE6]">
                    {donation.packaging_condition} · Allergens: {donation.allergens}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[#9E978B]">Area & distance</dt>
                  <dd className="font-medium text-[#F3EFE6]">
                    {donation.pickup_area_hint}
                    {donation.distance_km !== null ? ` · ${formatDistanceKm(donation.distance_km)}` : ""}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[#9E978B]">Exact pickup address</dt>
                  <dd className="font-medium text-[#C9A461]">
                    {donation.pickup_address || "Hidden until claimed by your NGO"}
                  </dd>
                </div>
                {donation.storage_form === "PACKAGED" && (
                  <>
                    <div>
                      <dt className="text-xs text-[#9E978B]">Manufacturer & batch</dt>
                      <dd className="font-mono-tabular text-xs text-[#F3EFE6]">
                        {donation.manufacturer} · Batch {donation.batch_number}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-[#9E978B]">Ingredients</dt>
                      <dd className="text-xs text-[#F3EFE6]">{donation.ingredients}</dd>
                    </div>
                  </>
                )}
              </dl>

              {donation.has_photo ? (
                <div className="pt-2">
                  <img
                    src={`${API_BASE}/api/v1/donations/${donation.id}/photo?v=${photoRev}`}
                    alt={`Food listing photo for ${donation.food_name}`}
                    className="max-h-72 w-auto border border-[rgba(243,239,230,0.18)] object-cover"
                  />
                </div>
              ) : (
                <p className="border border-[rgba(243,239,230,0.14)] bg-[#0D0C0A] px-3 py-2 text-xs text-[#9E978B]">
                  No photo attached: {donation.no_photo_reason || "No reason provided"}
                </p>
              )}
            </section>

            <section className="space-y-3 border border-[rgba(243,239,230,0.16)] bg-[#11100D] p-5">
              <h2 className="border-b border-[rgba(243,239,230,0.12)] pb-3 font-display text-lg text-[#F3EFE6]">
                Timeline (IST)
              </h2>
              <dl className="space-y-2.5 text-xs tabular-nums">
                <div className="flex justify-between gap-2">
                  <dt className="text-[#9E978B]">Prepared (Donor)</dt>
                  <dd className="font-mono-tabular text-[#F3EFE6]">{formatIST(donation.prepared_at)}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#9E978B]">Use-by (Donor)</dt>
                  <dd className="font-mono-tabular text-[#F3EFE6]">{formatIST(donation.use_by_at)}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#9E978B]">Pickup deadline</dt>
                  <dd className="font-mono-tabular text-[#F3EFE6]">{formatIST(donation.pickup_deadline)}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#9E978B]">Claimed (System)</dt>
                  <dd className="font-mono-tabular text-[#F3EFE6]">{formatIST(donation.claimed_at)}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#9E978B]">Inspected (Volunteer)</dt>
                  <dd className="font-mono-tabular text-[#F3EFE6]">{formatIST(donation.inspected_at)}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#9E978B]">Picked up (System)</dt>
                  <dd className="font-mono-tabular text-[#F3EFE6]">{formatIST(donation.picked_up_at)}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-[#9E978B]">Delivered (NGO)</dt>
                  <dd className="font-mono-tabular text-[#F3EFE6]">{formatIST(donation.delivered_at)}</dd>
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
              title="Attach or replace listing photo"
              subtitle="Photos upload straight to backend storage with EXIF metadata stripped."
            />
          )}

          <AdvisoryPanel ai={donation.latest_ai_analysis} review={donation.latest_review} />

          {isOwnerDonor && donation.status === "DRAFT" && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={submitDraft}
                className="min-h-11 border border-[#C9A461] bg-[#C9A461] px-5 text-xs font-semibold uppercase tracking-[0.16em] text-[#0D0C0A] hover:bg-[#D6B472]"
              >
                Submit draft for review
              </button>
            </div>
          )}

          {isOwnerDonor && (
            <DonorHandoverPanel donationId={donation.id} status={donation.status} />
          )}

          {isAssignedVol && (donation.status === "CLAIMED" || donation.status === "INSPECTION_PASSED") && (
            <InspectionForm
              donationId={donation.id}
              defaultWeightKg={donation.weight_kg}
              defaultTempC={donation.temperature_c}
              onSubmitted={load}
            />
          )}

          {isAssignedVol && donation.status === "INSPECTION_PASSED" && (
            <VolunteerHandoverVerifyPanel donationId={donation.id} onVerified={load} />
          )}

          {isClaimingNgo && donation.status === "PICKED_UP" && (
            <section className="space-y-4 border border-[rgba(243,239,230,0.16)] bg-[#11100D] p-5">
              <h2 className="font-display text-lg text-[#F3EFE6]">Confirm NGO delivery receipt</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-sm">
                  <span className="font-medium text-[#F3EFE6]">Received weight (kg)</span>
                  <input
                    type="number"
                    step="0.1"
                    value={receivedWeight}
                    onChange={(e) => setReceivedWeight(e.target.value)}
                    className="mt-1 block h-11 w-full px-3 font-mono-tabular text-sm"
                  />
                </label>
                <label className="block text-sm">
                  <span className="font-medium text-[#F3EFE6]">Condition notes</span>
                  <input
                    type="text"
                    value={conditionNotes}
                    onChange={(e) => setConditionNotes(e.target.value)}
                    placeholder="Intact, cold box sealed"
                    className="mt-1 block h-11 w-full px-3 text-sm"
                  />
                </label>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => confirmDelivery("COMPLETED")}
                  className="min-h-11 border border-[#C9A461] bg-[#C9A461] px-5 text-xs font-semibold uppercase tracking-[0.14em] text-[#0D0C0A] hover:bg-[#D6B472]"
                >
                  Confirm receipt (Complete rescue)
                </button>
                <input
                  type="text"
                  value={failureReason}
                  onChange={(e) => setFailureReason(e.target.value)}
                  placeholder="Failure reason if damaged/late"
                  className="h-11 flex-1 px-3 text-sm"
                />
                <button
                  type="button"
                  onClick={() => confirmDelivery("DELIVERY_FAILED")}
                  className="min-h-11 border border-[rgba(248,113,113,0.45)] bg-[#181612] px-4 text-xs font-medium text-[#F87171]"
                >
                  Mark delivery failed
                </button>
              </div>
            </section>
          )}

          {isClaimingNgo && donation.status === "COMPLETED" && (
            <form onSubmit={saveDistribution} className="space-y-3 border border-[rgba(243,239,230,0.16)] bg-[#11100D] p-5">
              <h2 className="font-display text-lg text-[#F3EFE6]">Record community distribution</h2>
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="block text-sm">
                  <span className="font-medium text-[#F3EFE6]">Distributed qty (kg)</span>
                  <input
                    type="number"
                    step="0.1"
                    required
                    value={distQty}
                    onChange={(e) => setDistQty(e.target.value)}
                    className="mt-1 block h-11 w-full px-3 font-mono-tabular text-sm"
                  />
                </label>
                <label className="block text-sm sm:col-span-2">
                  <span className="font-medium text-[#F3EFE6]">Distribution area</span>
                  <input
                    type="text"
                    required
                    value={distArea}
                    onChange={(e) => setDistArea(e.target.value)}
                    placeholder="Ulsoor Community Kitchen"
                    className="mt-1 block h-11 w-full px-3 text-sm"
                  />
                </label>
              </div>
              <button
                type="submit"
                className="min-h-11 border border-[#C9A461] bg-[#C9A461] px-4 text-xs font-semibold uppercase tracking-[0.14em] text-[#0D0C0A] hover:bg-[#D6B472]"
              >
                Save distribution log
              </button>
            </form>
          )}

          {isOwnerDonor &&
            ["DRAFT", "PENDING_REVIEW", "AVAILABLE", "CLAIMED", "INSPECTION_PASSED"].includes(donation.status) && (
              <div className="no-print flex flex-wrap items-center gap-2 border border-[rgba(243,239,230,0.14)] bg-[#11100D] p-4">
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
                  className="min-h-10 border border-[rgba(248,113,113,0.45)] bg-[#181612] px-4 text-xs font-medium text-[#F87171]"
                >
                  Cancel listing
                </button>
              </div>
            )}

          {showLabel && labelData && (
            <section className="border border-[#C9A461] bg-[#11100D] p-6">
              <div className="flex items-center justify-between border-b border-[rgba(243,239,230,0.14)] pb-3">
                <h2 className="font-display text-lg text-[#F3EFE6]">
                  Printable surplus food handover record (#{donation.id})
                </h2>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="no-print border border-[#C9A461] bg-[#C9A461] px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-[#0D0C0A]"
                >
                  Print label
                </button>
              </div>
              <pre className="mt-3 whitespace-pre-wrap font-mono-tabular text-xs text-[#F3EFE6]">
                {JSON.stringify(labelData, null, 2)}
              </pre>
            </section>
          )}
        </div>
      )}
    </AppShell>
  );
}
