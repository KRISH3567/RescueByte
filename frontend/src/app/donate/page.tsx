"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Mail, MapPin, ShieldCheck } from "lucide-react";
import { apiFetch, ApiError } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import {
  clearPendingPhoto,
  loadPendingPhoto,
  pendingPhotoToFile,
} from "@/lib/pending-photo";
import type { DonationDto, PublicContactResponseDto, PublicPhotoCheckDto } from "@/lib/types";
import { AppShell } from "@/components/app-shell";
import { PageBannerOverlay } from "@/components/PageBannerOverlay";
import { PhotoScanUpload } from "@/components/PhotoScanUpload";
import { clampTo40Percent, estimateFairPriceBand } from "@/lib/fair-price";
import { SUPPORT_EMAIL } from "@/lib/format";

function defaultDateTimeLocal(offsetHours: number): string {
  const d = new Date(Date.now() + offsetHours * 3600 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function DonateFoodPage() {
  const { session } = useAuth();
  const router = useRouter();

  const [foodName, setFoodName] = useState("");
  const [category, setCategory] = useState("");
  const [dietType, setDietType] = useState<"vegetarian" | "non-vegetarian" | "egg" | "vegan">("vegetarian");
  const [storageForm, setStorageForm] = useState<"PREPARED" | "PACKAGED">("PREPARED");
  const [preparedAt, setPreparedAt] = useState(() => defaultDateTimeLocal(-1));
  const [useByAt, setUseByAt] = useState(() => defaultDateTimeLocal(6));
  const [storageMethod, setStorageMethod] = useState<"cold" | "hot" | "ambient">("cold");
  const [tempC, setTempC] = useState("");
  const [tempUnknown, setTempUnknown] = useState(false);
  const [weightKg, setWeightKg] = useState("");
  const [allergens, setAllergens] = useState("");
  const [ingredients, setIngredients] = useState("");
  const [manufacturer, setManufacturer] = useState("");
  const [batchNumber, setBatchNumber] = useState("");
  const [originalExpiryAt, setOriginalExpiryAt] = useState(() => defaultDateTimeLocal(8));
  const [packagingCondition, setPackagingCondition] = useState("");
  const [pickupAddress, setPickupAddress] = useState("");
  const [pickupAreaHint, setPickupAreaHint] = useState("");
  const [pickupLat, setPickupLat] = useState("");
  const [pickupLng, setPickupLng] = useState("");
  const [windowStart, setWindowStart] = useState(() => defaultDateTimeLocal(0));
  const [pickupDeadline, setPickupDeadline] = useState(() => defaultDateTimeLocal(3));
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [noPhotoReason, setNoPhotoReason] = useState("");
  const [scanResult, setScanResult] = useState<PublicPhotoCheckDto | null>(null);
  const [guestContactName, setGuestContactName] = useState("");
  const [guestContactEmail, setGuestContactEmail] = useState("");
  const [guestContactPhone, setGuestContactPhone] = useState("");
  const [compensationMode, setCompensationMode] = useState<"free" | "fair_price">("fair_price");
  const [retailPriceInr, setRetailPriceInr] = useState("100");
  const [ocrMrpInr, setOcrMrpInr] = useState("");
  const [sliderPct, setSliderPct] = useState(25);
  const [visibility, setVisibility] = useState<"all_buyers" | "ngo_only">("all_buyers");
  const [autoFreeOptin, setAutoFreeOptin] = useState(true);
  const [disposalRoute, setDisposalRoute] = useState<"compost" | "gaushala" | "disposal">("compost");
  const [emailSentNotice, setEmailSentNotice] = useState<PublicContactResponseDto | null>(null);
  const [lastBatch, setLastBatch] = useState<DonationDto | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [authPrompt, setAuthPrompt] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const PENDING_DONATION_KEY = "rescuebyte_pending_donate_form_v1";
  const parsedWeight = Number(weightKg);
  const parsedRetailPerKg = Math.max(0, Number(retailPriceInr) || 0);
  const parsedOcrMrp = ocrMrpInr.trim() ? Number(ocrMrpInr) : null;
  const fairBand = estimateFairPriceBand(parsedWeight > 0 ? parsedWeight : 10, storageForm, parsedRetailPerKg);
  const computedAskingPerKg =
    compensationMode === "free"
      ? 0
      : clampTo40Percent((parsedRetailPerKg * sliderPct) / 100, parsedRetailPerKg, parsedOcrMrp);

  useEffect(() => {
    const staged = loadPendingPhoto();
    if (staged) {
      try {
        setPhoto(pendingPhotoToFile(staged));
        setPhotoPreview(staged.dataUrl);
        if (staged.scanResult) {
          setScanResult(staged.scanResult);
        }
      } catch {
        // ignore corrupted payload
      }
    }
    try {
      const savedRaw = sessionStorage.getItem(PENDING_DONATION_KEY);
      if (savedRaw) {
        const s = JSON.parse(savedRaw) as Record<string, string | boolean>;
        if (typeof s.foodName === "string") setFoodName(s.foodName);
        if (typeof s.category === "string") setCategory(s.category);
        if (s.dietType === "vegetarian" || s.dietType === "non-vegetarian" || s.dietType === "egg" || s.dietType === "vegan") {
          setDietType(s.dietType);
        }
        if (s.storageForm === "PREPARED" || s.storageForm === "PACKAGED") setStorageForm(s.storageForm);
        if (typeof s.preparedAt === "string") setPreparedAt(s.preparedAt);
        if (typeof s.useByAt === "string") setUseByAt(s.useByAt);
        if (s.storageMethod === "cold" || s.storageMethod === "hot" || s.storageMethod === "ambient") {
          setStorageMethod(s.storageMethod);
        }
        if (typeof s.tempC === "string") setTempC(s.tempC);
        if (typeof s.tempUnknown === "boolean") setTempUnknown(s.tempUnknown);
        if (typeof s.weightKg === "string") setWeightKg(s.weightKg);
        if (typeof s.allergens === "string") setAllergens(s.allergens);
        if (typeof s.packagingCondition === "string") setPackagingCondition(s.packagingCondition);
        if (typeof s.pickupAddress === "string") setPickupAddress(s.pickupAddress);
        if (typeof s.pickupAreaHint === "string") setPickupAreaHint(s.pickupAreaHint);
        if (typeof s.pickupLat === "string") setPickupLat(s.pickupLat);
        if (typeof s.pickupLng === "string") setPickupLng(s.pickupLng);
        if (typeof s.windowStart === "string") setWindowStart(s.windowStart);
        if (typeof s.pickupDeadline === "string") setPickupDeadline(s.pickupDeadline);
        if (typeof s.noPhotoReason === "string") setNoPhotoReason(s.noPhotoReason);
        if (typeof s.guestContactName === "string") setGuestContactName(s.guestContactName);
        if (typeof s.guestContactEmail === "string") setGuestContactEmail(s.guestContactEmail);
      }
    } catch {
      // ignore storage parse failure
    }
  }, []);

  useEffect(() => {
    if (!session?.organization) return;
    setPickupAddress((prev) => prev || session.organization.address || "");
    setPickupAreaHint((prev) => prev || session.organization.area_hint || "");
    setPickupLat((prev) => prev || String(session.organization.latitude ?? ""));
    setPickupLng((prev) => prev || String(session.organization.longitude ?? ""));
    if (session.user.login_role === "donor" && session.organization.is_verified) {
      apiFetch<DonationDto[]>("/api/v1/donations")
        .then((rows) => {
          if (rows && rows.length > 0) setLastBatch(rows[0]);
        })
        .catch(() => {});
    }
  }, [session]);

  const applyLastBatchTemplate = () => {
    if (!lastBatch) return;
    setFoodName(lastBatch.food_name);
    setCategory(lastBatch.category);
    setDietType(lastBatch.diet_type as "vegetarian" | "non-vegetarian" | "egg" | "vegan");
    setStorageForm(lastBatch.storage_form as "PREPARED" | "PACKAGED");
    setStorageMethod(lastBatch.storage_method as "cold" | "hot" | "ambient");
    if (lastBatch.temperature_c !== null) {
      setTempC(String(lastBatch.temperature_c));
      setTempUnknown(false);
    } else {
      setTempUnknown(lastBatch.temperature_unknown);
    }
    setAllergens(lastBatch.allergens);
    setPackagingCondition(lastBatch.packaging_condition);
    if (lastBatch.pickup_address) setPickupAddress(lastBatch.pickup_address);
    setPickupAreaHint(lastBatch.pickup_area_hint);
    setPickupLat(String(lastBatch.pickup_lat));
    setPickupLng(String(lastBatch.pickup_lng));
    if (lastBatch.retail_price > 0) {
      setRetailPriceInr(String(lastBatch.retail_price));
      if (lastBatch.asking_price > 0) {
        setCompensationMode("fair_price");
        const pct = Math.min(40, Math.max(1, Math.round((lastBatch.asking_price / lastBatch.retail_price) * 100)));
        setSliderPct(pct);
      } else {
        setCompensationMode("free");
      }
    }
    setVisibility((lastBatch.visibility as "all_buyers" | "ngo_only") || "all_buyers");
    setAutoFreeOptin(lastBatch.auto_free_optin);
    if (lastBatch.disposal_route) {
      setDisposalRoute(lastBatch.disposal_route as "compost" | "gaushala" | "disposal");
    }
  };

  const useBrowserLocation = () => {
    if (!navigator.geolocation) {
      setError("Browser location unavailable; enter coordinates manually.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setPickupLat(pos.coords.latitude.toFixed(5));
        setPickupLng(pos.coords.longitude.toFixed(5));
      },
      () => setError("Could not read browser location; enter coordinates manually."),
    );
  };

  const saveFormDraftLocally = () => {
    try {
      sessionStorage.setItem(
        PENDING_DONATION_KEY,
        JSON.stringify({
          foodName,
          category,
          dietType,
          storageForm,
          preparedAt,
          useByAt,
          storageMethod,
          tempC,
          tempUnknown,
          weightKg,
          allergens,
          packagingCondition,
          pickupAddress,
          pickupAreaHint,
          pickupLat,
          pickupLng,
          windowStart,
          pickupDeadline,
          noPhotoReason,
          guestContactName,
          guestContactEmail,
        }),
      );
    } catch {
      // ignore storage quota errors
    }
  };

  const notifyOwnerAboutDonation = async (batchId?: number) => {
    const senderName = session ? session.user.full_name : guestContactName.trim() || "Public Surplus Donor";
    const senderEmail = session ? session.user.email : guestContactEmail.trim() || SUPPORT_EMAIL;
    const aiNote = scanResult
      ? scanResult.visible_concern_flags.length > 0
        ? `AI Check: NOT PASSED (${scanResult.visible_concern_flags.join(", ")})`
        : `AI Check: PASSED (${scanResult.short_description || "Looks edible"})`
      : photo
        ? "Photo attached for inspection"
        : "No photo attached (coordinator check requested)";
    const priceLine =
      compensationMode === "fair_price"
        ? `Compensation: Capped 1%–40% (${sliderPct}% · ₹${computedAskingPerKg.toFixed(2)}/kg vs MRP ₹${parsedRetailPerKg}/kg)`
        : "Compensation: ₹0 Free community surplus donation (PG bypassed)";
    const childDistLine = "Distribution Plan: Verified NGO (<5 km) & Walk-In Counter Rescue";
    return apiFetch<PublicContactResponseDto>("/api/v1/public/contact", {
      method: "POST",
      body: JSON.stringify({
        sender_name: senderName,
        sender_email: senderEmail,
        role_type: "Surplus Food Donation Submission",
        organization_name: session ? session.organization.name : guestContactName.trim() || "Local Kitchen / Donor",
        area_hint: pickupAreaHint || "Local Pickup Zone",
        message: `${batchId ? `Batch #${batchId} · ` : ""}Food: ${foodName} (${category}) | Diet: ${dietType} | Weight: ${weightKg} kg | Condition: ${packagingCondition} | Expiry/Use-by: ${useByAt} | Pickup: ${pickupAddress || pickupAreaHint} | ${priceLine} | ${childDistLine} | ${aiNote}. Next step: Direct NGO (<5 km) or Walk-In claim & 5/5 audit.`,
        website: "",
      }),
    });
  };

  const handleSubmit = async (e: React.FormEvent, submitNow: boolean) => {
    e.preventDefault();
    setError("");
    setFieldErrors({});
    setAuthPrompt(false);
    setEmailSentNotice(null);

    if (photo && scanResult && scanResult.visible_concern_flags.length > 0) {
      setError(
        `AI Food Safety Check: NOT PASSED (${scanResult.visible_concern_flags.join(", ")}). Spoiled or unsafe food cannot be passed for pickup. Upload a verified safe batch photo or contact the coordinator.`,
      );
      return;
    }

    if (submitNow && !photo && !noPhotoReason.trim()) {
      setError(
        "Please upload a food tray photo so AI can scan and verify the food looks safe and edible before submission (or provide a coordinator review reason).",
      );
      return;
    }

    if (!session && (!guestContactName.trim() || !guestContactEmail.trim())) {
      setError(
        `Enter your full name and email under Person & Contact Details below so we can verify your identity and route your donation summary to ${SUPPORT_EMAIL}.`,
      );
      return;
    }

    saveFormDraftLocally();

    if (!session) {
      setAuthPrompt(true);
      if (guestContactName.trim() && guestContactEmail.trim()) {
        try {
          const emailRes = await notifyOwnerAboutDonation();
          setEmailSentNotice(emailRes);
        } catch {
          // keep authPrompt visible even if offline notice fails
        }
      }
      return;
    }
    setBusy(true);
    try {
      const payload = {
        food_name: foodName,
        category,
        diet_type: dietType,
        storage_form: storageForm,
        prepared_at: new Date(preparedAt).toISOString(),
        use_by_at: new Date(useByAt).toISOString(),
        storage_method: storageMethod,
        temperature_c: tempUnknown || tempC.trim() === "" ? null : Number(tempC),
        temperature_unknown: tempUnknown,
        weight_kg: Number(weightKg),
        allergens,
        ingredients: storageForm === "PACKAGED" ? ingredients : null,
        manufacturer: storageForm === "PACKAGED" ? manufacturer : null,
        batch_number: storageForm === "PACKAGED" ? batchNumber : null,
        original_expiry_at: storageForm === "PACKAGED" ? new Date(originalExpiryAt).toISOString() : null,
        packaging_condition: packagingCondition,
        pickup_address: pickupAddress,
        pickup_area_hint: pickupAreaHint,
        pickup_lat: Number(pickupLat),
        pickup_lng: Number(pickupLng),
        pickup_window_start: new Date(windowStart).toISOString(),
        pickup_deadline: new Date(pickupDeadline).toISOString(),
        no_photo_reason: !photo && noPhotoReason.trim() ? noPhotoReason.trim() : null,
        retail_price: parsedRetailPerKg,
        asking_price: computedAskingPerKg,
        ocr_mrp: parsedOcrMrp,
        currency: "INR",
        visibility,
        auto_free_optin: autoFreeOptin,
        disposal_route: disposalRoute,
      };

      const created = await apiFetch<DonationDto>("/api/v1/donations", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      if (photo) {
        const fd = new FormData();
        fd.append("file", photo);
        await apiFetch(`/api/v1/donations/${created.id}/photo`, {
          method: "POST",
          body: fd,
        });
        clearPendingPhoto();
      }

      if (submitNow) {
        await apiFetch(`/api/v1/donations/${created.id}/submit`, {
          method: "POST",
        });
      }

      try {
        sessionStorage.removeItem(PENDING_DONATION_KEY);
      } catch {
        // ignore
      }

      router.push(`/donations/${created.id}`);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        if (err.fieldErrors) setFieldErrors(err.fieldErrors);
      } else {
        setError("Failed to create donation listing.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell allowPublic fullBleed>
      <PageBannerOverlay
        imageSrc="/images/backdrop-kitchen.webp"
        eyebrow="Open Food Listing · Donate Free or Low-Cost Sale to NGOs"
        title="Donate food or sell surplus at low cost"
        subtitle="Commercial kitchens, bakeries, and shops share surplus free (₹0) or at 1%–40% hard-capped recovery pricing (<10 kg auto-splits to walk-in buyers; ≥10 kg routes to <5 km NGOs)."
        rightSlot={
          session ? (
            <div className="rounded-xl border border-white/15 bg-white/10 px-4 py-3 text-xs backdrop-blur-md">
              <div className="text-[#BCE0CA]">Verified Donor Kitchen</div>
              <div className="mt-0.5 font-medium text-white">{session.organization.name}</div>
              <div className="mt-0.5 font-num text-[#E59F3E]">{session.organization.area_hint}</div>
            </div>
          ) : (
            <Link
              href="/login?tab=donor&next=/donate"
              className="inline-flex min-h-10 items-center rounded-lg bg-[#E59F3E] px-4 text-xs font-semibold text-[#111A15] hover:bg-[#EDA94C]"
            >
              Sign in / Verify shop to submit
            </Link>
          )
        }
      />

      <div className="mx-auto max-w-7xl px-6 py-8 lg:px-8">
        <div className="mb-6 grid gap-4 rounded-2xl border border-[#DCE0DD] bg-white p-5 shadow-sm sm:grid-cols-2">
          <div className="border-l-2 border-[#134E32] pl-4 space-y-1">
            <div className="text-xs font-semibold uppercase tracking-[0.04em] text-[#134E32]">
              How Much Food Can Be Donated · Accepted
            </div>
            <p className="max-w-[54ch] text-xs leading-relaxed text-[#48504B]">
              <strong>0.5 kg to 250 kg per batch</strong> matching nearby 5 km NGO kitchen capacity: cooked meals, sealed bakery packs, dry staples, and chilled catering trays.
            </p>
          </div>
          <div className="border-l-2 border-[#991B1B] pl-4 space-y-1">
            <div className="text-xs font-semibold uppercase tracking-[0.04em] text-[#991B1B]">
              How Much Cannot Be Donated · Blocked Automatically
            </div>
            <p className="max-w-[54ch] text-xs leading-relaxed text-[#48504B]">
              <strong>Under 0.5 kg plate scraps</strong>, partially eaten food, expired goods, or items flagged by AI photo verification. Open to everyone to submit.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
            <form onSubmit={(e) => handleSubmit(e, true)} className="space-y-6 lg:col-span-8">
              <section className="rounded-2xl border border-[#DCE0DD] bg-white p-6 shadow-sm space-y-4">
                <div className="border-b border-[#DCE0DD] pb-3">
                  <h2 className="font-display text-lg font-medium text-[#141715]">
                    Choose Mode · Donate Free or Sell Low-Cost to NGOs
                  </h2>
                  <p className="mt-0.5 text-xs text-[#48504B]">
                    Small businesses that cannot donate free can list fresh surplus at a subsidized price — NGOs buy verified safe food cleanly and distribute affordable meals to children.
                  </p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setCompensationMode("fair_price")}
                    className={`rounded-xl border p-4 text-left transition-colors ${
                      compensationMode === "fair_price"
                        ? "border-[#134E32] bg-[#ECFDF3]"
                        : "border-[#DCE0DD] bg-[#F8FAF9] hover:border-[#9AB5A4]"
                    }`}
                  >
                    <div className="text-sm font-semibold text-[#141715]">Sell at Low Cost / Fair-Price to NGOs</div>
                    <p className="mt-1 text-xs text-[#48504B]">
                      Recover ingredient cost on unsold market food; NGOs inspect, pay fair price, and feed children at low cost.
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCompensationMode("free")}
                    className={`rounded-xl border p-4 text-left transition-colors ${
                      compensationMode === "free"
                        ? "border-[#134E32] bg-[#ECFDF3]"
                        : "border-[#DCE0DD] bg-[#F8FAF9] hover:border-[#9AB5A4]"
                    }`}
                  >
                    <div className="text-sm font-semibold text-[#141715]">Free Surplus Food Donation</div>
                    <p className="mt-1 text-xs text-[#48504B]">
                      Donate surplus food free of cost directly to verified nearby shelters and NGOs within 5 km.
                    </p>
                  </button>
                </div>

                {compensationMode === "fair_price" && (
                  <div className="space-y-4 border-t border-[#DCE0DD] pt-4">
                    <div className="border-l-2 border-[#134E32] pl-4 text-xs space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-[#141715]">
                          Hard-Locked 0%–40% Slider ({parsedWeight > 0 ? `${parsedWeight} kg` : "10 kg"} · ≤ ₹{fairBand.maxAskingPerKgInr}/kg cap)
                        </span>
                        <span className="font-num font-semibold text-[#134E32] tabular-nums">
                          ₹{computedAskingPerKg.toFixed(2)}/kg ({sliderPct}% of ₹{parsedRetailPerKg}/kg MRP)
                        </span>
                      </div>
                      <p className="max-w-[64ch] leading-relaxed text-[#48504B]">
                        Asking price cannot exceed <strong>40%</strong> of verified Retail/MRP or weekly Mandi ceiling. Auto-decay drops unclaimed paid food to 25% at +45 min and ₹0 Free at T-60 min.
                      </p>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <label className="block text-sm">
                        <span className="font-medium text-[#141917]">Retail / MRP per kg (₹) *</span>
                        <input
                          type="number"
                          min="1"
                          step="1"
                          required
                          value={retailPriceInr}
                          onChange={(e) => setRetailPriceInr(e.target.value)}
                          className="mt-1.5 block h-11 w-full px-3 text-sm tabular-nums"
                        />
                      </label>
                      <label className="block text-sm">
                        <span className="font-medium text-[#141917]">Packet OCR MRP per kg (optional ₹)</span>
                        <input
                          type="number"
                          min="1"
                          step="1"
                          value={ocrMrpInr}
                          onChange={(e) => setOcrMrpInr(e.target.value)}
                          placeholder="Caps asking price against packet MRP"
                          className="mt-1.5 block h-11 w-full px-3 text-sm tabular-nums"
                        />
                      </label>
                    </div>

                    <div className="rounded-xl border border-[#DCE0DD] bg-[#F8FAF9] p-4 space-y-2">
                      <div className="flex items-center justify-between text-xs font-semibold text-[#141715]">
                        <span>Fair-Price Cap Slider (Hard-Locked 1%–40%)</span>
                        <span className="font-num text-[#134E32] tabular-nums">
                          {sliderPct}% → ₹{computedAskingPerKg.toFixed(2)}/kg
                          {parsedWeight > 0 ? ` (₹${(computedAskingPerKg * parsedWeight).toFixed(2)} batch)` : ""}
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label="Fair price percentage slider capped at 40 percent"
                        min={1}
                        max={40}
                        step={1}
                        value={Math.max(1, Math.min(40, sliderPct))}
                        onChange={(e) => setSliderPct(Number(e.target.value))}
                        className="w-full accent-[#134E32]"
                      />
                      <div className="flex justify-between text-[11px] text-[#48504B]">
                        <span>1% (Ultra-Subsidized)</span>
                        <span>25% (+45m Decay Tier)</span>
                        <span>40% (Hard Max Cap)</span>
                      </div>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-3">
                      <label className="block text-xs">
                        <span className="font-medium text-[#141715]">Routing Visibility</span>
                        <select
                          value={visibility}
                          onChange={(e) => setVisibility(e.target.value as "all_buyers" | "ngo_only")}
                          className="mt-1 block h-10 w-full bg-white px-2.5 text-xs text-[#141715]"
                        >
                          <option value="all_buyers">Verified NGOs &amp; Walk-In Buyers</option>
                          <option value="ngo_only">Verified NGOs Only</option>
                        </select>
                      </label>
                      <label className="block text-xs">
                        <span className="font-medium text-[#141715]">Disposal Fallback Route</span>
                        <select
                          value={disposalRoute}
                          onChange={(e) => setDisposalRoute(e.target.value as "compost" | "gaushala" | "disposal")}
                          className="mt-1 block h-10 w-full bg-white px-2.5 text-xs text-[#141715]"
                        >
                          <option value="compost">Compost Bio-Bin</option>
                          <option value="gaushala">Gaushala Cattle Feed</option>
                          <option value="disposal">Municipal Disposal</option>
                        </select>
                      </label>
                      <label className="flex items-center gap-2 self-end pb-2 text-xs font-medium text-[#141715]">
                        <input
                          type="checkbox"
                          checked={autoFreeOptin}
                          onChange={(e) => setAutoFreeOptin(e.target.checked)}
                        />
                        Auto-decay to 25% (+45m) → ₹0 (T-60m)
                      </label>
                    </div>
                  </div>
                )}
              </section>

              <PhotoScanUpload
                file={photo}
                previewUrl={photoPreview}
                onSelectFile={(f, url) => {
                  setPhoto(f);
                  setPhotoPreview(url);
                }}
                persistToSession
                enablePublicScan
                initialPublicScan={scanResult}
                onPublicScanResult={setScanResult}
                title="1. Food tray photo proof & open AI edible check"
                subtitle="Upload photo and press Enter to generate the full Gemini AI edibility & defect report. No login needed."
              />

              {photo && scanResult && (
                <div
                  className={`rounded-xl border px-4 py-3 text-xs ${
                    scanResult.visible_concern_flags.length > 0
                      ? "border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]"
                      : "border-[#BBF7D0] bg-[#ECFDF3] text-[#14532D]"
                  }`}
                >
                  <div className="font-semibold">
                    {scanResult.visible_concern_flags.length > 0
                      ? "AI Photo Verdict: NOT PASSED — Concern flags detected (cannot donate unsafe food)"
                      : "AI Photo Verdict: PASSED — Food appears edible & cleared for batch submission"}
                  </div>
                  <p className="mt-1 opacity-90">{scanResult.advisory_note}</p>
                </div>
              )}

              {!photo && (
                <div className="rounded-xl border border-[#DCE0DD] bg-white p-5">
                  <label className="block text-sm">
                    <span className="font-medium text-[#141917]">
                      Reason if no photo is available (routes batch to coordinator review)
                    </span>
                    <input
                      type="text"
                      value={noPhotoReason}
                      onChange={(e) => setNoPhotoReason(e.target.value)}
                      placeholder="Optional if photo uploaded above"
                      className="mt-1.5 block h-11 w-full px-3 text-sm"
                    />
                  </label>
                </div>
              )}
              {fieldErrors.photo && <span className="text-xs text-[#991B1B]">{fieldErrors.photo[0]}</span>}

                <section className="rounded-2xl border border-[#DCE0DD] bg-white p-6 shadow-sm space-y-4">
                  <div className="border-b border-[#DCE0DD] pb-3">
                    <h2 className="font-display text-lg font-medium text-[#141715]">
                      Person &amp; Contact Verification Details
                    </h2>
                    <p className="mt-0.5 text-xs text-[#48504B]">
                      Confirms the submitting person is real and routes donation details to {SUPPORT_EMAIL}.
                    </p>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-3">
                    <label className="block text-sm">
                      <span className="font-medium text-[#141917]">Full name / kitchen {!session ? "*" : ""}</span>
                      <input
                        type="text"
                        required={!session}
                        value={guestContactName || session?.user.full_name || ""}
                        onChange={(e) => setGuestContactName(e.target.value)}
                        placeholder="e.g. Anand Catering or Priya"
                        className="mt-1.5 block h-11 w-full px-3 text-sm"
                      />
                    </label>
                    <label className="block text-sm">
                      <span className="font-medium text-[#141917]">Email address {!session ? "*" : ""}</span>
                      <input
                        type="email"
                        required={!session}
                        value={guestContactEmail || session?.user.email || ""}
                        onChange={(e) => setGuestContactEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="mt-1.5 block h-11 w-full px-3 text-sm"
                      />
                    </label>
                    <label className="block text-sm">
                      <span className="font-medium text-[#141917]">Phone / WhatsApp</span>
                      <input
                        type="tel"
                        value={guestContactPhone}
                        onChange={(e) => setGuestContactPhone(e.target.value)}
                        placeholder="+91 98..."
                        className="mt-1.5 block h-11 w-full px-3 text-sm"
                      />
                    </label>
                  </div>
                </section>

              <section className="rounded-2xl border border-[#DCE0DD] bg-white p-6 shadow-sm space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DCE0DD] pb-3">
                  <div>
                    <h2 className="font-display text-lg font-medium text-[#141715]">
                      2. Batch details & food safety facts
                    </h2>
                    <p className="mt-0.5 text-xs text-[#48504B]">
                      All fields represent exact current batch quantities—no prefilled demo estimates.
                    </p>
                  </div>
                  {lastBatch && (
                    <button
                      type="button"
                      onClick={applyLastBatchTemplate}
                      className="inline-flex min-h-9 items-center rounded-lg border border-[#134E32] bg-[#ECFDF3] px-3 text-xs font-semibold text-[#134E32] hover:bg-[#DCFCE7]"
                    >
                      Repeat last batch ({lastBatch.food_name})
                    </button>
                  )}
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block text-sm">
                    <span className="font-medium text-[#141917]">Food name *</span>
                    <input
                      type="text"
                      required
                      value={foodName}
                      onChange={(e) => setFoodName(e.target.value)}
                      placeholder="e.g. Chilled Vegetable Pulao Trays"
                      className="mt-1.5 block h-11 w-full px-3 text-sm"
                    />
                  </label>

                  <label className="block text-sm">
                    <span className="font-medium text-[#141917]">Category *</span>
                    <input
                      type="text"
                      required
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      placeholder="e.g. Prepared Meals, Bakery, Produce"
                      className="mt-1.5 block h-11 w-full px-3 text-sm"
                    />
                  </label>

                  <label className="block text-sm">
                    <span className="font-medium text-[#141917]">Diet type *</span>
                    <select
                      value={dietType}
                      onChange={(e) => setDietType(e.target.value as typeof dietType)}
                      className="mt-1.5 block h-11 w-full bg-white px-3 text-sm text-[#141917]"
                    >
                      <option value="vegetarian">Vegetarian</option>
                      <option value="vegan">Vegan</option>
                      <option value="egg">Egg</option>
                      <option value="non-vegetarian">Non-vegetarian</option>
                    </select>
                  </label>

                  <label className="block text-sm">
                    <span className="font-medium text-[#141917]">Preparation type *</span>
                    <select
                      value={storageForm}
                      onChange={(e) => setStorageForm(e.target.value as typeof storageForm)}
                      className="mt-1.5 block h-11 w-full bg-white px-3 text-sm text-[#141917]"
                    >
                      <option value="PREPARED">Prepared food</option>
                      <option value="PACKAGED">Packaged food</option>
                    </select>
                  </label>

                  <label className="block text-sm">
                    <span className="font-medium text-[#141917]">Prepared time *</span>
                    <input
                      type="datetime-local"
                      required
                      value={preparedAt}
                      onChange={(e) => setPreparedAt(e.target.value)}
                      className="mt-1.5 block h-11 w-full px-3 text-sm tabular-nums"
                    />
                  </label>

                  <label className="block text-sm">
                    <span className="font-medium text-[#141917]">Use-by time *</span>
                    <input
                      type="datetime-local"
                      required
                      value={useByAt}
                      onChange={(e) => setUseByAt(e.target.value)}
                      className="mt-1.5 block h-11 w-full px-3 text-sm tabular-nums"
                    />
                    {fieldErrors.use_by_at && <span className="text-xs text-[#991B1B]">{fieldErrors.use_by_at[0]}</span>}
                  </label>

                  <label className="block text-sm">
                    <span className="font-medium text-[#141917]">Storage method *</span>
                    <select
                      value={storageMethod}
                      onChange={(e) => setStorageMethod(e.target.value as typeof storageMethod)}
                      className="mt-1.5 block h-11 w-full bg-white px-3 text-sm text-[#141917]"
                    >
                      <option value="cold">Cold-stored (at or below 5.0°C)</option>
                      <option value="ambient">Ambient room temperature</option>
                      <option value="hot">Hot-held (at or above 60.0°C)</option>
                    </select>
                  </label>

                  <div className="text-sm">
                    <label className="block">
                      <span className="font-medium text-[#141917]">Temperature (°C)</span>
                      <input
                        type="number"
                        step="0.1"
                        disabled={tempUnknown}
                        value={tempC}
                        onChange={(e) => setTempC(e.target.value)}
                        placeholder="e.g. 4.5"
                        className="mt-1.5 block h-11 w-full px-3 text-sm tabular-nums disabled:opacity-45"
                      />
                    </label>
                    <label className="mt-2 inline-flex items-center gap-2 text-xs text-[#4A554E]">
                      <input
                        type="checkbox"
                        checked={tempUnknown}
                        onChange={(e) => setTempUnknown(e.target.checked)}
                      />
                      Temperature unknown (routes to manual review)
                    </label>
                  </div>

                  <label className="block text-sm">
                    <span className="font-medium text-[#141917]">Weight (kg) *</span>
                    <input
                      type="number"
                      step="0.1"
                      min="0.1"
                      required
                      value={weightKg}
                      onChange={(e) => setWeightKg(e.target.value)}
                      placeholder="e.g. 8.5"
                      className="mt-1.5 block h-11 w-full px-3 text-sm tabular-nums"
                    />
                  </label>

                  <label className="block text-sm">
                    <span className="font-medium text-[#141917]">Allergens *</span>
                    <input
                      type="text"
                      required
                      value={allergens}
                      onChange={(e) => setAllergens(e.target.value)}
                      placeholder="e.g. Dairy, Gluten, or None declared"
                      className="mt-1.5 block h-11 w-full px-3 text-sm"
                    />
                  </label>
                </div>

                {storageForm === "PACKAGED" && (
                  <div className="grid gap-4 border-t border-[#DCE0DD] pt-5 sm:grid-cols-2">
                    <label className="block text-sm sm:col-span-2">
                      <span className="font-medium text-[#141917]">Ingredients *</span>
                      <input
                        type="text"
                        required
                        value={ingredients}
                        onChange={(e) => setIngredients(e.target.value)}
                        className="mt-1.5 block h-11 w-full px-3 text-sm"
                      />
                    </label>
                    <label className="block text-sm">
                      <span className="font-medium text-[#141917]">Manufacturer *</span>
                      <input
                        type="text"
                        required
                        value={manufacturer}
                        onChange={(e) => setManufacturer(e.target.value)}
                        className="mt-1.5 block h-11 w-full px-3 text-sm"
                      />
                    </label>
                    <label className="block text-sm">
                      <span className="font-medium text-[#141917]">Batch number *</span>
                      <input
                        type="text"
                        required
                        value={batchNumber}
                        onChange={(e) => setBatchNumber(e.target.value)}
                        className="mt-1.5 block h-11 w-full px-3 text-sm tabular-nums"
                      />
                    </label>
                    <label className="block text-sm">
                      <span className="font-medium text-[#141917]">Original expiry *</span>
                      <input
                        type="datetime-local"
                        required
                        value={originalExpiryAt}
                        onChange={(e) => setOriginalExpiryAt(e.target.value)}
                        className="mt-1.5 block h-11 w-full px-3 text-sm tabular-nums"
                      />
                    </label>
                  </div>
                )}

                <div className="grid gap-4 border-t border-[#DCE0DD] pt-5 sm:grid-cols-2">
                  <label className="block text-sm sm:col-span-2">
                    <span className="font-medium text-[#141917]">Packaging condition *</span>
                    <input
                      type="text"
                      required
                      value={packagingCondition}
                      onChange={(e) => setPackagingCondition(e.target.value)}
                      placeholder="e.g. Tamper-sealed food-grade foil trays"
                      className="mt-1.5 block h-11 w-full px-3 text-sm"
                    />
                  </label>

                  <label className="block text-sm">
                    <span className="font-medium text-[#141917]">Exact pickup address *</span>
                    <input
                      type="text"
                      required
                      value={pickupAddress}
                      onChange={(e) => setPickupAddress(e.target.value)}
                      placeholder="Street, building, entrance"
                      className="mt-1.5 block h-11 w-full px-3 text-sm"
                    />
                  </label>

                  <label className="block text-sm">
                    <span className="font-medium text-[#141917]">Neighborhood or area *</span>
                    <input
                      type="text"
                      required
                      value={pickupAreaHint}
                      onChange={(e) => setPickupAreaHint(e.target.value)}
                      placeholder="Locality shown publicly prior to NGO claim"
                      className="mt-1.5 block h-11 w-full px-3 text-sm"
                    />
                  </label>

                  <label className="block text-sm">
                    <span className="font-medium text-[#141917]">Latitude *</span>
                    <input
                      type="number"
                      step="any"
                      required
                      value={pickupLat}
                      onChange={(e) => setPickupLat(e.target.value)}
                      className="mt-1.5 block h-11 w-full px-3 text-sm tabular-nums"
                    />
                  </label>

                  <div className="flex items-end gap-2">
                    <label className="block flex-1 text-sm">
                      <span className="font-medium text-[#141917]">Longitude *</span>
                      <input
                        type="number"
                        step="any"
                        required
                        value={pickupLng}
                        onChange={(e) => setPickupLng(e.target.value)}
                        className="mt-1.5 block h-11 w-full px-3 text-sm tabular-nums"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={useBrowserLocation}
                      className="inline-flex h-11 items-center gap-1.5 rounded-lg border border-[#C4C9C5] bg-[#F4F5F4] px-3.5 text-sm font-medium text-[#141917] hover:border-[#134E32] hover:bg-white"
                    >
                      <MapPin className="h-4 w-4 text-[#134E32]" strokeWidth={1.75} aria-hidden="true" />
                      Locate
                    </button>
                  </div>

                  <label className="block text-sm">
                    <span className="font-medium text-[#141917]">Pickup window opens *</span>
                    <input
                      type="datetime-local"
                      required
                      value={windowStart}
                      onChange={(e) => setWindowStart(e.target.value)}
                      className="mt-1.5 block h-11 w-full px-3 text-sm tabular-nums"
                    />
                  </label>

                  <label className="block text-sm">
                    <span className="font-medium text-[#141917]">Pickup deadline *</span>
                    <input
                      type="datetime-local"
                      required
                      value={pickupDeadline}
                      onChange={(e) => setPickupDeadline(e.target.value)}
                      className="mt-1.5 block h-11 w-full px-3 text-sm tabular-nums"
                    />
                    {fieldErrors.pickup_deadline && (
                      <span className="text-xs text-[#991B1B]">{fieldErrors.pickup_deadline[0]}</span>
                    )}
                  </label>
                </div>
              </section>

              {error && (
                <div role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]">
                  {error}
                </div>
              )}

              {authPrompt && (
                <div role="alert" className="rounded-xl border border-[#BBF7D0] bg-[#ECFDF3] p-5 text-sm text-[#14532D] space-y-3">
                  <div className="font-semibold">
                    {emailSentNotice
                      ? `Donation offer sent to ${emailSentNotice.recipient} — sign in to publish live batch & unlock NGO/buyer claims`
                      : `Details & photo saved — Sign in to publish live batch & notify ${SUPPORT_EMAIL}`}
                  </div>
                  <p className="text-xs text-[#166534]">
                    All entered food items, veg/non-veg classification, weights, expiry times, and photo screening results are safely staged. Sign in now to submit cleanly for direct NGO (&lt;5 km) or walk-in buyer pickup.
                  </p>
                  {emailSentNotice && (
                    <a
                      href={emailSentNotice.mailto_url}
                      className="inline-block text-xs font-semibold text-[#134E32] underline"
                    >
                      Open pre-filled donation summary in Gmail / mail app →
                    </a>
                  )}
                  <div className="flex flex-wrap gap-3">
                    <Link
                      href="/login?next=/donate"
                      className="inline-flex min-h-10 items-center rounded-lg bg-[#134E32] px-4 text-xs font-medium text-white hover:bg-[#0D3824]"
                    >
                      Sign in &amp; finish submit
                    </Link>
                    <Link
                      href="/login?tab=donor&next=/donate"
                      className="inline-flex min-h-10 items-center rounded-lg border border-[#134E32] bg-white px-4 text-xs font-medium text-[#134E32] hover:bg-[#F4F5F4]"
                    >
                      Verify new shop / donor
                    </Link>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap justify-end gap-3">
                <button
                  type="button"
                  disabled={busy}
                  onClick={(e) => handleSubmit(e, false)}
                  className="min-h-11 rounded-lg border border-[#C4C9C5] bg-white px-5 text-sm font-medium text-[#141917] hover:border-[#134E32]"
                >
                  Save draft
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-11 rounded-lg bg-[#134E32] px-6 text-sm font-medium text-white hover:bg-[#0D3824] disabled:opacity-50"
                >
                  {busy ? "Submitting..." : "Submit for review"}
                </button>
              </div>
            </form>

            <aside className="space-y-5 lg:col-span-4 lg:sticky lg:top-24">
              <div className="overflow-hidden rounded-2xl border border-[#DCE0DD] bg-white shadow-sm">
                <div className="relative h-36 w-full border-b border-[#DCE0DD]">
                  <img
                    src="/images/food-inspection.webp"
                    alt="Collecting NGO staff verifying seal and probe temperature on stainless gastronorm trays"
                    className="h-full w-full object-cover object-top"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0E2218]/85 via-[#0E2218]/20 to-transparent"
                  />
                  <p className="absolute bottom-3 left-5 right-5 font-num text-xs font-medium text-[#EAF1EC]">
                    EXIF Stripped · 5 km Radius Match · Physical Audit
                  </p>
                </div>
                <div className="p-6 space-y-4">
                <div className="flex items-center gap-2 text-sm font-medium text-[#134E32]">
                  <ShieldCheck className="h-4 w-4" strokeWidth={1.75} />
                  Mandatory Safety Protocol
                </div>
                <ul className="space-y-2.5 text-xs leading-relaxed text-[#48504B]">
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#134E32]" strokeWidth={2} />
                    <span>Photo uploads automatically strip GPS EXIF metadata before reaching NGO coordinators.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#134E32]" strokeWidth={2} />
                    <span>Exact street address stays private until an NGO within 5 km confirms pickup ETA.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#134E32]" strokeWidth={2} />
                    <span>Direct NGO staff or walk-in buyers verify all 5/5 checks (Cold ≤ 5.0°C / Hot ≥ 60.0°C) in person before OTP handover.</span>
                  </li>
                </ul>
                </div>
              </div>

              <div className="rounded-2xl border border-[#DCE0DD] bg-[#EAECEB] p-5 space-y-2 text-xs">
                <div className="font-medium text-[#141715]">Need urgent donor coordination?</div>
                <p className="text-[#48504B]">
                  Large event excess or cold-chain transport questions are routed directly to the RescueByte owner.
                </p>
                <a
                  href={`mailto:${SUPPORT_EMAIL}?subject=RescueByte%20Donor%20Dispatch%20Assistance`}
                  className="inline-flex items-center gap-1.5 pt-1 font-medium text-[#134E32] hover:underline"
                >
                  <Mail className="h-3.5 w-3.5" strokeWidth={1.75} />
                  {SUPPORT_EMAIL}
                </a>
              </div>
            </aside>
          </div>
      </div>
    </AppShell>
  );
}
