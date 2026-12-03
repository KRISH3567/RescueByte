"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Clock, List, Map as MapIcon, MapPin, ShieldCheck } from "lucide-react";
import { apiFetch, ApiError } from "@/lib/api-client";
import { useAuth, UserDto } from "@/lib/auth-context";
import { formatDistanceKm, formatIST } from "@/lib/format";
import type { DonationDto, PublicListingDto, PublicNgoOptionDto, PublicOverviewDto } from "@/lib/types";
import { AppShell } from "@/components/app-shell";
import { DispatchLeafletMap } from "@/components/leaflet-map";
import { PageBannerOverlay } from "@/components/PageBannerOverlay";
import { CountdownChip, StatusBadge } from "@/components/status-badge";
import { estimateFairPriceBand } from "@/lib/fair-price";

const DISPATCH_RULES = [
  { step: "01", title: "5.0 km geofence", detail: "Batches match straight-line distance from kitchen to NGO." },
  { step: "02", title: "Claim locks address", detail: "Exact pickup street unlocks immediately upon ETA confirmation." },
  { step: "03", title: "Volunteer dispatch", detail: "Assign an active field volunteer for 5-check physical audit." },
  { step: "04", title: "OTP handover", detail: "Single-use 6-char QR confirms safe transfer in under 5 min." },
] as const;

export default function NgoDispatchPage() {
  const { session, loading: authLoading, serverOffsetMs } = useAuth();
  const [donations, setDonations] = useState<DonationDto[]>([]);
  const [publicListings, setPublicListings] = useState<PublicListingDto[]>([]);
  const [publicNgos, setPublicNgos] = useState<PublicNgoOptionDto[]>([]);
  const [volunteers, setVolunteers] = useState<UserDto[]>([]);
  const [etaMap, setEtaMap] = useState<Record<number, string>>({});
  const [stipendMap, setStipendMap] = useState<Record<number, string>>({});
  const [volMap, setVolMap] = useState<Record<number, string>>({});
  const [negotiateId, setNegotiateId] = useState<number | null>(null);
  const [negotiateMsg, setNegotiateMsg] = useState("");
  const [negotiateBusy, setNegotiateBusy] = useState(false);
  const [claimMsg, setClaimMsg] = useState("");
  const [viewMode, setViewMode] = useState<"list" | "map">("list");
  const [dietFilter, setDietFilter] = useState<string>("all");
  const [authPrompt, setAuthPrompt] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (authLoading) return;
    try {
      if (session) {
        const [dList, uList] = await Promise.all([
          apiFetch<DonationDto[]>("/api/v1/donations"),
          session.user.role === "NGO_COORDINATOR"
            ? apiFetch<UserDto[]>("/api/v1/admin/users")
            : Promise.resolve([]),
        ]);
        setDonations(dList);
        setPublicListings([]);
        setVolunteers(uList.filter((u) => u.role === "VOLUNTEER"));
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

  const claim = async (id: number) => {
    setError("");
    if (!session) {
      setAuthPrompt(true);
      return;
    }
    const eta = Number(etaMap[id] || "25");
    const stipend = stipendMap[id]?.trim();
    try {
      await apiFetch(`/api/v1/donations/${id}/claim`, {
        method: "POST",
        body: JSON.stringify({ eta_minutes: eta }),
      });
      setClaimMsg(
        stipend
          ? `Claimed Batch #${id} (ETA ${eta} min) · Fair-price donor stipend ₹${stipend} noted for low-cost distribution to children.`
          : `Claimed Batch #${id} (ETA ${eta} min) for low-cost community & child distribution.`,
      );
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Claim failed.");
    }
  };

  const assignVol = async (id: number) => {
    if (!session) {
      setAuthPrompt(true);
      return;
    }
    const vid = Number(volMap[id] || volunteers[0]?.id);
    if (!vid) {
      setError("No volunteer selected.");
      return;
    }
    setError("");
    try {
      await apiFetch(`/api/v1/donations/${id}/assign`, {
        method: "POST",
        body: JSON.stringify({ volunteer_user_id: vid }),
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not assign volunteer.");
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

  const sendPriceNegotiation = async (d: DonationDto) => {
    if (!session) {
      setAuthPrompt(true);
      return;
    }
    const band = estimateFairPriceBand(d.weight_kg, d.storage_form);
    const offer = stipendMap[d.id]?.trim() || String(band.balancedInr);
    setNegotiateBusy(true);
    setError("");
    try {
      await apiFetch("/api/v1/public/contact", {
        method: "POST",
        body: JSON.stringify({
          sender_name: `${session.user.full_name} (${session.organization.name})`,
          sender_email: session.user.email,
          role_type: "NGO Fair-Price Negotiation",
          organization_name: session.organization.name,
          area_hint: d.pickup_area_hint,
          message: `Negotiation for Batch #${d.id} (${d.food_name}, ${d.weight_kg} kg from ${d.donor_org_name}) | Auto Fair-Price Band: ₹${band.ngoFloorInr}–₹${band.sellerCeilingInr} | NGO Offer: ₹${offer} | Note: ${negotiateMsg.trim() || "Can pick up immediately inside 5 km for low-cost child meal distribution."}`,
        }),
      });
      setClaimMsg(`Fair-price offer (₹${offer}) & direct contact note sent to seller / ks19782008@gmail.com for Batch #${d.id}.`);
      setNegotiateId(null);
      setNegotiateMsg("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not send negotiation message.");
    } finally {
      setNegotiateBusy(false);
    }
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
                      </div>
                    </div>

                    {d.status === "AVAILABLE" && session.user.role === "NGO_COORDINATOR" && (() => {
                      const band = estimateFairPriceBand(d.weight_kg, d.storage_form);
                      return (
                        <div className="mt-4 space-y-3 border-t border-[#EAECEB] pt-4">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#48504B]">
                            <span>
                              Auto Fair-Price Guide: <strong className="text-[#141715]">₹{band.ngoFloorInr}–₹{band.sellerCeilingInr}</strong>{" "}
                              (Balanced <strong>₹{band.balancedInr}</strong> · ~₹{band.perServingInr}/meal)
                            </span>
                            <button
                              type="button"
                              onClick={() => setNegotiateId((cur) => (cur === d.id ? null : d.id))}
                              className="font-semibold text-[#134E32] hover:underline"
                            >
                              {negotiateId === d.id ? "Hide negotiation box" : "Negotiate price / Contact seller →"}
                            </button>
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
                            <label className="flex items-center gap-2 text-xs font-medium text-[#48504B]">
                              Fair-price offer (₹)
                              <input
                                type="number"
                                min={0}
                                step="10"
                                placeholder={`₹${band.balancedInr}`}
                                value={stipendMap[d.id] || ""}
                                onChange={(e) => setStipendMap((m) => ({ ...m, [d.id]: e.target.value }))}
                                className="h-10 w-28 px-2.5 text-sm font-num tabular-nums text-[#141715]"
                              />
                            </label>
                            <button
                              type="button"
                              onClick={() => claim(d.id)}
                              className="min-h-10 rounded-lg bg-[#134E32] px-4 text-sm font-medium text-white hover:bg-[#0D3824]"
                            >
                              Claim with ETA
                            </button>
                          </div>

                          {negotiateId === d.id && (
                            <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-[#DCE0DD] bg-[#F8FAF9] p-3">
                              <input
                                type="text"
                                value={negotiateMsg}
                                onChange={(e) => setNegotiateMsg(e.target.value)}
                                placeholder={`Message ${d.donor_org_name} on ₹${stipendMap[d.id]?.trim() || band.balancedInr} price & pickup time...`}
                                className="h-10 min-w-[240px] flex-1 bg-white px-3 text-xs text-[#141715]"
                              />
                              <button
                                type="button"
                                disabled={negotiateBusy}
                                onClick={() => void sendPriceNegotiation(d)}
                                className="min-h-10 rounded-lg bg-[#E59F3E] px-4 text-xs font-semibold text-[#111A15] hover:bg-[#EDA94C] disabled:opacity-50"
                              >
                                {negotiateBusy ? "Sending..." : "Send Fair-Price Offer"}
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {d.active_claim &&
                      d.active_claim.ngo_org_id === session.organization.id &&
                      (d.status === "CLAIMED" || d.status === "INSPECTION_PASSED") && (
                        <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-[#EAECEB] pt-4">
                          <select
                            aria-label={`Assign volunteer for batch ${d.id}`}
                            value={volMap[d.id] || d.active_claim.assigned_volunteer_id || volunteers[0]?.id || ""}
                            onChange={(e) => setVolMap((m) => ({ ...m, [d.id]: e.target.value }))}
                            className="h-10 bg-white px-3 text-sm text-[#141715]"
                          >
                            {volunteers.map((v) => (
                              <option key={v.id} value={v.id}>
                                {v.full_name}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => assignVol(d.id)}
                            className="min-h-10 rounded-lg bg-[#134E32] px-4 text-sm font-medium text-white hover:bg-[#0D3824]"
                          >
                            {d.active_claim.assigned_volunteer_id ? "Reassign volunteer" : "Assign volunteer"}
                          </button>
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
                        onClick={() => claim(item.id)}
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
    </AppShell>
  );
}
