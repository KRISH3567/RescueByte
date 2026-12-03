"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Check, ClipboardCheck, Mail, MapPin, Navigation, ShieldCheck, Thermometer } from "lucide-react";
import { apiFetch, ApiError } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { formatIST } from "@/lib/format";
import type { DonationDto, PublicContactResponseDto } from "@/lib/types";
import { AppShell } from "@/components/app-shell";
import { VolunteerHandoverVerifyPanel } from "@/components/handover-panel";
import { InspectionForm } from "@/components/inspection-form";
import { PageBannerOverlay } from "@/components/PageBannerOverlay";
import { CountdownChip, StatusBadge } from "@/components/status-badge";

const FIELD_PROTOCOL_CARDS = [
  {
    num: "01",
    title: "Arrive & confirm GPS",
    body: "Tap Mark arrival on site and share a 24-hour auto-expiring location ping.",
  },
  {
    num: "02",
    title: "Run 5-check physical audit",
    body: "Verify visual clean trays, normal odor, sealed containers, diet label, and thermometer probe.",
  },
  {
    num: "03",
    title: "Verify single-use QR",
    body: "Donor generates a 5-minute 6-character code; scan QR or enter code to log custody.",
  },
] as const;

const SAFETY_THRESHOLDS = [
  { check: "Cold-stored trays", rule: "Probe <= 7.0 °C", outcome: "Eligible for direct pickup" },
  { check: "Hot-held containers", rule: "Coordinator clearance", outcome: "Hold until kitchen check" },
  { check: "Tamper / odor fault", rule: "Any sensory failure", outcome: "Block pickup immediately" },
  { check: "Handover custody token", rule: "5-minute expiry", outcome: "Single-use cryptographic hash" },
] as const;

export default function VolunteerTaskPage() {
  const { session, serverOffsetMs } = useAuth();
  const [tasks, setTasks] = useState<DonationDto[]>([]);
  const [locStatus, setLocStatus] = useState("");
  const [error, setError] = useState("");

  // "Be a Volunteer" direct application routed to owner (ks19782008@gmail.com)
  const [guestName, setGuestName] = useState("");
  const [guestEmail, setGuestEmail] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [guestZone, setGuestZone] = useState("");
  const [availability, setAvailability] = useState("Bike / Scooter · Evenings & Weekends");
  const [reqSubject, setReqSubject] = useState("Be a Volunteer — All Tasks (Pickup, Inspection & Delivery)");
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
    setReqError("");
    setReqResult(null);
    setReqBusy(true);
    try {
      const res = await apiFetch<PublicContactResponseDto>("/api/v1/public/contact", {
        method: "POST",
        body: JSON.stringify({
          sender_name: guestName.trim() || session?.user.full_name || "Volunteer Applicant",
          sender_email: guestEmail.trim() || session?.user.email || "ks19782008@gmail.com",
          role_type: reqSubject,
          organization_name: session ? session.organization.name : "Community Volunteer Applicant",
          area_hint: guestZone.trim() || session?.organization.area_hint || "5 km Pickup Zone",
          message: `Be a Volunteer Application | Phone: ${guestPhone.trim() || "Provided on call"} | Transport/Shift: ${availability} | Zone: ${guestZone.trim() || session?.organization.area_hint || "Local"} | Details: ${reqNote}`,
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
    <AppShell allowPublic fullBleed onLiveRefresh={load}>
      <PageBannerOverlay
        imageSrc="/images/food-inspection.webp"
        eyebrow="Field Verification & Handover Desk"
        title="Pickup tasks & physical check"
        subtitle="Explore volunteer inspection rules and apply freely. Sign in as an assigned volunteer when logging on-site arrival and 5-check verification."
        rightSlot={
          session ? (
            <dl className="flex flex-wrap gap-6 rounded-xl border border-white/15 bg-white/10 px-5 py-3.5 text-xs backdrop-blur-md">
              <div>
                <dt className="text-[#BCE0CA]">Active assigned tasks</dt>
                <dd className="mt-0.5 font-num text-2xl font-medium text-[#E59F3E] tabular-nums">{activeTasks}</dd>
              </div>
              <div className="border-l border-white/15 pl-6">
                <dt className="text-[#BCE0CA]">NGO Hub</dt>
                <dd className="mt-1 font-medium text-white">{session.organization.name}</dd>
                <dd className="mt-0.5 font-num text-xs text-[#C4D6CC]">{session.organization.area_hint}</dd>
              </div>
            </dl>
          ) : (
            <div className="flex flex-wrap items-center gap-2.5">
              <a
                href="#be-a-volunteer"
                className="inline-flex min-h-10 items-center rounded-lg bg-[#E59F3E] px-4 text-xs font-semibold text-[#111A15] hover:bg-[#EDA94C]"
              >
                Be a Volunteer — Apply Now
              </a>
              <Link
                href="/login?tab=volunteer&next=/volunteer"
                className="inline-flex min-h-10 items-center rounded-lg border border-white/25 bg-white/10 px-3.5 text-xs font-medium text-white hover:bg-white/20"
              >
                Volunteer sign in
              </Link>
            </div>
          )
        }
      />

      <div className="mx-auto max-w-7xl px-6 py-8 lg:px-8">
        {error && (
          <p role="alert" className="mb-6 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]">
            {error}
          </p>
        )}

        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-8">
            {tasks.length === 0 ? (
              <div className="space-y-6">
                <div className="relative overflow-hidden rounded-2xl border border-[#DCE0DD] bg-[#10281B] text-white shadow-sm">
                  <img
                    src="/images/food-inspection.webp"
                    alt="Food safety volunteer testing sealed stainless steel trays with digital probe thermometer"
                    className="h-60 w-full object-cover object-top opacity-45"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0D2016] via-[#0D2016]/60 to-transparent"
                  />
                  <div className="absolute inset-x-0 bottom-0 p-6 flex flex-wrap items-end justify-between gap-4">
                    <div className="max-w-lg space-y-1.5">
                      <span className="inline-block rounded-md border border-white/20 bg-white/10 px-2.5 py-0.5 font-num text-xs font-medium text-[#BCE0CA] backdrop-blur-md">
                        Field Audit Standby · {session?.organization.name || "Verified Volunteer Network"}
                      </span>
                      <h2 className="font-display text-2xl font-medium text-white">
                        Ready for 5 km pickup assignment
                      </h2>
                      <p className="text-xs leading-relaxed text-[#DCE5DF]">
                        When an NGO coordinator claims a verified surplus batch and assigns a volunteer, the pickup route, arrival confirmation, and 5-check audit form run here live.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Link
                        href="/dispatch"
                        className="inline-flex min-h-10 items-center rounded-lg bg-[#E59F3E] px-4 text-xs font-semibold text-[#111A15] hover:bg-[#EDA94C]"
                      >
                        Open Live Dispatch →
                      </Link>
                      <Link
                        href="/donate"
                        className="inline-flex min-h-10 items-center rounded-lg border border-white/25 bg-white/10 px-3.5 text-xs font-medium text-white hover:bg-white/20"
                      >
                        Donate Food
                      </Link>
                    </div>
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-3">
                  {FIELD_PROTOCOL_CARDS.map((card) => (
                    <div key={card.num} className="rounded-xl border border-[#DCE0DD] bg-white p-5 shadow-sm space-y-2">
                      <div className="font-num text-xs font-semibold text-[#134E32] tabular-nums">{card.num}</div>
                      <h3 className="font-display text-base font-medium text-[#141715]">{card.title}</h3>
                      <p className="text-xs leading-relaxed text-[#48504B]">{card.body}</p>
                    </div>
                  ))}
                </div>

                <div className="overflow-hidden rounded-2xl border border-[#DCE0DD] bg-white shadow-sm">
                  <div className="flex items-center justify-between border-b border-[#DCE0DD] px-5 py-3.5 text-sm">
                    <span className="flex items-center gap-2 font-medium text-[#141715]">
                      <Thermometer className="h-4 w-4 text-[#134E32]" strokeWidth={1.75} />
                      On-Site Sensory &amp; Thermal Thresholds
                    </span>
                    <span className="font-num text-xs text-[#6A726D]">Mandatory Checklist Reference</span>
                  </div>
                  <div className="divide-y divide-[#DCE0DD]">
                    {SAFETY_THRESHOLDS.map((item) => (
                      <div key={item.check} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-xs">
                        <span className="font-medium text-[#141715]">{item.check}</span>
                        <span className="font-num text-[#134E32] tabular-nums">{item.rule}</span>
                        <span className="text-[#48504B]">{item.outcome}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-2xl border border-[#DCE0DD] bg-white p-6 shadow-sm space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCE0DD] pb-3">
                    <div>
                      <h3 className="font-display text-base font-medium text-[#141715]">
                        Volunteer Field Readiness Kit &amp; Shift Guide
                      </h3>
                      <p className="mt-0.5 text-xs text-[#48504B]">
                        Essential items and live custody checkpoints every RescueByte field volunteer follows on dispatch.
                      </p>
                    </div>
                    <Link href="/#ngo-network" className="text-xs font-medium text-[#134E32] hover:underline">
                      Contact partner NGOs →
                    </Link>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-3 text-xs">
                    <div className="border-l-2 border-[#134E32] pl-3.5 space-y-1">
                      <div className="font-semibold text-[#141715]">1. Carry Thermal Probe &amp; Insulated Crate</div>
                      <p className="leading-relaxed text-[#48504B]">
                        Verify chilled batches read &le; 5.0 °C (max 7.0 °C) and hot batches arrive &ge; 60.0 °C before leaving kitchen.
                      </p>
                    </div>
                    <div className="border-l-2 border-[#E59F3E] pl-3.5 space-y-1">
                      <div className="font-semibold text-[#141715]">2. Photograph Batch &amp; Weigh Scales</div>
                      <p className="leading-relaxed text-[#48504B]">
                        Take clear open-top container proof so the NGO coordinator sees exact scale weights prior to arrival.
                      </p>
                    </div>
                    <div className="border-l-2 border-[#134E32] pl-3.5 space-y-1">
                      <div className="font-semibold text-[#141715]">3. Collect 6-Char Single-Use Handover OTP</div>
                      <p className="leading-relaxed text-[#48504B]">
                        Enter the donor&apos;s 5-minute cryptographic handover code on-site to lock custody and start NGO delivery timer.
                      </p>
                    </div>
                  </div>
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
              <div className="flex items-center gap-2 font-display text-base font-medium text-[#141715]">
                <ShieldCheck className="h-4 w-4 text-[#134E32]" strokeWidth={1.75} />
                5-Point Inspection Rules
              </div>
              <ul className="space-y-2.5 text-xs leading-relaxed text-[#48504B]">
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
              id="be-a-volunteer"
              onSubmit={sendOwnerVolunteerRequest}
              className="rounded-2xl border border-[#134E32]/25 bg-white p-6 shadow-sm space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-1.5 font-display text-lg font-medium text-[#141715]">
                  <ClipboardCheck className="h-4 w-4 text-[#134E32]" strokeWidth={1.75} />
                  Be a Volunteer (Apply Directly)
                </h2>
                <a
                  href="mailto:ks19782008@gmail.com?subject=Be%20a%20Volunteer%20-%20RescueByte"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#134E32] hover:underline"
                >
                  <Mail className="h-3.5 w-3.5" strokeWidth={1.75} />
                  Gmail
                </a>
              </div>
              <p className="text-xs text-[#48504B]">
                Volunteers can handle pickups, food checks, emergency dispatches, and child meal deliveries. Every application emails{" "}
                <span className="font-semibold text-[#141715]">ks19782008@gmail.com</span> directly.
              </p>

              <div className="grid gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  required={!session}
                  value={guestName || session?.user.full_name || ""}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder="Full name *"
                  aria-label="Volunteer full name"
                  className="h-10 px-3 text-xs"
                />
                <input
                  type="email"
                  required={!session}
                  value={guestEmail || session?.user.email || ""}
                  onChange={(e) => setGuestEmail(e.target.value)}
                  placeholder="Email address *"
                  aria-label="Volunteer email address"
                  className="h-10 px-3 text-xs"
                />
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                <input
                  type="tel"
                  required
                  value={guestPhone}
                  onChange={(e) => setGuestPhone(e.target.value)}
                  placeholder="Phone / WhatsApp *"
                  aria-label="Volunteer phone number"
                  className="h-10 px-3 text-xs"
                />
                <input
                  type="text"
                  required
                  value={guestZone}
                  onChange={(e) => setGuestZone(e.target.value)}
                  placeholder="Neighborhood / 5 km zone *"
                  aria-label="Volunteer neighborhood zone"
                  className="h-10 px-3 text-xs"
                />
              </div>

              <label className="block text-xs font-medium text-[#141715]">
                How you want to help
                <select
                  value={reqSubject}
                  onChange={(e) => setReqSubject(e.target.value)}
                  className="mt-1 block h-10 w-full px-3 text-sm"
                >
                  <option value="Be a Volunteer — All Tasks (Pickup, Inspection & Delivery)">Be a Volunteer — Anything Needed (All Tasks)</option>
                  <option value="Be a Volunteer — Food Pickup & 5-Check Inspection">Food Pickup &amp; 5-Check Safety Audit</option>
                  <option value="Be a Volunteer — Child Meal Distribution Support">Low-Cost Child Meal Distribution</option>
                  <option value="Volunteer Pickup Request">Active Pickup Route / Escalation</option>
                </select>
              </label>

              <label className="block text-xs font-medium text-[#141715]">
                Transport &amp; availability
                <input
                  type="text"
                  value={availability}
                  onChange={(e) => setAvailability(e.target.value)}
                  placeholder="e.g. Two-wheeler · Evenings 6–10 PM"
                  className="mt-1 block h-10 w-full px-3 text-xs"
                />
              </label>

              <label className="block text-xs font-medium text-[#141715]">
                Skills, notes or shift preference
                <textarea
                  rows={3}
                  required
                  value={reqNote}
                  onChange={(e) => setReqNote(e.target.value)}
                  placeholder="Tell us what volunteer work you want to take up and when you are available..."
                  className="mt-1 block w-full p-3 text-sm"
                />
              </label>

              {reqError && <p className="text-xs text-[#991B1B]">{reqError}</p>}
              {reqResult && (
                <div className="rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] p-3 text-xs text-[#14532D] space-y-1">
                  <p className="font-medium">Application emailed to {reqResult.recipient}.</p>
                  <a href={reqResult.mailto_url} className="inline-block font-semibold underline">
                    Open pre-filled application in Gmail →
                  </a>
                </div>
              )}

              <button
                type="submit"
                disabled={reqBusy}
                className="min-h-11 w-full rounded-lg bg-[#134E32] px-4 text-xs font-semibold text-white hover:bg-[#0D3824] disabled:opacity-50"
              >
                {reqBusy ? "Sending application..." : "Submit Be a Volunteer Form (Emails ks19782008@gmail.com)"}
              </button>
            </form>
          </aside>
        </div>
      </div>
    </AppShell>
  );
}
