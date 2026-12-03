"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { MapPin, Navigation } from "lucide-react";
import { apiFetch, ApiError } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { formatIST } from "@/lib/format";
import type { DonationDto } from "@/lib/types";
import { AppShell } from "@/components/app-shell";
import { VolunteerHandoverVerifyPanel } from "@/components/handover-panel";
import { InspectionForm } from "@/components/inspection-form";
import { CountdownChip, StatusBadge } from "@/components/status-badge";

export default function VolunteerTaskPage() {
  const { session, serverOffsetMs } = useAuth();
  const [tasks, setTasks] = useState<DonationDto[]>([]);
  const [locStatus, setLocStatus] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!session) return;
    try {
      const data = await apiFetch<DonationDto[]>("/api/v1/donations");
      setTasks(data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load volunteer tasks.");
    }
  }, [session]);

  useEffect(() => {
    load();
  }, [load]);

  const markArrived = async (id: number) => {
    setError("");
    try {
      await apiFetch(`/api/v1/donations/${id}/arrive`, { method: "POST" });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not mark arrival.");
    }
  };

  const shareLocation = async (id: number) => {
    setLocStatus("");
    if (!navigator.geolocation) {
      setLocStatus("Browser geolocation unavailable.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          await apiFetch(`/api/v1/donations/${id}/location`, {
            method: "POST",
            body: JSON.stringify({
              latitude: pos.coords.latitude,
              longitude: pos.coords.longitude,
              consent_granted: true,
            }),
          });
          setLocStatus("Location ping recorded (auto-deleted after 24h).");
        } catch (err) {
          setLocStatus(err instanceof ApiError ? err.message : "Failed to share location.");
        }
      },
      () => setLocStatus("Location permission declined."),
    );
  };

  return (
    <AppShell onLiveRefresh={load}>
      <div className="mx-auto max-w-xl space-y-5">
        <div className="border-b border-[#E7E5E4] pb-3">
          <h1 className="text-xl font-semibold text-[#1C2420]">Volunteer pickup task</h1>
          <p className="mt-1 text-xs text-[#5F6B63]">
            Phone-first checklist: mark arrival, inspect every mandatory safety check, and verify the pickup code.
          </p>
        </div>

        {error && (
          <p role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF3F2] px-4 py-3 text-xs text-[#B42318]">
            {error}
          </p>
        )}

        {tasks.length === 0 ? (
          <div className="rounded-xl border border-[#E7E5E4] bg-white p-6 text-center text-sm text-[#5F6B63]">
            No pickup task assigned to your account yet.
          </div>
        ) : (
          tasks.map((task) => (
            <div key={task.id} className="space-y-4">
              <section className="space-y-3 rounded-xl border border-[#E7E5E4] bg-white p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono-tabular text-xs text-[#5F6B63]">#{task.id}</span>
                    <h2 className="text-lg font-semibold text-[#1C2420]">{task.food_name}</h2>
                  </div>
                  <StatusBadge status={task.status} />
                </div>

                <div className="space-y-1 text-sm text-[#1C2420]">
                  <div className="flex items-start gap-2">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#14532D]" strokeWidth={1.5} aria-hidden="true" />
                    <span>{task.pickup_address || task.pickup_area_hint}</span>
                  </div>
                  <div className="text-xs text-[#5F6B63] tabular-nums">
                    {task.weight_kg} kg · {task.diet_type} · Use-by {formatIST(task.use_by_at)}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E7E5E4] pt-3">
                  {!["COMPLETED", "REJECTED", "REJECTED_AT_PICKUP", "DELIVERY_FAILED", "CANCELLED", "EXPIRED"].includes(task.status) ? (
                    <CountdownChip
                      targetIso={task.claim_deadline || task.pickup_deadline}
                      serverOffsetMs={serverOffsetMs}
                      label="Time left"
                    />
                  ) : (
                    <span className="font-mono-tabular text-xs text-[#5F6B63]">Closed</span>
                  )}
                  <Link href={`/donations/${task.id}`} className="text-xs font-medium text-[#14532D] hover:underline">
                    Full detail
                  </Link>
                </div>

                {(task.status === "CLAIMED" || task.status === "INSPECTION_PASSED") && (
                  <div className="grid gap-2 pt-1 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => markArrived(task.id)}
                      className="min-h-11 rounded-lg bg-[#14532D] px-4 text-sm font-medium text-white hover:bg-[#166534]"
                    >
                      {task.active_claim?.arrived_at ? "Arrived" : "Mark arrival"}
                    </button>
                    <button
                      type="button"
                      onClick={() => shareLocation(task.id)}
                      className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-[#E7E5E4] bg-[#FAF9F6] px-4 text-sm font-medium text-[#1C2420]"
                    >
                      <Navigation className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                      Share live location (consent)
                    </button>
                  </div>
                )}

                {locStatus && <p className="text-xs text-[#5F6B63]">{locStatus}</p>}
              </section>

              {(task.status === "CLAIMED" || task.status === "INSPECTION_PASSED") && (
                <InspectionForm
                  donationId={task.id}
                  defaultWeightKg={task.weight_kg}
                  defaultTempC={task.temperature_c}
                  onSubmitted={load}
                />
              )}

              {task.status === "INSPECTION_PASSED" && (
                <VolunteerHandoverVerifyPanel donationId={task.id} onVerified={load} />
              )}
            </div>
          ))
        )}
      </div>
    </AppShell>
  );
}
