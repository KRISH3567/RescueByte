"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Mail,
  MapPin,
  ShieldCheck,
  Utensils,
} from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { formatIST, SUPPORT_EMAIL } from "@/lib/format";
import {
  clearPendingPhoto,
  loadPendingPhoto,
  pendingPhotoToFile,
} from "@/lib/pending-photo";
import type {
  DashboardSummaryDto,
  DonationDto,
  PublicContactResponseDto,
  PublicListingDto,
  PublicNgoOptionDto,
  PublicOverviewDto,
  PublicPhotoCheckDto,
} from "@/lib/types";
import { AppShell } from "@/components/app-shell";
import { InspectionRateCharts } from "@/components/InspectionRateCharts";
import { PhotoScanUpload } from "@/components/PhotoScanUpload";
import { CountdownChip, StatusBadge } from "@/components/status-badge";

const CORE_POINTS = [
  "Small businesses & kitchens can donate free or sell surplus at low cost",
  "Google Gemini Vision screens photos for freshness or spoilage before listing",
  "NGOs buy/claim within 5 km and distribute affordable meals to children",
  "Who profits: small shops, hotels, markets, bakeries & shelters all win",
] as const;

const RESCUE_HOOK_STEPS = [
  {
    num: "01",
    label: "Photo Verification",
    badge: "AI Snap",
    note: "Gemini AI vets freshness & spoilage first",
    image: "/images/step-photo-verify.webp",
    alt: "Kitchen seller photographing fresh sealed meal trays and loaves on a smartphone",
  },
  {
    num: "02",
    label: "Direct 5/5 On-Site Audit",
    badge: "5-Point Check",
    note: "Cold ≤ 5.0 °C / Hot ≥ 60.0 °C & OTP at pickup",
    image: "/images/food-inspection.webp",
    alt: "Collecting NGO staff inspecting sealed stainless food trays with a digital probe thermometer",
  },
  {
    num: "03",
    label: "Delivered to Needed",
    badge: "Within 5 km",
    note: "Safe low-cost meals reach children & shelters",
    image: "/images/step-delivered-meals.webp",
    alt: "Nutritious meal bowls served safely to smiling children at a community dining table",
  },
] as const;

const BUSINESS_MODEL_PILLARS = [
  {
    step: "01 · SMALL BUSINESSES & MARKETERS",
    title: "Recover cost instead of dumping surplus",
    body: "Bakeries, shops, and caterers that cannot donate free list safe excess at a subsidized low price to recoup ingredients.",
  },
  {
    step: "02 · VERIFIED NGOs WITHIN 5 KM",
    title: "Stretch shelter budgets 3× further",
    body: "NGOs buy Gemini-screened, 5-point inspected meals at wholesale low cost instead of paying full retail prices.",
  },
  {
    step: "03 · CHILDREN & COMMUNITIES",
    title: "Safe, affordable or free daily meals",
    body: "Verified surplus reaches local shelters and child meal drives in under an hour with single-use OTP custody.",
  },
] as const;

const QUICK_ACTION_TILES = [
  {
    href: "/donate",
    tag: "01 · DONATE OR SELL LOW-COST",
    title: "List Surplus Food",
    desc: "Donate free or set a low-cost fair price for NGOs; AI checks freshness first.",
    cta: "Open Form →",
  },
  {
    href: "/login?tab=receiver",
    tag: "02 · FOR RECEIVERS & BUYERS",
    title: "NGOs & Walk-In Buyers",
    desc: "Claim bulk trays (<5 km) or walk-in micro slots (≤3 kg/day) with 0%–40% escrow.",
    cta: "Open Portal →",
  },
  {
    href: "/dispatch",
    tag: "03 · FOR NGO BUYERS",
    title: "NGO Live Feed",
    desc: "Browse nearby food within 5 km, claim free or approve fair price for kids.",
    cta: "See Food Map →",
  },
  {
    href: "/reports",
    tag: "04 · TRUST & STATS",
    title: "Pass / Fail Score",
    desc: "View Pass vs. Fail safety graphs, meals served, and daily rescue totals.",
    cta: "View Graphs →",
  },
] as const;

const SAMPLE_PREVIEW_BATCHES = [
  {
    id: "preview-1",
    food_name: "Steamed Basmati Rice & Dal Trays",
    weight_kg: 15.0,
    diet_type: "vegetarian · Prepared hot kitchen batch",
    area: "Ashok Nagar → Asha Community Kitchen",
    stageLabel: "In Transit · Passed 5/5 Field Checks",
    whatItIs: "Cooked kitchen surplus packed in foil-sealed stainless gastronorm pans (probe checked at 64 °C; waiting for NGO handover OTP).",
    progressPct: 75,
    status: "INSPECTION_PASSED",
    etaLabel: "ETA 14 min",
  },
  {
    id: "preview-2",
    food_name: "Artisan Whole-Wheat Loaves & Rolls",
    weight_kg: 12.5,
    diet_type: "vegan · Packaged bakery surplus",
    area: "Residency Rd → Navjeevan Shelter Trust",
    stageLabel: "Claimed inside 5 km · Verified NGO En Route",
    whatItIs: "Unsold same-day sealed bakery bread crates reserved inside the 5 km pickup radius; collecting NGO staff en route for 5/5 audit.",
    progressPct: 50,
    status: "CLAIMED",
    etaLabel: "ETA 18 min",
  },
  {
    id: "preview-3",
    food_name: "Chilled Veg Pulao Catering Boxes",
    weight_kg: 22.0,
    diet_type: "vegetarian · Chilled event trays",
    area: "Indiranagar → Asha Community Kitchen",
    stageLabel: "Handover Verified · 55 meals logged",
    whatItIs: "Unused corporate event meal trays chilled at 4.2 °C, scanned via AI intake, inspected on site, and verified delivered by OTP.",
    progressPct: 100,
    status: "COMPLETED",
    etaLabel: "Delivered",
  },
] as const;

function statusProgressPct(status: string): number {
  switch (status) {
    case "COMPLETED":
      return 100;
    case "PICKED_UP":
      return 90;
    case "INSPECTION_PASSED":
      return 75;
    case "CLAIMED":
      return 50;
    case "AVAILABLE":
      return 25;
    default:
      return 15;
  }
}

const PROTOCOL_STEPS = [
  { num: "01", title: "Take a photo", body: "AI checks if food looks fresh and edible." },
  { num: "02", title: "Add details & share", body: "Enter food, kg weight, expiry, and sign in to post." },
  { num: "03", title: "NGO & walk-in claim", body: "Bulk NGO (<5 km) or walk-in slots (0%–40% escrow hold)." },
  { num: "04", title: "Deliver & feed children", body: "1-time code confirms safe low-cost distribution." },
] as const;

export default function OverviewPage() {
  const { session, loading: authLoading, serverOffsetMs } = useAuth();
  const router = useRouter();
  const hookScrollRef = useRef<HTMLDivElement | null>(null);
  const [activeHookStep, setActiveHookStep] = useState(0);

  const scrollToHookStep = (idx: number) => {
    const clamped = Math.min(RESCUE_HOOK_STEPS.length - 1, Math.max(0, idx));
    setActiveHookStep(clamped);
    const track = hookScrollRef.current;
    if (!track) return;
    const maxScroll = track.scrollWidth - track.clientWidth;
    if (maxScroll <= 0) return;
    const targetLeft = (clamped / (RESCUE_HOOK_STEPS.length - 1)) * maxScroll;
    track.scrollTo({ left: targetLeft, behavior: "smooth" });
  };

  const [donations, setDonations] = useState<DonationDto[]>([]);
  const [publicOverview, setPublicOverview] = useState<PublicOverviewDto | null>(null);
  const [summary, setSummary] = useState<DashboardSummaryDto | null>(null);
  const [ngos, setNgos] = useState<PublicNgoOptionDto[]>([]);
  const [error, setError] = useState("");

  const [stagedFile, setStagedFile] = useState<File | null>(null);
  const [stagedPreview, setStagedPreview] = useState<string | null>(null);
  const [publicScanResult, setPublicScanResult] = useState<PublicPhotoCheckDto | null>(null);
  const [selectedDraftId, setSelectedDraftId] = useState<string>("");
  const [contactOpen, setContactOpen] = useState(false);
  const [inqName, setInqName] = useState("");
  const [inqEmail, setInqEmail] = useState("");
  const [inqType, setInqType] = useState("NGO Partnership Request");
  const [inqMsg, setInqMsg] = useState("");
  const [inqWebsite, setInqWebsite] = useState("");
  const [inqBusy, setInqBusy] = useState(false);
  const [inqResult, setInqResult] = useState<PublicContactResponseDto | null>(null);
  const [inqError, setInqError] = useState("");

  const sendInquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    setInqError("");
    setInqResult(null);
    setInqBusy(true);
    try {
      const res = await apiFetch<PublicContactResponseDto>("/api/v1/public/contact", {
        method: "POST",
        body: JSON.stringify({
          sender_name: inqName,
          sender_email: inqEmail,
          role_type: inqType,
          message: inqMsg,
          website: inqWebsite,
        }),
      });
      setInqResult(res);
      setInqMsg("");
    } catch {
      setInqError(`Could not submit inquiry. Please email ${SUPPORT_EMAIL} directly.`);
    } finally {
      setInqBusy(false);
    }
  };

  useEffect(() => {
    const existing = loadPendingPhoto();
    if (existing) {
      try {
        setStagedFile(pendingPhotoToFile(existing));
        setStagedPreview(existing.dataUrl);
        if (existing.scanResult) {
          setPublicScanResult(existing.scanResult);
        }
      } catch {
        // ignore invalid staged payload
      }
    }
  }, []);

  const loadData = useCallback(async () => {
    if (authLoading) return;
    try {
      const pub = await apiFetch<PublicOverviewDto>("/api/v1/public/overview");
      setNgos(pub.verified_ngos || []);
      if (session) {
        const [dList, sum] = await Promise.all([
          apiFetch<DonationDto[]>("/api/v1/donations"),
          apiFetch<DashboardSummaryDto>("/api/v1/dashboard/summary"),
        ]);
        setDonations(dList);
        setSummary(sum);
        setPublicOverview(null);
      } else {
        setPublicOverview(pub);
        setSummary(pub.summary);
        setDonations([]);
      }
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load dispatch ledger.");
    }
  }, [authLoading, session]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const attachableDonations =
    session?.user.role === "DONOR"
      ? donations.filter(
          (d) =>
            d.donor_org_id === session.organization.id &&
            !d.facts_locked_at &&
            !["CANCELLED", "EXPIRED", "REJECTED", "COMPLETED"].includes(d.status),
        )
      : [];

  const targetAttachId = selectedDraftId ? Number(selectedDraftId) : null;
  const publicListings: PublicListingDto[] = publicOverview?.available_listings || [];

  const activeCount = session
    ? donations.filter((d) =>
        ["PENDING_REVIEW", "AVAILABLE", "CLAIMED", "INSPECTION_PASSED", "PICKED_UP"].includes(d.status),
      ).length
    : publicListings.length;

  return (
    <AppShell allowPublic fullBleed onLiveRefresh={loadData}>
      {/* 1. Architectural Hero & Unified Editorial Photo Check */}
      <section className="relative w-full overflow-hidden bg-[#0E2218] text-[#F4F6F4]">
        <img
          src="/images/backdrop-kitchen.webp"
          alt=""
          aria-hidden="true"
          className="absolute inset-0 h-full w-full object-cover object-center opacity-30"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "linear-gradient(100deg, rgba(11, 29, 20, 0.96) 0%, rgba(14, 38, 26, 0.90) 58%, rgba(12, 32, 22, 0.84) 100%)",
          }}
        />

        <div className="relative mx-auto grid max-w-7xl grid-cols-1 items-center gap-10 px-6 py-10 lg:grid-cols-12 lg:px-8 lg:py-14">
          <div className="space-y-5 lg:col-span-6">
            <p className="font-num text-xs font-medium tracking-[0.04em] uppercase text-[#C4D6CC]">
              Gemini AI Food Market &amp; 5 km Rescue
            </p>
            <h1 className="font-display text-3xl font-medium leading-[1.06] tracking-[-0.03em] text-white sm:text-[44px]">
              Don&apos;t waste the food — sell low-cost or give to NGOs{" "}
              <span className="text-[#E59F3E]">who feed children.</span>
            </h1>
            <p className="max-w-xl text-[15px] leading-relaxed text-[#D8E3DC]">
              Small businesses and kitchens can donate free or sell safe surplus at low cost. NGOs verify with Google Gemini AI and serve children within 5 km.
            </p>

            <ul className="space-y-2 border-l border-white/15 pl-4 text-sm text-[#EAF1EC]">
              {CORE_POINTS.map((pt) => (
                <li key={pt} className="flex items-center gap-2.5">
                  <Check className="h-4 w-4 shrink-0 text-[#E59F3E]" strokeWidth={1.75} aria-hidden="true" />
                  <span>{pt}</span>
                </li>
              ))}
            </ul>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link
                href="/donate"
                className="inline-flex min-h-11 items-center rounded-lg bg-[#E59F3E] px-5 py-2.5 text-sm font-semibold text-[#111A15] hover:bg-[#EDA94C]"
              >
                Donate surplus food
              </Link>
              <Link
                href="/dispatch"
                className="inline-flex min-h-11 items-center rounded-lg border border-white/25 bg-white/5 px-4 py-2.5 text-sm font-medium text-white hover:border-white/50 hover:bg-white/10"
              >
                Explore Live Feed
              </Link>
              <a
                href="#ngo-network"
                className="inline-flex min-h-11 items-center gap-1.5 px-2.5 py-2 text-sm font-medium text-[#D8E3DC] hover:text-white"
              >
                Contact NGOs
                <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </a>
            </div>
          </div>

          <div id="photo-intake" className="space-y-3 lg:col-span-6">
            {attachableDonations.length > 0 && (
              <label className="block text-xs font-medium text-[#DCE5DF]">
                Attach photo to open batch
                <select
                  value={selectedDraftId}
                  onChange={(e) => setSelectedDraftId(e.target.value)}
                  className="mt-1 block h-10 w-full bg-white px-3 text-sm text-[#141715]"
                >
                  <option value="">Free photo scan / new donation draft</option>
                  {attachableDonations.map((d) => (
                    <option key={d.id} value={String(d.id)}>
                      {d.food_name} (Batch {d.id})
                    </option>
                  ))}
                </select>
              </label>
            )}

            <PhotoScanUpload
              file={stagedFile}
              previewUrl={stagedPreview}
              onSelectFile={(f, url) => {
                setStagedFile(f);
                setStagedPreview(url);
                setPublicScanResult(null);
              }}
              donationId={targetAttachId}
              onAttachedToDonation={() => void loadData()}
              persistToSession={!targetAttachId}
              enablePublicScan={!targetAttachId}
              initialPublicScan={publicScanResult}
              onPublicScanResult={setPublicScanResult}
              framed="editorial"
              headerImage={{
                src: "/images/backdrop-harvest.webp",
                alt: "Fresh bread loaves, crisp greens, and orchard fruit shared with local NGOs",
                caption: "Upload photo → Enter to get Gemini AI report → Safe food unlocks Donate / Sell",
              }}
              title="Photo intake & free food scan"
              subtitle="Step 1: Upload or capture any food photo. Step 2: Click Enter to view the full Gemini AI safety report before choosing Donate or Sell."
            />

            {stagedPreview && !targetAttachId && publicScanResult && (
              publicScanResult.visible_concern_flags.length > 0 ? (
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5"
                >
                  <span className="text-xs font-medium text-[#991B1B]">
                    Blocked by AI check — spoilage or defects found. Remove photo and scan fresh edible food to continue.
                  </span>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#BBF7D0] bg-[#ECFDF3] px-4 py-2.5">
                  <span className="text-xs font-medium text-[#14532D]">
                    Report passed — continue to Donate / Sell this food?
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setStagedFile(null);
                        setStagedPreview(null);
                        setPublicScanResult(null);
                        clearPendingPhoto();
                      }}
                      className="inline-flex min-h-9 items-center rounded-lg border border-[#A7F3D0] bg-white px-3 text-xs font-medium text-[#14532D] hover:bg-[#F4F5F4]"
                    >
                      No, scan another
                    </button>
                    <button
                      type="button"
                      onClick={() => router.push("/donate")}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#16462F] px-3.5 text-xs font-medium text-white hover:bg-[#103423]"
                    >
                      {session ? "Yes, Donate & proof" : "Yes, Continue to Donate / Sell"}
                      <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </button>
                  </div>
                </div>
              )
            )}
          </div>
        </div>
      </section>

      {/* 3. Pictorial Horizontal-Scroll Rescue Flow & Fair-Price Hook */}
      <section className="w-full border-b border-[#D2DAD5] bg-gradient-to-b from-[#EFF5F1] via-[#F9FBFA] to-white">
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-8 px-6 py-9 lg:grid-cols-12 lg:px-8">
          <div className="space-y-3 lg:col-span-5">
            <div className="inline-flex flex-wrap items-center gap-2 rounded-full border border-[#134E32]/20 bg-[#134E32]/10 px-3 py-1 font-num text-xs font-semibold uppercase tracking-[0.04em] text-[#134E32]">
              <span>Fair-Price Circular Hook</span>
              <span aria-hidden="true">·</span>
              <span>{ngos.length || 2} NGO Hubs Online</span>
            </div>
            <h2 className="font-display text-2xl font-bold leading-snug tracking-tight text-[#141715] sm:text-[28px]">
              Sell surplus low-cost or donate free — <span className="text-[#134E32]">recover 35–45% value</span> instead of dumping food.
            </h2>
            <p className="max-w-[46ch] text-xs leading-relaxed text-[#48504B]">
              Verified kitchens recover cost while NGOs serve AI-checked meals at low cost ({summary ? `${summary.rescued_weight_kg.toFixed(1)} kg rescued · ${activeCount} live · ${summary.inspection_pass_rate !== null ? `${(summary.inspection_pass_rate * 100).toFixed(0)}% pass` : "5/5 rule"}` : `${activeCount} live · 5/5 rule`}).
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-0.5 font-num text-xs font-medium text-[#141715]">
              <span className="rounded-lg border border-[#DCE0DD] bg-white px-2.5 py-1 shadow-xs">
                35–45% Seller Cost Recovery
              </span>
              <span className="rounded-lg border border-[#DCE0DD] bg-white px-2.5 py-1 shadow-xs">
                3× NGO Meal Reach (&le; 5 km)
              </span>
            </div>
          </div>

          <div className="space-y-3 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Jump to rescue flow step">
                {RESCUE_HOOK_STEPS.map((step, idx) => {
                  const isActive = activeHookStep === idx;
                  return (
                    <button
                      key={step.num}
                      type="button"
                      onClick={() => scrollToHookStep(idx)}
                      className={`inline-flex min-h-8 items-center gap-1.5 rounded-xl border px-3 py-1 text-[11px] font-semibold transition-all ${
                        isActive
                          ? "border-[#134E32] bg-[#134E32] text-white shadow-sm"
                          : "border-[#D5DDD8] bg-white text-[#48504B] hover:border-[#134E32]/45 hover:text-[#141715]"
                      }`}
                    >
                      <span className={`font-num tabular-nums ${isActive ? "text-[#E59F3E]" : "text-[#9A4316]"}`}>{step.num}</span>
                      <span>{step.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label="Scroll steps left"
                  onClick={() => scrollToHookStep(activeHookStep - 1)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-[#D5DDD8] bg-white text-[#141715] shadow-xs transition-colors hover:border-[#134E32] hover:bg-[#134E32] hover:text-white"
                >
                  <ChevronLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="Scroll steps right"
                  onClick={() => scrollToHookStep(activeHookStep + 1)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-[#D5DDD8] bg-white text-[#141715] shadow-xs transition-colors hover:border-[#134E32] hover:bg-[#134E32] hover:text-white"
                >
                  <ChevronRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </button>
              </div>
            </div>

            <div
              ref={hookScrollRef}
              onScroll={(e) => {
                const el = e.currentTarget;
                const maxScroll = el.scrollWidth - el.clientWidth;
                if (maxScroll <= 4) return;
                const idx = Math.min(
                  RESCUE_HOOK_STEPS.length - 1,
                  Math.max(0, Math.round((el.scrollLeft / maxScroll) * (RESCUE_HOOK_STEPS.length - 1))),
                );
                if (idx !== activeHookStep) setActiveHookStep(idx);
              }}
              className="flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth px-2.5 pb-2 scroll-px-2.5"
            >
              {RESCUE_HOOK_STEPS.map((step, idx) => {
                const StepIcon = idx === 0 ? Camera : idx === 1 ? ShieldCheck : Utensils;
                const isActive = activeHookStep === idx;
                return (
                  <article
                    key={step.num}
                    className={`w-[248px] shrink-0 snap-start overflow-hidden rounded-2xl border bg-white transition-all ${
                      isActive
                        ? "border-[#134E32] shadow-[0_12px_26px_-10px_rgba(19,78,50,0.22)]"
                        : "border-[#D5DDD8] shadow-sm hover:border-[#134E32]/45"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => scrollToHookStep(idx)}
                      className="group block w-full text-left"
                    >
                      <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#0E2218]">
                        <img
                          src={step.image}
                          alt={step.alt}
                          className="h-full w-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-black/65 via-black/25 to-transparent"
                        />
                        <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 rounded-full bg-[#0E2218]/90 px-2.5 py-0.5 font-num text-[11px] font-bold text-[#E59F3E] tabular-nums backdrop-blur-xs">
                          <StepIcon className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
                          {step.num}
                        </span>
                        <span className="absolute right-2.5 bottom-2 font-num text-[11px] font-semibold tracking-[0.04em] uppercase text-white">
                          {step.badge}
                        </span>
                      </div>

                      <div className={`border-t-2 px-4 py-3 ${isActive ? "border-t-[#134E32]" : "border-t-[#E2E8E4]"}`}>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-[#141715]">{step.label}</span>
                          {idx < RESCUE_HOOK_STEPS.length - 1 && (
                            <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#134E32] transition-transform group-hover:translate-x-0.5" strokeWidth={1.75} aria-hidden="true" />
                          )}
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-[#48504B]">{step.note}</p>
                      </div>
                    </button>
                  </article>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-4 px-2.5">
              <div className="h-1 flex-1 overflow-hidden rounded-full bg-[#DCE4DF]" aria-hidden="true">
                <div
                  className="h-full rounded-full bg-[#134E32] transition-all duration-300"
                  style={{ width: `${((activeHookStep + 1) / RESCUE_HOOK_STEPS.length) * 100}%` }}
                />
              </div>
              <span className="font-num text-[11px] font-semibold text-[#48504B] tabular-nums">
                Step 0{activeHookStep + 1} / 0{RESCUE_HOOK_STEPS.length} · Scroll &rarr;
              </span>
            </div>
          </div>
        </div>
      </section>

      <InspectionRateCharts summary={summary} />

      {/* Circular Business Model & 4-Tile Quick Action Explorer */}
      <section aria-label="Circular Business Model and Quick Actions" className="mx-auto max-w-7xl space-y-6 px-6 pb-2 lg:px-8">
        <div className="rounded-2xl border border-[#DCE0DD] bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#DCE0DD] pb-3">
            <div>
              <p className="font-num text-xs font-semibold uppercase tracking-[0.04em] text-[#134E32]">
                Why Use RescueByte · Circular Food Economy
              </p>
              <h2 className="mt-0.5 font-display text-xl font-medium text-[#141715]">
                Stop food waste loss — turn unsold inventory into affordable meals
              </h2>
            </div>
            <Link href="/donate" className="text-xs font-semibold text-[#134E32] hover:underline">
              List surplus free or low-cost →
            </Link>
          </div>
          <p className="mt-3 max-w-[56ch] text-xs leading-relaxed text-[#48504B]">
            <strong>Why use RescueByte:</strong> Small food businesses avoid waste losses by selling edible surplus at low cost (or donating free), while NGOs buy Gemini-vetted meals 3× cheaper to feed children within 5 km.
          </p>
          <div className="mt-5 grid gap-5 md:grid-cols-3">
            {BUSINESS_MODEL_PILLARS.map((pillar) => (
              <div key={pillar.step} className="border-l-2 border-[#134E32] pl-4 space-y-1">
                <div className="font-num text-xs font-semibold text-[#134E32]">{pillar.step}</div>
                <div className="text-sm font-semibold text-[#141715]">{pillar.title}</div>
                <p className="max-w-[42ch] text-xs leading-relaxed text-[#48504B]">{pillar.body}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {QUICK_ACTION_TILES.map((tile) => (
            <Link
              key={tile.href}
              href={tile.href}
              className="group flex flex-col justify-between rounded-2xl border border-[#DCE0DD] bg-white p-5 shadow-sm transition-colors hover:border-[#134E32]"
            >
              <div className="space-y-1.5">
                <span className="font-num text-xs font-semibold uppercase tracking-[0.04em] text-[#134E32]">
                  {tile.tag}
                </span>
                <h2 className="font-display text-lg font-medium text-[#141715] group-hover:text-[#134E32]">
                  {tile.title}
                </h2>
                <p className="text-xs leading-relaxed text-[#48504B]">{tile.desc}</p>
              </div>
              <span className="mt-4 inline-flex items-center text-xs font-semibold text-[#134E32]">
                {tile.cta}
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* 4. Batches Ledger + Verified NGO Network & Contact Section */}
      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-10 px-6 py-12 lg:grid-cols-12 lg:px-8">
        <section className="lg:col-span-7">
          <div className="mb-4 flex items-baseline justify-between gap-4">
            <h2 className="font-display text-2xl font-medium text-[#141715]">
              Active and recent batches
            </h2>
            <span className="font-num text-xs text-[#48504B] tabular-nums">
              {session
                ? `${donations.length} listed`
                : publicListings.length > 0
                  ? `${publicListings.length} live`
                  : "Sample workflow"}
            </span>
          </div>

          {error && (
            <p role="alert" className="mb-4 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]">
              {error}
            </p>
          )}

          {session ? (
            donations.length === 0 ? (
              <div className="border-y border-[#DCE0DD] py-10 text-center text-sm text-[#48504B]">
                No batches yet. Scan or upload a photo above to list food.
              </div>
            ) : (
              <div className="divide-y divide-[#DCE0DD] border-y border-[#DCE0DD]">
                {donations.map((d) => {
                  const pct = statusProgressPct(d.status);
                  return (
                    <div
                      key={d.id}
                      className="space-y-2.5 py-4 transition-colors hover:bg-[#EAECEB]/60 sm:px-2"
                    >
                      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <span className="truncate text-sm font-medium text-[#141715]">{d.food_name}</span>
                            <StatusBadge status={d.status} />
                          </div>
                          <div className="flex flex-wrap items-center gap-x-4 text-xs text-[#48504B]">
                            <span className="font-num tabular-nums">{d.weight_kg.toFixed(1)} kg</span>
                            <span>{d.diet_type}</span>
                            <span>{d.pickup_area_hint}</span>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-4">
                          {!["COMPLETED", "REJECTED", "REJECTED_AT_PICKUP", "DELIVERY_FAILED", "CANCELLED", "EXPIRED"].includes(d.status) ? (
                            <CountdownChip
                              targetIso={d.claim_deadline || d.pickup_deadline}
                              serverOffsetMs={serverOffsetMs}
                              label="Due"
                            />
                          ) : (
                            <span className="font-num text-xs text-[#48504B] tabular-nums">
                              {formatIST(d.pickup_deadline)}
                            </span>
                          )}
                          <Link
                            href={d.status === "PENDING_REVIEW" && session.user.role === "ADMIN" ? "/review" : `/donations/${d.id}`}
                            className="inline-flex min-h-9 items-center gap-1 text-xs font-medium text-[#16462F] hover:text-[#0E2E1F]"
                          >
                            {d.status === "PENDING_REVIEW" && session.user.role === "ADMIN" ? "Review" : "Inspect"}
                            <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                          </Link>
                        </div>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#DCE0DD]">
                        <div
                          className="h-full rounded-full bg-[#16462F]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : publicListings.length > 0 ? (
            <div className="divide-y divide-[#DCE0DD] border-y border-[#DCE0DD]">
              {publicListings.map((item) => {
                const pct = statusProgressPct(item.status);
                return (
                  <div
                    key={item.id}
                    className="space-y-2.5 py-4 transition-colors hover:bg-[#EAECEB]/60 sm:px-2"
                  >
                    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="truncate text-sm font-medium text-[#141715]">{item.food_name}</span>
                          <StatusBadge status={item.status} />
                        </div>
                        <div className="flex flex-wrap items-center gap-x-4 text-xs text-[#48504B]">
                          <span className="font-num tabular-nums">{item.weight_kg.toFixed(1)} kg</span>
                          <span>{item.diet_type}</span>
                          <span>{item.pickup_area_hint}</span>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-4">
                        <span className="font-num text-xs text-[#48504B] tabular-nums">
                          {formatIST(item.pickup_deadline)}
                        </span>
                        <Link
                          href="/dispatch"
                          className="inline-flex min-h-9 items-center gap-1 text-xs font-medium text-[#16462F] hover:text-[#0E2E1F]"
                        >
                          Dispatch
                          <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                        </Link>
                      </div>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#DCE0DD]">
                      <div
                        className="h-full rounded-full bg-[#16462F]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#DCE0DD] bg-[#F8FAF9] px-4 py-3 text-xs text-[#48504B]">
                <div className="font-semibold text-[#141715]">What these 3 workflow batches represent</div>
                <ul className="mt-1.5 space-y-1 text-xs leading-relaxed">
                  <li><strong>#1 Passed On-Site Check:</strong> Physical probe &amp; 5-point inspection done; waiting for OTP handover.</li>
                  <li><strong>#2 NGO Claimed Inside 5 km:</strong> Reserved by nearby shelter kitchen; collecting staff en route.</li>
                  <li><strong>#3 Verified Delivery:</strong> Custody completed via one-time code and counted in daily servings.</li>
                </ul>
              </div>
              <div className="divide-y divide-[#DCE0DD] rounded-xl border border-[#DCE0DD] bg-white px-4">
                {SAMPLE_PREVIEW_BATCHES.map((b) => (
                  <div key={b.id} className="space-y-2.5 py-4">
                    <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-sm font-medium text-[#141715]">{b.food_name}</span>
                          <StatusBadge status={b.status} />
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 text-xs text-[#48504B]">
                          <span className="font-num font-medium text-[#141715] tabular-nums">{b.weight_kg.toFixed(1)} kg</span>
                          <span>{b.diet_type}</span>
                          <span>{b.area}</span>
                        </div>
                        <p className="text-xs leading-relaxed text-[#48504B]">{b.whatItIs}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-3 text-xs">
                        <span className="font-num font-medium text-[#16462F] tabular-nums">{b.etaLabel}</span>
                        <Link href="/donate" className="font-medium text-[#141715] underline hover:text-[#16462F]">
                          Donate similar →
                        </Link>
                      </div>
                    </div>
                    <div className="space-y-1">
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#EAECEB]">
                        <div
                          className="h-full rounded-full bg-[#16462F]"
                          style={{ width: `${b.progressPct}%` }}
                        />
                      </div>
                      <div className="flex justify-between text-xs text-[#48504B]">
                        <span>{b.stageLabel}</span>
                        <span className="font-num tabular-nums">{b.progressPct}%</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              <p className="text-xs text-[#48504B]">
                Sample 3-stage rescue preview shown until your kitchen submits a live surplus batch.{" "}
                <Link href="/donate" className="font-semibold text-[#16462F] underline">
                  Donate surplus food now →
                </Link>
              </p>
            </div>
          )}
        </section>

        <aside id="ngo-network" className="space-y-5 lg:col-span-5">
          <div>
            <p className="font-num text-xs font-medium text-[#9A4316]">NGO Network & Contact</p>
            <h2 className="mt-1 font-display text-2xl font-medium text-[#141715]">
              How NGOs & donors connect
            </h2>
            <p className="mt-1 text-xs text-[#48504B]">
              Verified NGOs claim bulk trays within 5 km, while walk-in buyers claim ≤3 kg micro lots directly at the counter.
            </p>
          </div>

          <div className="divide-y divide-[#DCE0DD] rounded-xl border border-[#DCE0DD] bg-white">
            {ngos.length === 0 ? (
              <div className="p-4 text-xs text-[#48504B]">Partner NGOs online across 5 km pickup zones.</div>
            ) : (
              ngos.map((ngo) => (
                <div key={ngo.id} className="flex items-start justify-between gap-3 p-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 text-sm font-medium text-[#141715]">
                      <ShieldCheck className="h-4 w-4 text-[#16462F]" strokeWidth={1.75} aria-hidden="true" />
                      <span>{ngo.name}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 text-xs text-[#48504B]">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                        {ngo.area_hint}
                      </span>
                      {ngo.capacity_kg && (
                        <span className="font-num tabular-nums">{ngo.capacity_kg} kg cap</span>
                      )}
                      {ngo.operating_hours?.open && (
                        <span className="font-num tabular-nums">
                          {ngo.operating_hours.open}–{ngo.operating_hours.close}
                        </span>
                      )}
                    </div>
                  </div>
                  <Link
                    href="/dispatch"
                    className="shrink-0 text-xs font-medium text-[#16462F] hover:underline"
                  >
                    Dispatch
                  </Link>
                </div>
              ))
            )}
          </div>

          <div className="rounded-xl border border-[#DCE0DD] bg-white p-5 space-y-2">
            <div className="text-xs font-semibold uppercase tracking-[0.04em] text-[#134E32]">
              5 km Fair-Price &amp; Shelter Routing
            </div>
            <p className="max-w-[50ch] text-xs leading-relaxed text-[#48504B]">
              Verified partner NGOs match surplus food within 5 km straight-line distance, approve fair-price stipends after pickup inspection, and distribute low-cost meals to children and shelters.
            </p>
            <div className="flex flex-wrap gap-3 pt-1 text-xs font-medium">
              <Link href="/dispatch" className="text-[#16462F] hover:underline">
                Open Live Dispatch →
              </Link>
              <Link href="/donate" className="text-[#16462F] hover:underline">
                Donate Food →
              </Link>
            </div>
          </div>
        </aside>
      </div>

      {/* Full-Width Direct NGO & Owner Coordination Band */}
      <section aria-label="Direct NGO and Owner Coordination" className="mx-auto max-w-7xl px-6 pb-12 lg:px-8">
        <div className="relative overflow-hidden rounded-2xl bg-[#0E2218] p-6 text-[#F4F6F4] shadow-sm sm:p-8">
          <img
            src="/images/dispatch-logistics.webp"
            alt=""
            aria-hidden="true"
            className="absolute inset-0 h-full w-full object-cover object-center opacity-20"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                "linear-gradient(125deg, rgba(11, 29, 20, 0.96) 0%, rgba(16, 48, 32, 0.91) 55%, rgba(12, 34, 23, 0.95) 100%)",
            }}
          />
          <div className="relative grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-5">
              <div className="space-y-2">
                <p className="font-num text-xs font-medium uppercase tracking-[0.04em] text-[#E59F3E]">
                  Direct NGO &amp; Owner Coordination
                </p>
                <h2 className="font-display text-2xl font-medium text-white">
                  Contact an NGO or Partner Desk
                </h2>
                <p className="max-w-[46ch] text-xs leading-relaxed text-[#C4D6CC]">
                  Coordinate bulk surplus pickups, NGO shelter partnerships, fair-price donor stipends, or child meal distribution routes directly with{" "}
                  <span className="font-semibold text-white">{SUPPORT_EMAIL}</span>.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 border-t border-white/15 pt-4">
                <Link
                  href="/login?tab=receiver"
                  className="inline-flex min-h-9 items-center rounded-lg border border-white/25 bg-white/10 px-3.5 text-xs font-medium text-white hover:bg-white/20"
                >
                  Verified NGO &amp; Buyer Login
                </Link>
                <Link
                  href="/donate"
                  className="inline-flex min-h-9 items-center rounded-lg border border-white/25 bg-white/10 px-3.5 text-xs font-medium text-white hover:bg-white/20"
                >
                  Donate surplus food
                </Link>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <a
                  href={`mailto:${SUPPORT_EMAIL}?subject=RescueByte%20NGO%20or%20CSR%20Sponsorship`}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#86EFAC] hover:text-white"
                >
                  <Mail className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  {SUPPORT_EMAIL}
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                </a>
                <button
                  type="button"
                  onClick={() => setContactOpen((v) => !v)}
                  className="text-xs font-medium text-[#E59F3E] hover:underline lg:hidden"
                >
                  {contactOpen ? "Hide form" : "Contact NGOs now"}
                </button>
              </div>
            </div>

            <div className={contactOpen ? "lg:col-span-7" : "hidden lg:block lg:col-span-7"}>
              <form
                onSubmit={sendInquiry}
                className="space-y-3 border-t border-white/15 pt-5 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-[0.04em] text-[#E59F3E]">
                    Send Direct Message
                  </span>
                  <span className="text-xs text-[#C4D6CC]">Routed to {SUPPORT_EMAIL}</span>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    type="text"
                    required
                    value={inqName}
                    onChange={(e) => setInqName(e.target.value)}
                    placeholder="Your name or kitchen"
                    aria-label="Your name"
                    className="h-10 w-full rounded-lg border border-white/20 bg-white px-3 text-xs text-[#141715]"
                  />
                  <input
                    type="email"
                    required
                    value={inqEmail}
                    onChange={(e) => setInqEmail(e.target.value)}
                    placeholder="Reply email"
                    aria-label="Reply email"
                    className="h-10 w-full rounded-lg border border-white/20 bg-white px-3 text-xs text-[#141715]"
                  />
                </div>
                <select
                  value={inqType}
                  onChange={(e) => setInqType(e.target.value)}
                  aria-label="Inquiry type"
                  className="h-10 w-full rounded-lg border border-white/20 bg-white px-3 text-xs text-[#141715]"
                >
                  <option value="NGO Partnership Request">Contact NGO / Shelter Dispatch</option>
                  <option value="Donor Bulk Food Pickup">Bulk Food Donation &amp; Fair-Price Coordination</option>
                  <option value="Sponsorship / CSR Partner Inquiry">Zero-Login CSR &amp; Sponsorship Inquiry</option>
                </select>
                <input
                  type="text"
                  name="website"
                  tabIndex={-1}
                  autoComplete="off"
                  aria-hidden="true"
                  value={inqWebsite}
                  onChange={(e) => setInqWebsite(e.target.value)}
                  className="hidden"
                />
                <textarea
                  rows={3}
                  required
                  value={inqMsg}
                  onChange={(e) => setInqMsg(e.target.value)}
                  placeholder="Share neighborhood, meal weight (kg), or how an NGO can reach you..."
                  aria-label="Inquiry details"
                  className="w-full rounded-lg border border-white/20 bg-white p-3 text-xs text-[#141715]"
                />
                {inqError && <p className="text-xs text-[#FECACA]">{inqError}</p>}
                {inqResult && (
                  <p className="rounded-lg border border-[#86EFAC]/30 bg-[#16462F] px-3 py-2 text-xs text-[#ECFDF3]">
                    Saved &amp; dispatched for {inqResult.recipient}.{" "}
                    <a href={inqResult.mailto_url} className="font-semibold text-[#E59F3E] underline">
                      Open in Gmail / mail app →
                    </a>
                  </p>
                )}
                <button
                  type="submit"
                  disabled={inqBusy}
                  className="inline-flex min-h-10 w-full items-center justify-center rounded-lg bg-[#E59F3E] px-4 text-xs font-semibold text-[#111A15] hover:bg-[#EDA94C] disabled:opacity-50"
                >
                  {inqBusy ? "Sending..." : `Send message to ${SUPPORT_EMAIL}`}
                </button>
              </form>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Compact 4-Step Verification Band */}
      <section className="w-full border-t border-white/10 bg-[#10281B] text-[#F4F6F4]">
        <div className="mx-auto max-w-7xl px-6 py-12 lg:px-8">
          <div className="flex flex-wrap items-baseline justify-between gap-4">
            <h2 className="font-display text-xl font-medium text-white">
              How every batch moves
            </h2>
            <div className="flex flex-wrap items-center gap-5 text-xs font-medium">
              <Link href="/dispatch" className="text-[#BCE0CA] hover:text-white">Live Dispatch</Link>
              <Link href="/reports" className="text-[#BCE0CA] hover:text-white">Reports</Link>
              <Link href="/login?tab=receiver" className="text-[#E59F3E] hover:text-white">
                Join as Verified NGO / Buyer →
              </Link>
            </div>
          </div>

          <div className="mt-6 grid grid-cols-2 gap-6 border-t border-white/15 pt-6 lg:grid-cols-4">
            {PROTOCOL_STEPS.map((s) => (
              <div key={s.num} className="space-y-1.5">
                <div className="font-num text-xs font-semibold text-[#E59F3E] tabular-nums">{s.num}</div>
                <div className="font-display text-sm font-medium text-white">{s.title}</div>
                <p className="text-xs text-[#BCE0CA]">{s.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </AppShell>
  );
}
