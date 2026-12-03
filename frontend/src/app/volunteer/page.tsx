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
          setLocStatus("Location ping recorded (removed automatically after 24h).");
        } catch (err) {
          setLocStatus(err instanceof ApiError ? err.message : "Failed to share location.");
        }
      },
      () => setLocStatus("Location permission declined."),
    );
  };

  return (
    <AppShell onLiveRefresh={load}>
      <div className="mx-auto max-w-xl space-y-6">
        <div className="border-b border-[#DCE0DD] pb-4">
          <h1 className="text-3xl font-semibold tracking-[-0.02em] text-[#141917]">Pickup tasks</h1>
          <p className="mt-1.5 text-sm text-[#4A554E]">
            Mark arrival at the kitchen, complete physical inspection, and verify the handover code.
          </p>
        </div>

        {error && (
          <p role="alert" className="rounded-lg bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 text-sm text-[#991B1B]">
            {error}
          </p>
        )}

        {tasks.length === 0 ? (
          <div className="border border-[#DCE0DD] bg-[#FFFFFF] rounded-xl p-8 text-center text-sm text-[#4A554E] space-y-3">
            <p>No pickup tasks assigned to you right now.</p>
            <div className="flex flex-wrap justify-center gap-3 text-xs font-medium">
              <Link href="/dispatch" className="text-[#134E32] hover:underline">
                View live dispatch
              </Link>
              <Link href="/login?tab=volunteer" className="text-[#48504B] hover:text-[#141715]">
                Register another volunteer
              </Link>
            </div>
          </div>
        ) : (
          tasks.map((task) => (
            <div key={task.id} className="space-y-5">
              <section className="border border-[#DCE0DD] bg-[#FFFFFF] space-y-3 rounded-xl p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-medium text-[#141917]">{task.food_name}</h2>
                  <StatusBadge status={task.status} />
                </div>

                <div className="space-y-1.5 text-sm text-[#141917]">
                  <div className="flex items-start gap-2">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#134E32]" strokeWidth={1.5} aria-hidden="true" />
                    <span>{task.pickup_address || task.pickup_area_hint}</span>
                  </div>
                  <div className="text-xs text-[#4A554E] tabular-nums">
                    {task.weight_kg} kg {task.diet_type}, use by {formatIST(task.use_by_at)}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#DCE0DD] pt-3">
                  {!["COMPLETED", "REJECTED", "REJECTED_AT_PICKUP", "DELIVERY_FAILED", "CANCELLED", "EXPIRED"].includes(task.status) ? (
                    <CountdownChip
                      targetIso={task.claim_deadline || task.pickup_deadline}
                      serverOffsetMs={serverOffsetMs}
                      label="Time left"
                    />
                  ) : (
                    <span className="text-xs text-[#4A554E]">Closed</span>
                  )}
                  <Link href={`/donations/${task.id}`} className="text-sm font-medium text-[#134E32] hover:text-[#0D3824]">
                    View details
                  </Link>
                </div>

                {(task.status === "CLAIMED" || task.status === "INSPECTION_PASSED") && (
                  <div className="grid gap-3 pt-1 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => markArrived(task.id)}
                      className="min-h-11 rounded-lg bg-[#134E32] px-4 text-sm font-semibold text-[#FFFFFF] hover:bg-[#0D3824]"
                    >
                      {task.active_claim?.arrived_at ? "Arrived" : "Mark arrival"}
                    </button>
                    <button
                      type="button"
                      onClick={() => shareLocation(task.id)}
                      className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-[#D8D4CC] bg-[#EFECE6] px-4 text-sm font-medium text-[#141917]"
                    >
                      <Navigation className="h-4 w-4 text-[#134E32]" strokeWidth={1.5} aria-hidden="true" />
                      Share live location
                    </button>
                  </div>
                )}

                {locStatus && <p className="text-xs text-[#4A554E]">{locStatus}</p>}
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
