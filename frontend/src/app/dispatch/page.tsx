"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Clock, List, Map as MapIcon, MapPin, ShieldCheck } from "lucide-react";
import { apiFetch, ApiError } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { formatDistanceKm, formatIST } from "@/lib/format";
import type { DonationDto, PublicListingDto, PublicNgoOptionDto, PublicOverviewDto } from "@/lib/types";
import { AppShell } from "@/components/app-shell";
import { DemoPaymentModal } from "@/components/demo-payment-modal";
import { DispatchLeafletMap } from "@/components/leaflet-map";
import { PageBannerOverlay } from "@/components/PageBannerOverlay";
import { CountdownChip, StatusBadge } from "@/components/status-badge";
import { estimateFairPriceBand } from "@/lib/fair-price";

const DISPATCH_RULES = [
  { step: "01", title: "5.0 km geofence", detail: "Batches ≥10 kg alert verified NGOs (<5 km); <10 kg opens walk-in micro slots." },
  { step: "02", title: "0%–40% Escrow Hold", detail: "₹0 Free skips gateway; 1%–40% claims hold escrow in Demo Mode." },
  { step: "03", title: "Direct 5/5 audit", detail: "Collecting NGO staff or buyers verify cold ≤5.0°C / hot ≥60.0°C on site." },
  { step: "04", title: "OTP handover", detail: "Single-use 6-char QR confirms safe custody; any failure auto-refunds." },
] as const;

export default function NgoDispatchPage() {
  const { session, loading: authLoading, serverOffsetMs } = useAuth();
  const [donations, setDonations] = useState<DonationDto[]>([]);
  const [publicListings, setPublicListings] = useState<PublicListingDto[]>([]);
  const [publicNgos, setPublicNgos] = useState<PublicNgoOptionDto[]>([]);
  const [etaMap, setEtaMap] = useState<Record<number, string>>({});
  const [requestedKgMap, setRequestedKgMap] = useState<Record<number, string>>({});
  const [pgModal, setPgModal] = useState<{ pgOrderId: string; foodName: string; amountInr: number } | null>(null);
  const [claimMsg, setClaimMsg] = useState("");
  const [viewMode, setViewMode] = useState<"list" | "map">("list");
  const [dietFilter, setDietFilter] = useState<string>("all");
  const [authPrompt, setAuthPrompt] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (authLoading) return;
    try {
      if (session) {
        const dList = await apiFetch<DonationDto[]>("/api/v1/donations");
        setDonations(dList);
        setPublicListings([]);
      } else {
        const pub = await apiFetch<PublicOverviewDto>("/api/v1/public/overview");
        setPublicListings(pub.available_listings || []);
        setPublicNgos(pub.verified_ngos || []);
        setDonations([]);
      }
      setError("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load dispatch queue.");
    }
  }, [authLoading, session]);

  useEffect(() => {
    void load();
  }, [load]);

  const claim = async (d: DonationDto) => {
    setError("");
    if (!session) {
      setAuthPrompt(true);
      return;
    }
    const eta = Number(etaMap[d.id] || "25");
    const isPersonal = session.user.account_subtype === "individual_buyer" || (d.routing_mode === "walkin_micro" && session.user.account_subtype !== "verified_ngo");
    const intent =
      session.user.account_subtype === "verified_ngo"
        ? "ngo"
        : isPersonal
          ? "personal"
          : "buy_donate";
    const reqKg =
      intent === "personal"
        ? Math.min(3.0, Number(requestedKgMap[d.id] || Math.min(2.0, d.remaining_kg)))
        : d.remaining_kg;
    try {
      const updated = await apiFetch<DonationDto>(`/api/v1/donations/${d.id}/claim`, {
        method: "POST",
        body: JSON.stringify({
          eta_minutes: eta,
          claim_intent: intent,
          requested_kg: reqKg,
        }),
      });
      if (updated.active_claim?.is_paid && updated.active_claim.pg_order_id && updated.active_claim.payment_status === "PENDING") {
        setPgModal({
          pgOrderId: updated.active_claim.pg_order_id,
          foodName: d.food_name,
          amountInr: updated.active_claim.total_amount_inr,
        });
      }
      setClaimMsg(
        `Claimed ${reqKg.toFixed(1)} kg of Batch #${d.id} (ETA ${eta} min) · ${
          updated.active_claim?.is_paid
            ? `Demo Escrow order ₹${updated.active_claim.total_amount_inr.toFixed(2)} created`
            : "₹0 Free Donation (gateway bypassed)"
        }.`,
      );
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Claim failed.");
    }
  };

  const flagPrice = async (id: number) => {
    if (!session) {
      setAuthPrompt(true);
      return;
    }
    setError("");
    try {
      const res = await apiFetch<{ price_flag_count: number }>(`/api/v1/donations/${id}/price-flag`, {
        method: "POST",
        body: JSON.stringify({ reason: "Price flagged for review from dispatch board" }),
      });
      setClaimMsg(`1-tap fair-price flag recorded for Batch #${id} (flags: ${res.price_flag_count}).`);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not record fair-price flag.");
    }
  };

  const release = async (id: number) => {
    if (!session) {
      setAuthPrompt(true);
      return;
    }
    setError("");
    try {
      await apiFetch(`/api/v1/donations/${id}/release`, {
        method: "POST",
        body: JSON.stringify({ reason: "Released by NGO coordinator from dispatch board" }),
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Release failed.");
    }
  };

  const claimPublicPreview = () => {
    setAuthPrompt(true);
  };

  const filtered = donations.filter((d) => dietFilter === "all" || d.diet_type === dietFilter);
  const filteredPublic = publicListings.filter((d) => dietFilter === "all" || d.diet_type === dietFilter);
  const visibleCount = session ? filtered.length : filteredPublic.length;

  const availableCount = session
    ? donations.filter((d) => d.status === "AVAILABLE").length
    : publicListings.length;
  const inFlightCount = donations.filter((d) =>
    ["CLAIMED", "INSPECTION_PASSED", "PICKED_UP"].includes(d.status),
  ).length;

  const mapCenterLat = session?.organization.latitude ?? 12.9784;
  const mapCenterLng = session?.organization.longitude ?? 77.6105;

  return (
    <AppShell allowPublic fullBleed onLiveRefresh={load}>
      <PageBannerOverlay
        imageSrc="/images/dispatch-logistics.webp"
        eyebrow="Live Dispatch · 5 km NGO Procurement & Rescue"
        title="NGO dispatch board"
        subtitle="Browse Gemini-screened surplus within 5 km — buy low-cost excess from small businesses or claim free kitchen batches for children and shelters."
        rightSlot={
          <dl className="flex flex-wrap gap-6 rounded-xl border border-white/15 bg-white/10 px-5 py-3.5 text-xs backdrop-blur-md">
            <div>
              <dt className="text-[#BCE0CA]">Ready to claim</dt>
              <dd className="mt-0.5 font-num text-2xl font-medium text-[#E59F3E] tabular-nums">{availableCount}</dd>
            </div>
            <div className="border-l border-white/15 pl-6">
              <dt className="text-[#BCE0CA]">In pickup / transit</dt>
              <dd className="mt-0.5 font-num text-2xl font-medium text-white tabular-nums">{inFlightCount}</dd>
            </div>
            <div className="border-l border-white/15 pl-6">
              <dt className="text-[#BCE0CA]">Visible</dt>
              <dd className="mt-0.5 font-num text-2xl font-medium text-[#86EFAC] tabular-nums">{visibleCount}</dd>
            </div>
          </dl>
        }
      />

      <div className="mx-auto max-w-7xl space-y-6 px-6 py-8 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#DCE0DD] bg-white px-5 py-3.5 shadow-sm">
          <div className="flex items-center gap-2 text-xs font-medium text-[#48504B]">
            <ShieldCheck className="h-4 w-4 text-[#134E32]" strokeWidth={1.75} />
            <span>Showing {visibleCount} batch{visibleCount === 1 ? "" : "es"} matching filter</span>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="Filter by diet type"
              value={dietFilter}
              onChange={(e) => setDietFilter(e.target.value)}
              className="h-10 bg-white px-3 text-sm text-[#141715]"
            >
              <option value="all">All diet types</option>
              <option value="vegetarian">Vegetarian</option>
              <option value="vegan">Vegan</option>
              <option value="egg">Egg</option>
              <option value="non-vegetarian">Non-vegetarian</option>
            </select>
            <div className="inline-flex rounded-lg border border-[#DCE0DD] bg-[#F4F5F4] p-1">
              <button
                type="button"
                onClick={() => setViewMode("list")}
                className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-medium ${
                  viewMode === "list"
                    ? "bg-[#134E32] text-white"
                    : "text-[#48504B] hover:text-[#141715]"
                }`}
              >
                <List className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                List
              </button>
              <button
                type="button"
                onClick={() => setViewMode("map")}
                className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-medium ${
                  viewMode === "map"
                    ? "bg-[#134E32] text-white"
                    : "text-[#48504B] hover:text-[#141715]"
                }`}
              >
                <MapIcon className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                Map
              </button>
            </div>
          </div>
        </div>

        {error && (
          <p role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]">
            {error}
          </p>
        )}

        {claimMsg && (
          <p className="mb-6 rounded-lg border border-[#BBF7D0] bg-[#ECFDF3] px-4 py-3 text-sm font-medium text-[#14532D]">
            {claimMsg}
          </p>
        )}

        {authPrompt && !session && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#BBF7D0] bg-[#ECFDF3] p-5 text-sm text-[#14532D]">
            <div>
              <div className="font-semibold">Sign in or register as a partner NGO to claim batches</div>
              <p className="mt-0.5 text-xs text-[#166534]">
                Browsing live dispatch requires no login. Verified NGO credentials unlock exact pickup addresses and ETA claiming.
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <Link
                href="/login?next=/dispatch"
                className="inline-flex min-h-10 items-center rounded-lg bg-[#134E32] px-4 text-xs font-medium text-white hover:bg-[#0D3824]"
              >
                Sign in to claim
              </Link>
              <Link
                href="/login?tab=ngo&next=/dispatch"
                className="inline-flex min-h-10 items-center rounded-lg border border-[#134E32] bg-white px-4 text-xs font-medium text-[#134E32]"
              >
                Partner NGO
              </Link>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-8">
            {viewMode === "map" && (
              <div className="overflow-hidden rounded-2xl border border-[#DCE0DD] bg-white shadow-sm">
                <DispatchLeafletMap
                  centerLat={mapCenterLat}
                  centerLng={mapCenterLng}
                  markers={
                    session
                      ? filtered.map((d) => ({
                          id: d.id,
                          label: d.food_name,
                          areaHint: d.pickup_area_hint,
                          lat: d.pickup_lat,
                          lng: d.pickup_lng,
                          detail: `${d.weight_kg} kg (${formatDistanceKm(d.distance_km)})`,
                        }))
                      : []
                  }
                />
              </div>
            )}

            {visibleCount === 0 ? (
              <div className="space-y-6">
                <div className="relative overflow-hidden rounded-2xl border border-[#DCE0DD] bg-[#10281B] text-white shadow-sm">
                  <img
                    src="/images/dispatch-logistics.webp"
                    alt="Sealed insulated crates staged for 5 km surplus pickup"
                    className="h-56 w-full object-cover opacity-45"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0D2016] via-[#0D2016]/65 to-transparent"
                  />
                  <div className="absolute inset-x-0 bottom-0 p-6 space-y-2">
                    <span className="inline-block rounded-md border border-white/20 bg-white/10 px-2.5 py-0.5 font-num text-xs font-medium text-[#BCE0CA] backdrop-blur-md">
                      5.0 km Geofence Listening
                    </span>
                    <h2 className="font-display text-2xl font-medium text-white">
                      No pending surplus batches in queue right now
                    </h2>
                    <p className="max-w-xl text-xs leading-relaxed text-[#DCE5DF]">
                      Live dispatch streams newly submitted batches within 5 km automatically as soon as kitchens pass eligibility rules.
                    </p>
                  </div>
                </div>

                {viewMode === "list" && (
                  <div className="overflow-hidden rounded-2xl border border-[#DCE0DD] bg-white shadow-sm">
                    <div className="flex items-center justify-between border-b border-[#DCE0DD] px-5 py-3.5 text-xs">
                      <span className="font-medium text-[#141715]">Active 5 km Dispatch Coverage Map</span>
                      <span className="font-num text-[#48504B] tabular-nums">
                        {session?.organization.area_hint || "Verified Operating Zone"} ({mapCenterLat.toFixed(3)}, {mapCenterLng.toFixed(3)})
                      </span>
                    </div>
                    <DispatchLeafletMap
                      centerLat={mapCenterLat}
                      centerLng={mapCenterLng}
                      markers={[]}
                    />
                  </div>
                )}
              </div>
            ) : session ? (
              <div className="divide-y divide-[#DCE0DD] rounded-2xl border border-[#DCE0DD] bg-white shadow-sm">
                {filtered.map((d) => (
                  <div
                    key={d.id}
                    data-testid="dispatch-card"
                    className="p-6 transition-colors hover:bg-[#F8FAF9]"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-3">
                          <h2 className="font-display text-lg font-medium text-[#141715]">{d.food_name}</h2>
                          <StatusBadge status={d.status} />
                        </div>
                        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-[#48504B] font-num tabular-nums">
                          <span className="font-medium text-[#141715]">{d.weight_kg.toFixed(1)} kg · {d.diet_type}</span>
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5 text-[#134E32]" strokeWidth={1.75} aria-hidden="true" />
                            {d.pickup_area_hint}
                          </span>
                          <span>{formatDistanceKm(d.distance_km)}</span>
                          <span>Deadline {formatIST(d.pickup_deadline)}</span>
                        </div>
                        {d.pickup_address && (
                          <p className="text-sm font-medium text-[#134E32]">
                            Pickup address: {d.pickup_address}
                          </p>
                        )}
                        {d.latest_ai_analysis && (
                          <p className="text-xs text-[#48504B]">
                            Advisory visual check: {d.latest_ai_analysis.short_description}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-4">
                        {!["COMPLETED", "REJECTED", "REJECTED_AT_PICKUP", "DELIVERY_FAILED", "CANCELLED", "EXPIRED"].includes(d.status) ? (
                          <CountdownChip
                            targetIso={d.claim_deadline || d.pickup_deadline}
                            serverOffsetMs={serverOffsetMs}
                            label={d.claim_deadline ? "Claim window" : "Pickup"}
                          />
                        ) : (
                          <span className="text-xs text-[#48504B]">Closed</span>
                        )}
                        <Link
                          href={`/donations/${d.id}`}
                          className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[#DCE0DD] bg-white px-3.5 text-xs font-medium text-[#134E32] hover:border-[#134E32]"
                        >
                          Open batch
                          <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                        </Link>
                        {d.status === "AVAILABLE" && (
                          <a
                            href={`https://wa.me/?text=${encodeURIComponent(
                              `RescueByte 5 km Surplus Alert (#${d.id}): ${d.food_name} (${d.remaining_kg.toFixed(1)} kg · ${d.diet_type}) in ${d.pickup_area_hint} at ${d.asking_price > 0 ? `₹${d.asking_price.toFixed(0)}/kg` : "₹0 Free"}. Claim before ${formatIST(d.pickup_deadline)} IST.`,
                            )}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-10 items-center rounded-lg border border-[#DCE0DD] bg-[#F8FAF9] px-3 text-xs font-medium text-[#141715] hover:border-[#134E32]"
                          >
                            WhatsApp alert
                          </a>
                        )}
                      </div>
                    </div>

                    {d.status === "AVAILABLE" &&
                      session.user.login_role === "receiver" &&
                      !(
                        d.active_claim &&
                        d.active_claim.status === "ACTIVE" &&
                        (d.active_claim.receiver_user_id === session.user.id ||
                          d.active_claim.claimed_by_user_id === session.user.id ||
                          (session.user.account_subtype !== "individual_buyer" &&
                            d.active_claim.ngo_org_id === session.organization.id))
                      ) && (() => {
                      const band = estimateFairPriceBand(d.weight_kg, d.storage_form, d.retail_price);
                      const isMicro = d.routing_mode === "walkin_micro" || session.user.account_subtype === "individual_buyer";
                      return (
                        <div className="mt-4 space-y-3 border-t border-[#EAECEB] pt-4">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#48504B]">
                            <span>
                              {d.asking_price > 0 ? (
                                <>
                                  Locked Price: <strong className="text-[#141715]">₹{d.asking_price.toFixed(2)}/kg</strong>{" "}
                                  (Retail ₹{d.retail_price.toFixed(0)} · Ceiling ₹{band.maxAskingPerKgInr}/kg · {d.remaining_kg.toFixed(1)} kg open)
                                </>
                              ) : (
                                <>
                                  <strong className="text-[#134E32]">₹0 Free Donation</strong> (Payment gateway skipped · {d.remaining_kg.toFixed(1)} kg open)
                                </>
                              )}
                            </span>
                            {d.asking_price > 0 && (
                              <button
                                type="button"
                                onClick={() => flagPrice(d.id)}
                                className="font-semibold text-[#92400E] hover:underline"
                              >
                                Flag Price ({d.price_flag_count})
                              </button>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-3">
                            <label className="flex items-center gap-2 text-xs font-medium text-[#48504B]">
                              ETA (min)
                              <input
                                type="number"
                                min={5}
                                max={120}
                                value={etaMap[d.id] || "25"}
                                onChange={(e) => setEtaMap((m) => ({ ...m, [d.id]: e.target.value }))}
                                className="h-10 w-20 px-2.5 text-sm font-num tabular-nums text-[#141715]"
                              />
                            </label>
                            {isMicro && (
                              <label className="flex items-center gap-2 text-xs font-medium text-[#48504B]">
                                Qty kg (≤3.0)
                                <input
                                  type="number"
                                  min={0.5}
                                  max={Math.min(3.0, d.remaining_kg)}
                                  step={0.5}
                                  value={requestedKgMap[d.id] || String(Math.min(2.0, d.remaining_kg))}
                                  onChange={(e) => setRequestedKgMap((m) => ({ ...m, [d.id]: e.target.value }))}
                                  className="h-10 w-20 px-2.5 text-sm font-num tabular-nums text-[#141715]"
                                />
                              </label>
                            )}
                            <button
                              type="button"
                              onClick={() => claim(d)}
                              className="min-h-10 rounded-lg bg-[#134E32] px-4 text-sm font-medium text-white hover:bg-[#0D3824]"
                            >
                              {d.asking_price > 0 ? "Claim & Escrow Checkout" : "Claim Free Batch"}
                            </button>
                          </div>
                        </div>
                      );
                    })()}

                    {d.active_claim &&
                      d.active_claim.status === "ACTIVE" &&
                      (d.active_claim.receiver_user_id === session.user.id ||
                        d.active_claim.claimed_by_user_id === session.user.id ||
                        (session.user.account_subtype !== "individual_buyer" &&
                          d.active_claim.ngo_org_id === session.organization.id)) &&
                      (d.status === "AVAILABLE" ||
                        d.status === "CLAIMED" ||
                        d.status === "INSPECTION_PASSED" ||
                        d.active_claim.payment_status === "PENDING" ||
                        d.active_claim.payment_status === "FAILED") && (
                        <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-[#EAECEB] pt-4">
                          {d.active_claim.is_paid &&
                            (d.active_claim.payment_status === "PENDING" || d.active_claim.payment_status === "FAILED") &&
                            d.active_claim.pg_order_id && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPgModal({
                                    pgOrderId: d.active_claim!.pg_order_id!,
                                    foodName: d.food_name,
                                    amountInr: d.active_claim!.total_amount_inr,
                                  })
                                }
                                className="min-h-10 rounded-lg bg-[#E59F3E] px-4 text-xs font-semibold text-[#111A15] hover:bg-[#EDA94C]"
                              >
                                {d.active_claim.payment_status === "FAILED"
                                  ? `Retry Demo Escrow Checkout (₹${d.active_claim.total_amount_inr.toFixed(2)})`
                                  : `Open Demo Escrow Checkout (₹${d.active_claim.total_amount_inr.toFixed(2)})`}
                              </button>
                            )}
                          <Link
                            href={`/donations/${d.id}`}
                            className="min-h-10 inline-flex items-center rounded-lg border border-[#134E32] px-3.5 text-xs font-medium text-[#134E32] hover:bg-[#ECFDF3]"
                          >
                            Conduct 5/5 On-Site Audit →
                          </Link>
                          <button
                            type="button"
                            onClick={() => release(d.id)}
                            className="min-h-10 rounded-lg px-3 text-sm text-[#48504B] hover:text-[#991B1B]"
                          >
                            Release claim
                          </button>
                        </div>
                      )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="divide-y divide-[#DCE0DD] rounded-2xl border border-[#DCE0DD] bg-white shadow-sm">
                {filteredPublic.map((item) => (
                  <div key={item.id} className="p-6 transition-colors hover:bg-[#F8FAF9]">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-3">
                          <h2 className="font-display text-lg font-medium text-[#141715]">{item.food_name}</h2>
                          <StatusBadge status={item.status} />
                        </div>
                        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-[#48504B] font-num tabular-nums">
                          <span className="font-medium text-[#141715]">{item.weight_kg.toFixed(1)} kg · {item.diet_type}</span>
                          <span>{item.donor_org_name} ({item.pickup_area_hint})</span>
                          <span>Deadline {formatIST(item.pickup_deadline)}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={claimPublicPreview}
                        className="min-h-10 rounded-lg bg-[#134E32] px-4 text-xs font-medium text-white hover:bg-[#0D3824]"
                      >
                        Claim batch
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <aside className="space-y-5 lg:col-span-4 lg:sticky lg:top-24">
            {session ? (
              <div className="rounded-2xl border border-[#DCE0DD] bg-white p-6 shadow-sm space-y-4">
                <div className="flex items-center justify-between border-b border-[#DCE0DD] pb-3">
                  <span className="font-display text-base font-medium text-[#141715]">Active Organization Profile</span>
                  <span className="inline-flex items-center gap-1 rounded-md bg-[#ECFDF3] px-2 py-0.5 text-xs font-medium text-[#14532D]">
                    <CheckCircle2 className="h-3 w-3" strokeWidth={2} />
                    Verified
                  </span>
                </div>
                <dl className="space-y-2.5 text-xs">
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#6A726D]">Organization</dt>
                    <dd className="font-medium text-[#141715] text-right">{session.organization.name}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#6A726D]">Zone</dt>
                    <dd className="font-medium text-[#141715]">{session.organization.area_hint}</dd>
                  </div>
                  {session.organization.capacity_kg > 0 && (
                    <div className="flex justify-between gap-2">
                      <dt className="text-[#6A726D]">Daily receiving cap</dt>
                      <dd className="font-num font-medium text-[#141715] tabular-nums">{session.organization.capacity_kg} kg</dd>
                    </div>
                  )}
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#6A726D]">Accepted diets</dt>
                    <dd className="text-right capitalize text-[#48504B]">
                      {session.organization.accepted_diet_types.join(", ")}
                    </dd>
                  </div>
                  {session.organization.operating_hours_json?.open && (
                    <div className="flex justify-between gap-2">
                      <dt className="text-[#6A726D]">Hours</dt>
                      <dd className="font-num text-[#141715] tabular-nums">
                        {session.organization.operating_hours_json.open}–{session.organization.operating_hours_json.close}
                      </dd>
                    </div>
                  )}
                </dl>
              </div>
            ) : (
              <div className="rounded-2xl border border-[#DCE0DD] bg-white p-6 shadow-sm space-y-3">
                <div className="font-display text-base font-medium text-[#141715]">Active Partner NGOs</div>
                <p className="text-xs text-[#48504B]">
                  {publicNgos.length > 0
                    ? `${publicNgos.length} verified NGOs receive live 5 km dispatch alerts.`
                    : "Verified NGOs claim batches within a 5 km straight-line zone."}
                </p>
                <div className="divide-y divide-[#DCE0DD] border-t border-[#DCE0DD]">
                  {publicNgos.slice(0, 3).map((n) => (
                    <div key={n.id} className="flex items-center justify-between py-2.5 text-xs">
                      <span className="font-medium text-[#141715]">{n.name}</span>
                      <span className="font-num text-[#48504B]">{n.area_hint}</span>
                    </div>
                  ))}
                </div>
                <Link
                  href="/login?tab=ngo&next=/dispatch"
                  className="inline-flex min-h-10 w-full items-center justify-center rounded-lg bg-[#134E32] px-4 text-xs font-medium text-white hover:bg-[#0D3824]"
                >
                  Sign in / Partner NGO to claim
                </Link>
              </div>
            )}

            <div className="rounded-2xl border border-[#DCE0DD] bg-white p-6 shadow-sm space-y-4">
              <div className="flex items-center gap-2 font-display text-base font-medium text-[#141715]">
                <Clock className="h-4 w-4 text-[#134E32]" strokeWidth={1.75} />
                How 5 km Dispatch Runs
              </div>
              <div className="divide-y divide-[#DCE0DD]">
                {DISPATCH_RULES.map((r) => (
                  <div key={r.step} className="py-2.5 first:pt-0 last:pb-0">
                    <div className="flex items-baseline gap-2 text-xs font-medium text-[#141715]">
                      <span className="font-num text-[#134E32] tabular-nums">{r.step}</span>
                      <span>{r.title}</span>
                    </div>
                    <p className="mt-0.5 text-xs text-[#48504B]">{r.detail}</p>
                  </div>
                ))}
              </div>
            </div>
          </aside>
        </div>
      </div>
      {pgModal && (
        <DemoPaymentModal
          open
          pgOrderId={pgModal.pgOrderId}
          foodName={pgModal.foodName}
          amountInr={pgModal.amountInr}
          onClose={() => setPgModal(null)}
          onCompleted={async (tx, outcome) => {
            setPgModal(null);
            await load();
            if (outcome === "FAILURE") {
              setClaimMsg("");
              setError(`Demo Gateway: FAILURE (${tx.status}). Retry Demo Escrow Checkout or release the claim.`);
            } else {
              setError("");
              setClaimMsg(`Demo Gateway: SUCCESS (${tx.status}). Proceed to 5/5 counter/pickup inspection.`);
            }
          }}
        />
      )}
    </AppShell>
  );
}
