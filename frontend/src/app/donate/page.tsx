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
import type { DonationDto } from "@/lib/types";
import { AppShell } from "@/components/app-shell";
import { PhotoScanUpload } from "@/components/PhotoScanUpload";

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
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const staged = loadPendingPhoto();
    if (staged) {
      try {
        setPhoto(pendingPhotoToFile(staged));
        setPhotoPreview(staged.dataUrl);
      } catch {
        // ignore corrupted payload
      }
    }
  }, []);

  useEffect(() => {
    if (!session?.organization) return;
    setPickupAddress((prev) => prev || session.organization.address || "");
    setPickupAreaHint((prev) => prev || session.organization.area_hint || "");
    setPickupLat((prev) => prev || String(session.organization.latitude ?? ""));
    setPickupLng((prev) => prev || String(session.organization.longitude ?? ""));
  }, [session]);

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

  const handleSubmit = async (e: React.FormEvent, submitNow: boolean) => {
    e.preventDefault();
    setError("");
    setFieldErrors({});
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
        submit_now: submitNow,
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
    <AppShell fullBleed>
      <section className="w-full border-b border-white/10 bg-[#10281B] text-[#F4F6F4]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-end justify-between gap-6 px-6 py-9 lg:px-8">
          <div className="max-w-2xl space-y-2">
            <p className="font-num text-xs font-medium tracking-[0.04em] uppercase text-[#C4D6CC]">
              Donor Intake · Step-by-Step Verification
            </p>
            <h1 className="font-display text-3xl font-medium leading-tight tracking-[-0.025em] text-white sm:text-4xl">
              Post a real surplus food batch
            </h1>
            <p className="text-sm text-[#D8E3DC]">
              Enter your kitchen’s exact measured weights, storage temperature, and sealed container proof. Verified NGOs within 5 km see your batch once cleared.
            </p>
          </div>
          {session && (
            <div className="rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-xs">
              <div className="text-[#BCE0CA]">Verified Donor Kitchen</div>
              <div className="mt-0.5 font-medium text-white">{session.organization.name}</div>
              <div className="mt-0.5 font-num text-[#E59F3E]">{session.organization.area_hint}</div>
            </div>
          )}
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-6 py-8 lg:px-8">
        {session && session.user.role !== "DONOR" && (
          <div className="mb-6 rounded-2xl border border-[#DCE0DD] bg-white p-6 text-sm text-[#48504B] shadow-sm">
            Only Donor accounts can submit surplus food listings. Signed in as{" "}
            <span className="font-medium text-[#141715]">{session.user.full_name}</span> ({session.user.role}).{" "}
            <Link href="/dispatch" className="font-medium text-[#134E32] hover:underline">
              Open Live Dispatch instead →
            </Link>
          </div>
        )}

        {session && session.user.role === "DONOR" && (
          <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
            <form onSubmit={(e) => handleSubmit(e, true)} className="space-y-6 lg:col-span-8">
              <PhotoScanUpload
                file={photo}
                previewUrl={photoPreview}
                onSelectFile={(f, url) => {
                  setPhoto(f);
                  setPhotoPreview(url);
                }}
                persistToSession
                title="1. Food tray photo proof"
                subtitle="Take a fresh camera photo or upload from disk. EXIF GPS metadata is stripped automatically before review."
              />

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

              <section className="rounded-2xl border border-[#DCE0DD] bg-white p-6 shadow-sm space-y-6">
                <div className="border-b border-[#DCE0DD] pb-3">
                  <h2 className="font-display text-lg font-medium text-[#141715]">
                    2. Batch details & food safety facts
                  </h2>
                  <p className="mt-0.5 text-xs text-[#48504B]">
                    All fields represent exact current batch quantities—no prefilled demo estimates.
                  </p>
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
                      <option value="cold">Cold-stored (at or below 7°C)</option>
                      <option value="ambient">Ambient room temperature</option>
                      <option value="hot">Hot-held (sent to admin review)</option>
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
              <div className="rounded-2xl border border-[#DCE0DD] bg-white p-6 shadow-sm space-y-4">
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
                    <span>Volunteer inspection verifies packaging seal, odor, and temperature in person before handover OTP.</span>
                  </li>
                </ul>
              </div>

              <div className="rounded-2xl border border-[#DCE0DD] bg-[#EAECEB] p-5 space-y-2 text-xs">
                <div className="font-medium text-[#141715]">Need urgent donor coordination?</div>
                <p className="text-[#48504B]">
                  Large event excess or cold-chain transport questions are routed directly to the RescueByte owner.
                </p>
                <a
                  href="mailto:ks19782008@gmail.com?subject=RescueByte%20Donor%20Dispatch%20Assistance"
                  className="inline-flex items-center gap-1.5 pt-1 font-medium text-[#134E32] hover:underline"
                >
                  <Mail className="h-3.5 w-3.5" strokeWidth={1.75} />
                  ks19782008@gmail.com
                </a>
              </div>
            </aside>
          </div>
        )}
      </div>
    </AppShell>
  );
}
