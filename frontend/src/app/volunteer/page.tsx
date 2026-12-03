"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Check, Mail, MapPin, Navigation, ShieldCheck } from "lucide-react";
import { apiFetch, ApiError } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { formatIST } from "@/lib/format";
import type { DonationDto, PublicContactResponseDto } from "@/lib/types";
import { AppShell } from "@/components/app-shell";
import { VolunteerHandoverVerifyPanel } from "@/components/handover-panel";
import { InspectionForm } from "@/components/inspection-form";
import { CountdownChip, StatusBadge } from "@/components/status-badge";

export default function VolunteerTaskPage() {
  const { session, serverOffsetMs } = useAuth();
  const [tasks, setTasks] = useState<DonationDto[]>([]);
  const [locStatus, setLocStatus] = useState("");
  const [error, setError] = useState("");

  // Direct volunteer request to owner (ks19782008@gmail.com)
  const [reqSubject, setReqSubject] = useState("Volunteer Pickup Request");
  const [reqNote, setReqNote] = useState("");
  const [reqBusy, setReqBusy] = useState(false);
  const [reqResult, setReqResult] = useState<PublicContactResponseDto | null>(null);
  const [reqError, setReqError] = useState("");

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

  const sendOwnerVolunteerRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;
    setReqError("");
    setReqResult(null);
    setReqBusy(true);
    try {
      const res = await apiFetch<PublicContactResponseDto>("/api/v1/public/contact", {
        method: "POST",
        body: JSON.stringify({
          sender_name: session.user.full_name,
          sender_email: session.user.email,
          role_type: reqSubject,
          organization_name: session.organization.name,
          area_hint: session.organization.area_hint,
          message: reqNote,
        }),
      });
      setReqResult(res);
      setReqNote("");
    } catch (err) {
      setReqError(err instanceof ApiError ? err.message : "Failed to dispatch volunteer request.");
    } finally {
      setReqBusy(false);
    }
  };

  const activeTasks = tasks.filter(
    (t) => !["COMPLETED", "REJECTED", "REJECTED_AT_PICKUP", "DELIVERY_FAILED", "CANCELLED", "EXPIRED"].includes(t.status),
  ).length;

  return (
    <AppShell fullBleed onLiveRefresh={load}>
      <section className="w-full border-b border-white/10 bg-[#10281B] text-[#F4F6F4]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-end justify-between gap-6 px-6 py-9 lg:px-8">
          <div className="max-w-2xl space-y-2">
            <p className="font-num text-xs font-medium tracking-[0.04em] uppercase text-[#C4D6CC]">
              Field Verification & Handover Desk
            </p>
            <h1 className="font-display text-3xl font-medium leading-tight tracking-[-0.025em] text-white sm:text-4xl">
              Pickup tasks & physical check
            </h1>
            <p className="text-sm text-[#D8E3DC]">
              Arrive at the verified donor kitchen, log your 5-check sensory and temperature inspection, and verify the one-time handover code before shelter delivery.
            </p>
          </div>

          {session && (
            <dl className="flex flex-wrap gap-6 rounded-xl border border-white/15 bg-white/5 px-5 py-3.5 text-xs">
              <div>
                <dt className="text-[#BCE0CA]">Active assigned tasks</dt>
                <dd className="mt-0.5 font-num text-2xl font-medium text-[#E59F3E] tabular-nums">{activeTasks}</dd>
              </div>
              <div className="border-l border-white/15 pl-6">
                <dt className="text-[#BCE0CA]">NGO Hub</dt>
                <dd className="mt-1 font-medium text-white">{session.organization.name}</dd>
              </div>
            </dl>
          )}
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-6 py-8 lg:px-8">
        {error && (
          <p role="alert" className="mb-6 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]">
            {error}
          </p>
        )}

        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-8">
            {tasks.length === 0 ? (
              <div className="rounded-2xl border border-[#DCE0DD] bg-white p-10 text-center text-sm text-[#48504B] shadow-sm space-y-3">
                <p className="font-medium text-[#141715]">No pickup tasks assigned to you right now.</p>
                <p className="text-xs text-[#48504B]">
                  Coordinators assign claimed 5 km pickups directly here, or send an availability request to the owner desk.
                </p>
                <div className="flex flex-wrap justify-center gap-4 pt-2 text-xs font-medium">
                  <Link href="/dispatch" className="text-[#134E32] hover:underline">
                    View live dispatch →
                  </Link>
                  <Link href="/login?tab=volunteer" className="text-[#48504B] hover:text-[#141715]">
                    Register another volunteer
                  </Link>
                </div>
              </div>
            ) : (
              tasks.map((task) => (
                <div key={task.id} className="space-y-5 rounded-2xl border border-[#DCE0DD] bg-white p-6 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-display text-xl font-medium text-[#141715]">{task.food_name}</h2>
                    <StatusBadge status={task.status} />
                  </div>

                  <div className="space-y-1.5 text-sm text-[#141715]">
                    <div className="flex items-start gap-2">
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#134E32]" strokeWidth={1.75} aria-hidden="true" />
                      <span className="font-medium">{task.pickup_address || task.pickup_area_hint}</span>
                    </div>
                    <div className="text-xs text-[#48504B] font-num tabular-nums">
                      {task.weight_kg.toFixed(1)} kg {task.diet_type} · Use by {formatIST(task.use_by_at)}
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
                      <span className="text-xs text-[#48504B]">Closed</span>
                    )}
                    <Link href={`/donations/${task.id}`} className="text-sm font-medium text-[#134E32] hover:underline">
                      View batch details →
                    </Link>
                  </div>

                  {(task.status === "CLAIMED" || task.status === "INSPECTION_PASSED") && (
                    <div className="grid gap-3 pt-1 sm:grid-cols-2">
                      <button
                        type="button"
                        onClick={() => markArrived(task.id)}
                        className="min-h-11 rounded-lg bg-[#134E32] px-4 text-sm font-medium text-white hover:bg-[#0D3824]"
                      >
                        {task.active_claim?.arrived_at ? "Arrived" : "Mark arrival"}
                      </button>
                      <button
                        type="button"
                        onClick={() => shareLocation(task.id)}
                        className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-[#C4C9C5] bg-[#F4F5F4] px-4 text-sm font-medium text-[#141715] hover:border-[#134E32] hover:bg-white"
                      >
                        <Navigation className="h-4 w-4 text-[#134E32]" strokeWidth={1.75} aria-hidden="true" />
                        Share live location
                      </button>
                    </div>
                  )}

                  {locStatus && <p className="text-xs text-[#48504B]">{locStatus}</p>}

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

          <aside className="space-y-5 lg:col-span-4 lg:sticky lg:top-24">
            <div className="rounded-2xl border border-[#DCE0DD] bg-white p-6 shadow-sm space-y-3">
              <div className="flex items-center gap-2 text-sm font-medium text-[#134E32]">
                <ShieldCheck className="h-4 w-4" strokeWidth={1.75} />
                5-Point Inspection Rules
              </div>
              <ul className="space-y-2 text-xs leading-relaxed text-[#48504B]">
                <li className="flex items-start gap-2">
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#134E32]" strokeWidth={2} />
                  <span>Confirm sealed tamper-free packaging before accepting custody.</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#134E32]" strokeWidth={2} />
                  <span>Record verified scale weight (kg) and probe temperature (°C).</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#134E32]" strokeWidth={2} />
                  <span>If food shows sour odor or warm-danger temperature, reject at pickup cleanly.</span>
                </li>
              </ul>
            </div>

            <form
              onSubmit={sendOwnerVolunteerRequest}
              className="rounded-2xl border border-[#DCE0DD] bg-white p-6 shadow-sm space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-base font-medium text-[#141715]">
                  Send volunteer request to owner
                </h2>
                <a
                  href="mailto:ks19782008@gmail.com"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#134E32] hover:underline"
                >
                  <Mail className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Gmail
                </a>
              </div>
              <p className="text-xs text-[#48504B]">
                Shift requests, pickup route updates, and incident alerts go straight to{" "}
                <span className="font-medium text-[#141715]">ks19782008@gmail.com</span>.
              </p>

              <label className="block text-xs font-medium text-[#141715]">
                Request topic
                <select
                  value={reqSubject}
                  onChange={(e) => setReqSubject(e.target.value)}
                  className="mt-1 block h-10 w-full px-3 text-sm"
                >
                  <option value="Volunteer Pickup Request">Volunteer Pickup Request</option>
                  <option value="Shift Availability Update">Shift Availability Update</option>
                  <option value="Inspection / Escalation Alert">Inspection / Escalation Alert</option>
                </select>
              </label>

              <label className="block text-xs font-medium text-[#141715]">
                Message
                <textarea
                  rows={3}
                  required
                  value={reqNote}
                  onChange={(e) => setReqNote(e.target.value)}
                  placeholder="Share availability hours, batch request, or field escalation..."
                  className="mt-1 block w-full p-3 text-sm"
                />
              </label>

              {reqError && <p className="text-xs text-[#991B1B]">{reqError}</p>}
              {reqResult && (
                <div className="rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] p-3 text-xs text-[#14532D] space-y-1">
                  <p className="font-medium">Routed to {reqResult.recipient}.</p>
                  <a href={reqResult.mailto_url} className="inline-block font-semibold underline">
                    Open pre-filled email in Gmail →
                  </a>
                </div>
              )}

              <button
                type="submit"
                disabled={reqBusy || !session}
                className="min-h-10 w-full rounded-lg bg-[#134E32] px-4 text-xs font-medium text-white hover:bg-[#0D3824] disabled:opacity-50"
              >
                {reqBusy ? "Sending..." : "Send request to ks19782008@gmail.com"}
              </button>
            </form>
          </aside>
        </div>
      </div>
    </AppShell>
  );
}
