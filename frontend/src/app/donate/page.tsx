"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { MapPin, Upload } from "lucide-react";
import { apiFetch, ApiError } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import type { DonationDto } from "@/lib/types";
import { AppShell } from "@/components/app-shell";

function defaultDateTimeLocal(offsetHours: number): string {
  const d = new Date(Date.now() + offsetHours * 3600 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function DonateFoodPage() {
  const { session } = useAuth();
  const router = useRouter();

  const [foodName, setFoodName] = useState("");
  const [category, setCategory] = useState("Prepared Meals");
  const [dietType, setDietType] = useState<"vegetarian" | "non-vegetarian" | "egg" | "vegan">("vegetarian");
  const [storageForm, setStorageForm] = useState<"PREPARED" | "PACKAGED">("PREPARED");
  const [preparedAt, setPreparedAt] = useState(() => defaultDateTimeLocal(-1));
  const [useByAt, setUseByAt] = useState(() => defaultDateTimeLocal(6));
  const [storageMethod, setStorageMethod] = useState<"cold" | "hot" | "ambient">("cold");
  const [tempC, setTempC] = useState("4.5");
  const [tempUnknown, setTempUnknown] = useState(false);
  const [weightKg, setWeightKg] = useState("10");
  const [allergens, setAllergens] = useState("None declared");
  const [ingredients, setIngredients] = useState("");
  const [manufacturer, setManufacturer] = useState("");
  const [batchNumber, setBatchNumber] = useState("");
  const [originalExpiryAt, setOriginalExpiryAt] = useState(() => defaultDateTimeLocal(8));
  const [packagingCondition, setPackagingCondition] = useState("Sealed food-grade containers");
  const [pickupAddress, setPickupAddress] = useState("42 Residency Road, Ashok Nagar, Bengaluru");
  const [pickupAreaHint, setPickupAreaHint] = useState("Ashok Nagar");
  const [pickupLat, setPickupLat] = useState("12.9716");
  const [pickupLng, setPickupLng] = useState("77.5946");
  const [windowStart, setWindowStart] = useState(() => defaultDateTimeLocal(0));
  const [pickupDeadline, setPickupDeadline] = useState(() => defaultDateTimeLocal(3));
  const [photo, setPhoto] = useState<File | null>(null);
  const [noPhotoReason, setNoPhotoReason] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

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
        temperature_c: tempUnknown ? null : Number(tempC),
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
        no_photo_reason: photo ? null : noPhotoReason || null,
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
      }
      if (submitNow) {
        await apiFetch(`/api/v1/donations/${created.id}/submit`, { method: "POST" });
      }
      router.push(`/donations/${created.id}`);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        setFieldErrors(err.fieldErrors);
      } else {
        setError("Could not save donation listing.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="border-b border-[#E7E5E4] pb-4">
          <h1 className="text-2xl font-semibold text-[#1C2420]">List surplus food</h1>
          <p className="mt-1 text-sm text-[#5F6B63]">
            Donor-supplied handling facts are stored separately from AI advisory analysis and locked once claimed.
          </p>
        </div>

        {session?.user.role !== "DONOR" ? (
          <p className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-4 text-sm text-[#92400E]">
            Only verified DONOR accounts can submit food listings.
          </p>
        ) : (
          <form onSubmit={(e) => handleSubmit(e, true)} className="space-y-6 rounded-xl border border-[#E7E5E4] bg-white p-5 sm:p-6">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm">
                <span className="font-medium text-[#1C2420]">Food name *</span>
                <input
                  type="text"
                  required
                  value={foodName}
                  onChange={(e) => setFoodName(e.target.value)}
                  placeholder="Vegetable Biryani Trays"
                  className="mt-1 block h-11 w-full rounded-lg px-3 text-sm"
                />
              </label>

              <label className="block text-sm">
                <span className="font-medium text-[#1C2420]">Category *</span>
                <input
                  type="text"
                  required
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="mt-1 block h-11 w-full rounded-lg px-3 text-sm"
                />
              </label>

              <label className="block text-sm">
                <span className="font-medium text-[#1C2420]">Diet type *</span>
                <select
                  value={dietType}
                  onChange={(e) => setDietType(e.target.value as typeof dietType)}
                  className="mt-1 block h-11 w-full rounded-lg px-3 text-sm"
                >
                  <option value="vegetarian">Vegetarian</option>
                  <option value="vegan">Vegan</option>
                  <option value="egg">Egg</option>
                  <option value="non-vegetarian">Non-vegetarian</option>
                </select>
              </label>

              <label className="block text-sm">
                <span className="font-medium text-[#1C2420]">Prepared or packaged *</span>
                <select
                  value={storageForm}
                  onChange={(e) => setStorageForm(e.target.value as typeof storageForm)}
                  className="mt-1 block h-11 w-full rounded-lg px-3 text-sm"
                >
                  <option value="PREPARED">Prepared food</option>
                  <option value="PACKAGED">Packaged food</option>
                </select>
              </label>

              <label className="block text-sm">
                <span className="font-medium text-[#1C2420]">Preparation / manufacture time *</span>
                <input
                  type="datetime-local"
                  required
                  value={preparedAt}
                  onChange={(e) => setPreparedAt(e.target.value)}
                  className="mt-1 block h-11 w-full rounded-lg px-3 font-mono-tabular text-sm"
                />
              </label>

              <label className="block text-sm">
                <span className="font-medium text-[#1C2420]">Donor-declared use-by time *</span>
                <input
                  type="datetime-local"
                  required
                  value={useByAt}
                  onChange={(e) => setUseByAt(e.target.value)}
                  className="mt-1 block h-11 w-full rounded-lg px-3 font-mono-tabular text-sm"
                />
                {fieldErrors.use_by_at && <span className="text-xs text-[#B42318]">{fieldErrors.use_by_at[0]}</span>}
              </label>

              <label className="block text-sm">
                <span className="font-medium text-[#1C2420]">Storage method *</span>
                <select
                  value={storageMethod}
                  onChange={(e) => setStorageMethod(e.target.value as typeof storageMethod)}
                  className="mt-1 block h-11 w-full rounded-lg px-3 text-sm"
                >
                  <option value="cold">Cold-stored (≤ 7°C)</option>
                  <option value="ambient">Ambient</option>
                  <option value="hot">Hot-held (sent to admin review)</option>
                </select>
              </label>

              <div className="text-sm">
                <label className="block">
                  <span className="font-medium text-[#1C2420]">Temperature (°C)</span>
                  <input
                    type="number"
                    step="0.1"
                    disabled={tempUnknown}
                    value={tempC}
                    onChange={(e) => setTempC(e.target.value)}
                    className="mt-1 block h-11 w-full rounded-lg px-3 font-mono-tabular text-sm disabled:bg-[#F4F2ED]"
                  />
                </label>
                <label className="mt-2 inline-flex items-center gap-2 text-xs text-[#5F6B63]">
                  <input
                    type="checkbox"
                    checked={tempUnknown}
                    onChange={(e) => setTempUnknown(e.target.checked)}
                  />
                  Temperature unknown (sends listing to admin review)
                </label>
              </div>

              <label className="block text-sm">
                <span className="font-medium text-[#1C2420]">Weight (kg) *</span>
                <input
                  type="number"
                  step="0.1"
                  min="0.1"
                  required
                  value={weightKg}
                  onChange={(e) => setWeightKg(e.target.value)}
                  className="mt-1 block h-11 w-full rounded-lg px-3 font-mono-tabular text-sm"
                />
              </label>

              <label className="block text-sm">
                <span className="font-medium text-[#1C2420]">Allergens *</span>
                <input
                  type="text"
                  required
                  value={allergens}
                  onChange={(e) => setAllergens(e.target.value)}
                  className="mt-1 block h-11 w-full rounded-lg px-3 text-sm"
                />
              </label>
            </div>

            {storageForm === "PACKAGED" && (
              <div className="grid gap-4 rounded-lg border border-[#E7E5E4] bg-[#FAF9F6] p-4 sm:grid-cols-2">
                <label className="block text-sm sm:col-span-2">
                  <span className="font-medium text-[#1C2420]">Ingredients *</span>
                  <input
                    type="text"
                    required
                    value={ingredients}
                    onChange={(e) => setIngredients(e.target.value)}
                    className="mt-1 block h-11 w-full rounded-lg px-3 text-sm"
                  />
                </label>
                <label className="block text-sm">
                  <span className="font-medium text-[#1C2420]">Manufacturer *</span>
                  <input
                    type="text"
                    required
                    value={manufacturer}
                    onChange={(e) => setManufacturer(e.target.value)}
                    className="mt-1 block h-11 w-full rounded-lg px-3 text-sm"
                  />
                </label>
                <label className="block text-sm">
                  <span className="font-medium text-[#1C2420]">Batch number *</span>
                  <input
                    type="text"
                    required
                    value={batchNumber}
                    onChange={(e) => setBatchNumber(e.target.value)}
                    className="mt-1 block h-11 w-full rounded-lg px-3 font-mono-tabular text-sm"
                  />
                </label>
                <label className="block text-sm">
                  <span className="font-medium text-[#1C2420]">Original expiry *</span>
                  <input
                    type="datetime-local"
                    required
                    value={originalExpiryAt}
                    onChange={(e) => setOriginalExpiryAt(e.target.value)}
                    className="mt-1 block h-11 w-full rounded-lg px-3 font-mono-tabular text-sm"
                  />
                </label>
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm sm:col-span-2">
                <span className="font-medium text-[#1C2420]">Packaging condition *</span>
                <input
                  type="text"
                  required
                  value={packagingCondition}
                  onChange={(e) => setPackagingCondition(e.target.value)}
                  className="mt-1 block h-11 w-full rounded-lg px-3 text-sm"
                />
              </label>

              <label className="block text-sm">
                <span className="font-medium text-[#1C2420]">Exact pickup address (hidden until claimed) *</span>
                <input
                  type="text"
                  required
                  value={pickupAddress}
                  onChange={(e) => setPickupAddress(e.target.value)}
                  className="mt-1 block h-11 w-full rounded-lg px-3 text-sm"
                />
              </label>

              <label className="block text-sm">
                <span className="font-medium text-[#1C2420]">Approximate area (shown before claim) *</span>
                <input
                  type="text"
                  required
                  value={pickupAreaHint}
                  onChange={(e) => setPickupAreaHint(e.target.value)}
                  className="mt-1 block h-11 w-full rounded-lg px-3 text-sm"
                />
              </label>

              <label className="block text-sm">
                <span className="font-medium text-[#1C2420]">Latitude *</span>
                <input
                  type="number"
                  step="any"
                  required
                  value={pickupLat}
                  onChange={(e) => setPickupLat(e.target.value)}
                  className="mt-1 block h-11 w-full rounded-lg px-3 font-mono-tabular text-sm"
                />
              </label>

              <div className="flex items-end gap-2">
                <label className="block flex-1 text-sm">
                  <span className="font-medium text-[#1C2420]">Longitude *</span>
                  <input
                    type="number"
                    step="any"
                    required
                    value={pickupLng}
                    onChange={(e) => setPickupLng(e.target.value)}
                    className="mt-1 block h-11 w-full rounded-lg px-3 font-mono-tabular text-sm"
                  />
                </label>
                <button
                  type="button"
                  onClick={useBrowserLocation}
                  className="inline-flex h-11 items-center gap-1.5 rounded-lg border border-[#E7E5E4] bg-[#FAF9F6] px-3 text-xs font-medium text-[#1C2420] hover:bg-[#F4F2ED]"
                >
                  <MapPin className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                  Locate
                </button>
              </div>

              <label className="block text-sm">
                <span className="font-medium text-[#1C2420]">Pickup window start *</span>
                <input
                  type="datetime-local"
                  required
                  value={windowStart}
                  onChange={(e) => setWindowStart(e.target.value)}
                  className="mt-1 block h-11 w-full rounded-lg px-3 font-mono-tabular text-sm"
                />
              </label>

              <label className="block text-sm">
                <span className="font-medium text-[#1C2420]">Pickup deadline *</span>
                <input
                  type="datetime-local"
                  required
                  value={pickupDeadline}
                  onChange={(e) => setPickupDeadline(e.target.value)}
                  className="mt-1 block h-11 w-full rounded-lg px-3 font-mono-tabular text-sm"
                />
                {fieldErrors.pickup_deadline && (
                  <span className="text-xs text-[#B42318]">{fieldErrors.pickup_deadline[0]}</span>
                )}
              </label>
            </div>

            <div className="space-y-3 rounded-lg border border-[#E7E5E4] bg-[#FAF9F6] p-4">
              <label className="block text-sm">
                <span className="flex items-center gap-2 font-medium text-[#1C2420]">
                  <Upload className="h-4 w-4 text-[#14532D]" strokeWidth={1.5} aria-hidden="true" />
                  Food photo (JPEG, PNG, WebP — EXIF GPS stripped automatically)
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => setPhoto(e.target.files?.[0] || null)}
                  className="mt-2 block w-full rounded-lg bg-white px-3 py-2 text-xs"
                />
              </label>
              {!photo && (
                <label className="block text-sm">
                  <span className="font-medium text-[#1C2420]">Reason if no photo (sends listing to admin review)</span>
                  <input
                    type="text"
                    value={noPhotoReason}
                    onChange={(e) => setNoPhotoReason(e.target.value)}
                    placeholder="Optional if photo uploaded"
                    className="mt-1 block h-11 w-full rounded-lg px-3 text-sm"
                  />
                </label>
              )}
              {fieldErrors.photo && <span className="text-xs text-[#B42318]">{fieldErrors.photo[0]}</span>}
            </div>

            {error && (
              <div role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF3F2] px-4 py-3 text-xs text-[#B42318]">
                {error}
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={(e) => handleSubmit(e, false)}
                className="min-h-11 rounded-lg border border-[#E7E5E4] bg-white px-4 text-sm font-medium text-[#1C2420] hover:bg-[#F4F2ED]"
              >
                Save draft
              </button>
              <button
                type="submit"
                disabled={busy}
                className="min-h-11 rounded-lg bg-[#14532D] px-5 text-sm font-medium text-white hover:bg-[#166534] disabled:opacity-50"
              >
                {busy ? "Submitting..." : "Submit for review"}
              </button>
            </div>
          </form>
        )}
      </div>
    </AppShell>
  );
}
