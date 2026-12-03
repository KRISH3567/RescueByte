"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { List, Map as MapIcon } from "lucide-react";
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
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E7E5E4] pb-4">
          <div>
            <h1 className="text-2xl font-semibold text-[#1C2420]">NGO dispatch board</h1>
            <p className="mt-1 text-sm text-[#5F6B63]">
              Matched within 5 km straight-line radius. Exact donor street address unlocks after claim.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              aria-label="Filter by diet type"
              value={dietFilter}
              onChange={(e) => setDietFilter(e.target.value)}
              className="h-10 rounded-lg px-3 text-xs font-medium"
            >
              <option value="all">All diet types</option>
              <option value="vegetarian">Vegetarian</option>
              <option value="vegan">Vegan</option>
              <option value="egg">Egg</option>
              <option value="non-vegetarian">Non-vegetarian</option>
            </select>
            <button
              type="button"
              onClick={() => setViewMode("list")}
              className={`inline-flex h-10 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium ${
                viewMode === "list"
                  ? "border-[#14532D] bg-[#14532D] text-white"
                  : "border-[#E7E5E4] bg-white text-[#1C2420]"
              }`}
            >
              <List className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
              List
            </button>
            <button
              type="button"
              onClick={() => setViewMode("map")}
              className={`inline-flex h-10 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium ${
                viewMode === "map"
                  ? "border-[#14532D] bg-[#14532D] text-white"
                  : "border-[#E7E5E4] bg-white text-[#1C2420]"
              }`}
            >
              <MapIcon className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
              Map
            </button>
          </div>
        </div>

        {error && (
          <p role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF3F2] px-4 py-3 text-xs text-[#B42318]">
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
              detail: `${d.weight_kg} kg · ${formatDistanceKm(d.distance_km)}`,
            }))}
          />
        )}

        <div className="space-y-4">
          {filtered.length === 0 ? (
            <div className="rounded-xl border border-[#E7E5E4] bg-white p-8 text-center text-sm text-[#5F6B63]">
              No matching verified listings right now.
            </div>
          ) : (
            filtered.map((d) => (
              <div key={d.id} className="rounded-xl border border-[#E7E5E4] bg-white p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-tabular text-xs text-[#5F6B63]">#{d.id}</span>
                      <h2 className="text-base font-semibold text-[#1C2420]">{d.food_name}</h2>
                      <StatusBadge status={d.status} />
                    </div>
                    <p className="text-xs text-[#5F6B63] tabular-nums">
                      {d.weight_kg} kg · {d.diet_type} · {d.pickup_area_hint} ·{" "}
                      {formatDistanceKm(d.distance_km)} · Deadline {formatIST(d.pickup_deadline)}
                    </p>
                    {d.pickup_address && (
                      <p className="text-xs font-medium text-[#14532D]">
                        Exact pickup address: {d.pickup_address}
                      </p>
                    )}
                    {d.latest_ai_analysis && (
                      <p className="text-xs text-[#5F6B63]">
                        AI advisory ({d.latest_ai_analysis.status}): {d.latest_ai_analysis.short_description}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {!["COMPLETED", "REJECTED", "REJECTED_AT_PICKUP", "DELIVERY_FAILED", "CANCELLED", "EXPIRED"].includes(d.status) ? (
                      <CountdownChip
                        targetIso={d.claim_deadline || d.pickup_deadline}
                        serverOffsetMs={serverOffsetMs}
                        label={d.claim_deadline ? "Claim" : "Pickup"}
                      />
                    ) : (
                      <span className="font-mono-tabular text-xs text-[#5F6B63]">Closed</span>
                    )}
                    <Link
                      href={`/donations/${d.id}`}
                      className="inline-flex min-h-10 items-center rounded-lg border border-[#E7E5E4] bg-[#FAF9F6] px-3 text-xs font-medium text-[#1C2420]"
                    >
                      Open
                    </Link>
                  </div>
                </div>

                {d.status === "AVAILABLE" && session?.user.role === "NGO_COORDINATOR" && (
                  <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#E7E5E4] pt-3">
                    <label className="flex items-center gap-2 text-xs text-[#5F6B63]">
                      ETA (min):
                      <input
                        type="number"
                        min={5}
                        max={120}
                        value={etaMap[d.id] || "25"}
                        onChange={(e) => setEtaMap((m) => ({ ...m, [d.id]: e.target.value }))}
                        className="h-10 w-20 rounded-lg px-2 font-mono-tabular text-sm"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => claim(d.id)}
                      className="min-h-10 rounded-lg bg-[#14532D] px-4 text-xs font-medium text-white hover:bg-[#166534]"
                    >
                      Claim with ETA
                    </button>
                  </div>
                )}

                {d.active_claim &&
                  d.active_claim.ngo_org_id === session?.organization.id &&
                  (d.status === "CLAIMED" || d.status === "INSPECTION_PASSED") && (
                    <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#E7E5E4] pt-3">
                      <select
                        aria-label={`Assign volunteer for #${d.id}`}
                        value={volMap[d.id] || d.active_claim.assigned_volunteer_id || volunteers[0]?.id || ""}
                        onChange={(e) => setVolMap((m) => ({ ...m, [d.id]: e.target.value }))}
                        className="h-10 rounded-lg px-3 text-xs"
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
                        className="min-h-10 rounded-lg bg-[#14532D] px-4 text-xs font-medium text-white hover:bg-[#166534]"
                      >
                        {d.active_claim.assigned_volunteer_id ? "Reassign volunteer" : "Assign volunteer"}
                      </button>
                      <button
                        type="button"
                        onClick={() => release(d.id)}
                        className="min-h-10 rounded-lg border border-[#E7E5E4] bg-white px-3 text-xs font-medium text-[#1C2420]"
                      >
                        Release claim
                      </button>
                    </div>
                  )}
              </div>
            ))
          )}
        </div>
      </div>
    </AppShell>
  );
}
