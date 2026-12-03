"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, List, Map as MapIcon, MapPin, ShieldCheck } from "lucide-react";
import { apiFetch, ApiError } from "@/lib/api-client";
import { useAuth, UserDto } from "@/lib/auth-context";
import { formatDistanceKm, formatIST } from "@/lib/format";
import type { DonationDto } from "@/lib/types";
import { AppShell } from "@/components/app-shell";
import { DispatchLeafletMap } from "@/components/leaflet-map";
import { CountdownChip, StatusBadge } from "@/components/status-badge";

export default function NgoDispatchPage() {
  const { session, serverOffsetMs } = useAuth();
  const [donations, setDonations] = useState<DonationDto[]>([]);
  const [volunteers, setVolunteers] = useState<UserDto[]>([]);
  const [etaMap, setEtaMap] = useState<Record<number, string>>({});
  const [volMap, setVolMap] = useState<Record<number, string>>({});
  const [viewMode, setViewMode] = useState<"list" | "map">("list");
  const [dietFilter, setDietFilter] = useState<string>("all");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!session) return;
    try {
      const [dList, uList] = await Promise.all([
        apiFetch<DonationDto[]>("/api/v1/donations"),
        session.user.role === "NGO_COORDINATOR"
          ? apiFetch<UserDto[]>("/api/v1/admin/users")
          : Promise.resolve([]),
      ]);
      setDonations(dList);
      setVolunteers(uList.filter((u) => u.role === "VOLUNTEER"));
      setError("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load dispatch queue.");
    }
  }, [session]);

  useEffect(() => {
    load();
  }, [load]);

  const claim = async (id: number) => {
    setError("");
    const eta = Number(etaMap[id] || "25");
    try {
      await apiFetch(`/api/v1/donations/${id}/claim`, {
        method: "POST",
        body: JSON.stringify({ eta_minutes: eta }),
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Claim failed.");
    }
  };

  const assignVol = async (id: number) => {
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

  const filtered = donations.filter((d) => dietFilter === "all" || d.diet_type === dietFilter);
  const availableCount = donations.filter((d) => d.status === "AVAILABLE").length;
  const inFlightCount = donations.filter((d) =>
    ["CLAIMED", "INSPECTION_PASSED", "PICKED_UP"].includes(d.status),
  ).length;

  return (
    <AppShell fullBleed onLiveRefresh={load}>
      <section className="w-full border-b border-white/10 bg-[#10281B] text-[#F4F6F4]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-end justify-between gap-6 px-6 py-9 lg:px-8">
          <div className="max-w-2xl space-y-2">
            <p className="font-num text-xs font-medium tracking-[0.04em] uppercase text-[#C4D6CC]">
              Live Dispatch · 5 km Radius Filter
            </p>
            <h1 className="font-display text-3xl font-medium leading-tight tracking-[-0.025em] text-white sm:text-4xl">
              NGO dispatch board
            </h1>
            <p className="text-sm text-[#D8E3DC]">
              Verified surplus batches within 5 km straight-line distance. Exact kitchen street address unlocks immediately upon NGO claim.
            </p>
          </div>

          <dl className="flex flex-wrap gap-6 rounded-xl border border-white/15 bg-white/5 px-5 py-3.5 text-xs">
            <div>
              <dt className="text-[#BCE0CA]">Ready to claim</dt>
              <dd className="mt-0.5 font-num text-2xl font-medium text-[#E59F3E] tabular-nums">{availableCount}</dd>
            </div>
            <div className="border-l border-white/15 pl-6">
              <dt className="text-[#BCE0CA]">In pickup / transit</dt>
              <dd className="mt-0.5 font-num text-2xl font-medium text-white tabular-nums">{inFlightCount}</dd>
            </div>
            <div className="border-l border-white/15 pl-6">
              <dt className="text-[#BCE0CA]">Total visible</dt>
              <dd className="mt-0.5 font-num text-2xl font-medium text-[#86EFAC] tabular-nums">{filtered.length}</dd>
            </div>
          </dl>
        </div>
      </section>

      <div className="mx-auto max-w-7xl space-y-6 px-6 py-8 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#DCE0DD] bg-white px-5 py-3.5 shadow-sm">
          <div className="flex items-center gap-2 text-xs font-medium text-[#48504B]">
            <ShieldCheck className="h-4 w-4 text-[#134E32]" strokeWidth={1.75} />
            <span>Showing {filtered.length} batch{filtered.length === 1 ? "" : "es"} matching filter</span>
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

        {viewMode === "map" && session && (
          <div className="overflow-hidden rounded-2xl border border-[#DCE0DD] bg-white shadow-sm">
            <DispatchLeafletMap
              centerLat={session.organization.latitude}
              centerLng={session.organization.longitude}
              markers={filtered.map((d) => ({
                id: d.id,
                label: d.food_name,
                areaHint: d.pickup_area_hint,
                lat: d.pickup_lat,
                lng: d.pickup_lng,
                detail: `${d.weight_kg} kg (${formatDistanceKm(d.distance_km)})`,
              }))}
            />
          </div>
        )}

        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-[#DCE0DD] bg-white p-10 text-center space-y-3 shadow-sm">
            <p className="text-sm font-medium text-[#141715]">No matching verified batches in the queue right now.</p>
            <p className="text-xs text-[#48504B]">
              As soon as a verified kitchen posts surplus within 5 km, it streams here automatically.
            </p>
          </div>
        ) : (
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

                {d.status === "AVAILABLE" && session?.user.role === "NGO_COORDINATOR" && (
                  <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-[#EAECEB] pt-4">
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
                    <button
                      type="button"
                      onClick={() => claim(d.id)}
                      className="min-h-10 rounded-lg bg-[#134E32] px-4 text-sm font-medium text-white hover:bg-[#0D3824]"
                    >
                      Claim with ETA
                    </button>
                  </div>
                )}

                {d.active_claim &&
                  d.active_claim.ngo_org_id === session?.organization.id &&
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
        )}
      </div>
    </AppShell>
  );
}
