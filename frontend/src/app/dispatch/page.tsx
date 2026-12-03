"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, List, Map as MapIcon } from "lucide-react";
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

  return (
    <AppShell onLiveRefresh={load}>
      <div className="space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#DCE0DD] pb-5">
          <div>
            <h1 className="text-3xl font-semibold tracking-[-0.02em] text-[#141917]">NGO dispatch board</h1>
            <p className="mt-1.5 text-sm text-[#4A554E]">
              Batches within 5 km straight-line radius. Exact street address unlocks when claimed.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              aria-label="Filter by diet type"
              value={dietFilter}
              onChange={(e) => setDietFilter(e.target.value)}
              className="h-10 bg-[#FFFFFF] px-3 text-sm text-[#141917]"
            >
              <option value="all">All diet types</option>
              <option value="vegetarian">Vegetarian</option>
              <option value="vegan">Vegan</option>
              <option value="egg">Egg</option>
              <option value="non-vegetarian">Non-vegetarian</option>
            </select>
            <div className="inline-flex rounded-lg bg-[#FFFFFF] p-1 border border-[#DCE0DD]">
              <button
                type="button"
                onClick={() => setViewMode("list")}
                className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-medium ${
                  viewMode === "list"
                    ? "bg-[#134E32] text-[#FFFFFF]"
                    : "text-[#4A554E] hover:text-[#141917]"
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
                    ? "bg-[#134E32] text-[#FFFFFF]"
                    : "text-[#4A554E] hover:text-[#141917]"
                }`}
              >
                <MapIcon className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                Map
              </button>
            </div>
          </div>
        </div>

        {error && (
          <p role="alert" className="rounded-lg bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 text-sm text-[#991B1B]">
            {error}
          </p>
        )}

        {viewMode === "map" && session && (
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
        )}

        {filtered.length === 0 ? (
          <div className="border border-[#DCE0DD] bg-[#FFFFFF] rounded-xl p-8 text-center text-sm text-[#4A554E]">
            No matching verified batches right now.
          </div>
        ) : (
          <div className="border border-[#DCE0DD] bg-[#FFFFFF] divide-y divide-[#DCE0DD] rounded-xl">
            {filtered.map((d) => (
              <div
                key={d.id}
                data-testid="dispatch-card"
                className="p-5 sm:p-6"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-3">
                      <h2 className="text-lg font-medium text-[#141917]">{d.food_name}</h2>
                      <StatusBadge status={d.status} />
                    </div>
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-[#4A554E] tabular-nums">
                      <span>{d.weight_kg} kg {d.diet_type}</span>
                      <span>{d.pickup_area_hint}</span>
                      <span>{formatDistanceKm(d.distance_km)}</span>
                      <span>Deadline {formatIST(d.pickup_deadline)}</span>
                    </div>
                    {d.pickup_address && (
                      <p className="text-sm font-medium text-[#166534]">
                        Pickup address: {d.pickup_address}
                      </p>
                    )}
                    {d.latest_ai_analysis && (
                      <p className="text-xs text-[#4A554E]">
                        Photo note: {d.latest_ai_analysis.short_description}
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
                      <span className="text-xs text-[#4A554E]">Closed</span>
                    )}
                    <Link
                      href={`/donations/${d.id}`}
                      className="inline-flex min-h-10 items-center gap-1 text-sm font-medium text-[#134E32] hover:text-[#0D3824]"
                    >
                      Open
                      <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                    </Link>
                  </div>
                </div>

                {d.status === "AVAILABLE" && session?.user.role === "NGO_COORDINATOR" && (
                  <div className="mt-4 flex flex-wrap items-center gap-3 pt-2">
                    <label className="flex items-center gap-2 text-sm text-[#4A554E]">
                      ETA (min)
                      <input
                        type="number"
                        min={5}
                        max={120}
                        value={etaMap[d.id] || "25"}
                        onChange={(e) => setEtaMap((m) => ({ ...m, [d.id]: e.target.value }))}
                        className="h-10 w-20 px-2.5 text-sm tabular-nums"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => claim(d.id)}
                      className="min-h-10 rounded-lg bg-[#134E32] px-4 text-sm font-semibold text-[#FFFFFF] hover:bg-[#0D3824]"
                    >
                      Claim with ETA
                    </button>
                  </div>
                )}

                {d.active_claim &&
                  d.active_claim.ngo_org_id === session?.organization.id &&
                  (d.status === "CLAIMED" || d.status === "INSPECTION_PASSED") && (
                    <div className="mt-4 flex flex-wrap items-center gap-3 pt-2">
                      <select
                        aria-label={`Assign volunteer for batch ${d.id}`}
                        value={volMap[d.id] || d.active_claim.assigned_volunteer_id || volunteers[0]?.id || ""}
                        onChange={(e) => setVolMap((m) => ({ ...m, [d.id]: e.target.value }))}
                        className="h-10 bg-[#FFFFFF] px-3 text-sm text-[#141917]"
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
                        className="min-h-10 rounded-lg bg-[#134E32] px-4 text-sm font-semibold text-[#FFFFFF] hover:bg-[#0D3824]"
                      >
                        {d.active_claim.assigned_volunteer_id ? "Reassign volunteer" : "Assign volunteer"}
                      </button>
                      <button
                        type="button"
                        onClick={() => release(d.id)}
                        className="min-h-10 rounded-lg px-3 text-sm text-[#4A554E] hover:text-[#991B1B]"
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
