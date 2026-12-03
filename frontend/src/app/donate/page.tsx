"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { MapPin } from "lucide-react";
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
        clearPendingPhoto();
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
      <div className="mx-auto max-w-3xl space-y-8">
        <div className="border-b border-[#DCE0DD] pb-5">
          <h1 className="font-display text-3xl font-medium tracking-[-0.02em] text-[#141715]">
            List surplus food & proof of donation
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#48504B]">
            Enter batch handling details and attach a food tray photo as donation proof. Exact pickup addresses stay private until an NGO claims the batch.
          </p>
          {session?.organization && session.user.role === "DONOR" && (
            <p className="mt-2 text-xs font-medium text-[#134E32]">
              Verified donor shop: {session.organization.name}
              {session.organization.fssai_number ? ` · Ref ${session.organization.fssai_number}` : ""}
            </p>
          )}
        </div>

        {session?.user.role !== "DONOR" ? (
          <div className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-4 text-sm font-medium text-[#92400E] space-y-2">
            <p>Only verified donor shop accounts can submit batches to NGOs and call pickup volunteers.</p>
            <a href="/login?tab=donor" className="inline-block text-xs font-semibold text-[#134E32] underline">
              Verify your shop or switch to a donor account →
            </a>
          </div>
        ) : (
          <form onSubmit={(e) => handleSubmit(e, true)} className="space-y-8">
            <PhotoScanUpload
              file={photo}
              previewUrl={photoPreview}
              onSelectFile={(f, url) => {
                setPhoto(f);
                setPhotoPreview(url);
              }}
              persistToSession
              title="Food photo (proof of donation)"
              subtitle="Scan from a camera or upload from disk. EXIF metadata is stripped automatically before review."
            />

            {!photo && (
              <label className="block text-sm">
                <span className="font-medium text-[#141917]">
                  Reason if no photo is available (places batch in review)
                </span>
                <input
                  type="text"
                  value={noPhotoReason}
                  onChange={(e) => setNoPhotoReason(e.target.value)}
                  placeholder="Optional when a photo is attached"
                  className="mt-1.5 block h-11 w-full px-3 text-sm"
                />
              </label>
            )}
            {fieldErrors.photo && <span className="text-xs text-[#991B1B]">{fieldErrors.photo[0]}</span>}

            <div className="border border-[#DCE0DD] bg-[#FFFFFF] space-y-6 rounded-xl p-6">
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm">
                  <span className="font-medium text-[#141917]">Food name *</span>
                  <input
                    type="text"
                    required
                    value={foodName}
                    onChange={(e) => setFoodName(e.target.value)}
                    placeholder="Vegetable Biryani Trays"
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
                    className="mt-1.5 block h-11 w-full px-3 text-sm"
                  />
                </label>

                <label className="block text-sm">
                  <span className="font-medium text-[#141917]">Diet type *</span>
                  <select
                    value={dietType}
                    onChange={(e) => setDietType(e.target.value as typeof dietType)}
                    className="mt-1.5 block h-11 w-full bg-[#FFFFFF] px-3 text-sm text-[#141917]"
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
                    className="mt-1.5 block h-11 w-full bg-[#FFFFFF] px-3 text-sm text-[#141917]"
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
                    className="mt-1.5 block h-11 w-full bg-[#FFFFFF] px-3 text-sm text-[#141917]"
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
                      className="mt-1.5 block h-11 w-full px-3 text-sm tabular-nums disabled:opacity-45"
                    />
                  </label>
                  <label className="mt-2 inline-flex items-center gap-2 text-xs text-[#4A554E]">
                    <input
                      type="checkbox"
                      checked={tempUnknown}
                      onChange={(e) => setTempUnknown(e.target.checked)}
                    />
                    Temperature unknown (sends listing to review)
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
                    className="inline-flex h-11 items-center gap-1.5 rounded-lg border border-[#D8D4CC] bg-[#EFECE6] px-3.5 text-sm font-medium text-[#141917] hover:border-[rgba(247,243,234,0.34)]"
                  >
                    <MapPin className="h-4 w-4 text-[#134E32]" strokeWidth={1.5} aria-hidden="true" />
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
            </div>

            {error && (
              <div role="alert" className="rounded-lg bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 text-sm text-[#991B1B]">
                {error}
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={(e) => handleSubmit(e, false)}
                className="min-h-11 rounded-lg border border-[#D8D4CC] bg-[#FFFFFF] px-5 text-sm font-medium text-[#141917] hover:border-[rgba(247,243,234,0.34)]"
              >
                Save draft
              </button>
              <button
                type="submit"
                disabled={busy}
                className="min-h-11 rounded-lg bg-[#134E32] px-6 text-sm font-semibold text-[#FFFFFF] hover:bg-[#0D3824] disabled:opacity-50"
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
