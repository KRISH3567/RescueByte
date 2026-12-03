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
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[rgba(243,239,230,0.14)] pb-4">
          <div>
            <span className="font-mono-tabular text-[11px] uppercase tracking-[0.2em] text-[#C9A461]">
              NGO Coordination
            </span>
            <h1 className="mt-1 font-display text-3xl text-[#F3EFE6]">NGO dispatch board</h1>
            <p className="mt-1 text-sm text-[#9E978B]">
              Matched within 5 km straight-line radius. Exact donor street address unlocks after claim.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              aria-label="Filter by diet type"
              value={dietFilter}
              onChange={(e) => setDietFilter(e.target.value)}
              className="h-10 bg-[#11100D] px-3 text-xs font-medium text-[#F3EFE6]"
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
              className={`inline-flex h-10 items-center gap-1.5 border px-3 text-xs font-medium ${
                viewMode === "list"
                  ? "border-[#C9A461] bg-[#C9A461] text-[#0D0C0A]"
                  : "border-[rgba(243,239,230,0.2)] bg-[#11100D] text-[#F3EFE6]"
              }`}
            >
              <List className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
              List
            </button>
            <button
              type="button"
              onClick={() => setViewMode("map")}
              className={`inline-flex h-10 items-center gap-1.5 border px-3 text-xs font-medium ${
                viewMode === "map"
                  ? "border-[#C9A461] bg-[#C9A461] text-[#0D0C0A]"
                  : "border-[rgba(243,239,230,0.2)] bg-[#11100D] text-[#F3EFE6]"
              }`}
            >
              <MapIcon className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
              Map
            </button>
          </div>
        </div>

        {error && (
          <p role="alert" className="border border-[rgba(248,113,113,0.4)] bg-[#181612] px-4 py-3 text-xs text-[#F87171]">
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
            <div className="border border-[rgba(243,239,230,0.14)] bg-[#11100D] p-8 text-center text-sm text-[#9E978B]">
              No matching verified listings right now.
            </div>
          ) : (
            filtered.map((d) => (
              <div
                key={d.id}
                data-testid="dispatch-card"
                className="border border-[rgba(243,239,230,0.16)] bg-[#11100D] p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-mono-tabular text-xs text-[#C9A461]">#{d.id}</span>
                      <h2 className="font-display text-lg text-[#F3EFE6]">{d.food_name}</h2>
                      <StatusBadge status={d.status} />
                    </div>
                    <p className="text-xs text-[#9E978B] tabular-nums">
                      {d.weight_kg} kg · {d.diet_type} · {d.pickup_area_hint} ·{" "}
                      {formatDistanceKm(d.distance_km)} · Deadline {formatIST(d.pickup_deadline)}
                    </p>
                    {d.pickup_address && (
                      <p className="text-xs font-medium text-[#6EE7B7]">
                        Exact pickup address: {d.pickup_address}
                      </p>
                    )}
                    {d.latest_ai_analysis && (
                      <p className="text-xs text-[#9E978B]">
                        Gemini advisory ({d.latest_ai_analysis.status}): {d.latest_ai_analysis.short_description}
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
                      <span className="font-mono-tabular text-xs text-[#9E978B]">Closed</span>
                    )}
                    <Link
                      href={`/donations/${d.id}`}
                      className="inline-flex min-h-10 items-center border border-[rgba(243,239,230,0.2)] bg-[#0D0C0A] px-3 text-xs font-medium text-[#F3EFE6] hover:border-[#C9A461]"
                    >
                      Open
                    </Link>
                  </div>
                </div>

                {d.status === "AVAILABLE" && session?.user.role === "NGO_COORDINATOR" && (
                  <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[rgba(243,239,230,0.12)] pt-3">
                    <label className="flex items-center gap-2 text-xs text-[#9E978B]">
                      ETA (min):
                      <input
                        type="number"
                        min={5}
                        max={120}
                        value={etaMap[d.id] || "25"}
                        onChange={(e) => setEtaMap((m) => ({ ...m, [d.id]: e.target.value }))}
                        className="h-10 w-20 px-2 font-mono-tabular text-sm"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => claim(d.id)}
                      className="min-h-10 border border-[#C9A461] bg-[#C9A461] px-4 text-xs font-semibold uppercase tracking-[0.14em] text-[#0D0C0A] hover:bg-[#D6B472]"
                    >
                      Claim with ETA
                    </button>
                  </div>
                )}

                {d.active_claim &&
                  d.active_claim.ngo_org_id === session?.organization.id &&
                  (d.status === "CLAIMED" || d.status === "INSPECTION_PASSED") && (
                    <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[rgba(243,239,230,0.12)] pt-3">
                      <select
                        aria-label={`Assign volunteer for #${d.id}`}
                        value={volMap[d.id] || d.active_claim.assigned_volunteer_id || volunteers[0]?.id || ""}
                        onChange={(e) => setVolMap((m) => ({ ...m, [d.id]: e.target.value }))}
                        className="h-10 bg-[#0D0C0A] px-3 text-xs text-[#F3EFE6]"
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
                        className="min-h-10 border border-[#C9A461] bg-[#C9A461] px-4 text-xs font-semibold uppercase tracking-[0.14em] text-[#0D0C0A] hover:bg-[#D6B472]"
                      >
                        {d.active_claim.assigned_volunteer_id ? "Reassign volunteer" : "Assign volunteer"}
                      </button>
                      <button
                        type="button"
                        onClick={() => release(d.id)}
                        className="min-h-10 border border-[rgba(243,239,230,0.2)] bg-[#0D0C0A] px-3 text-xs font-medium text-[#F3EFE6] hover:border-[#F87171]"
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
