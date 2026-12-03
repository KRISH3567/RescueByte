"use client";

import React, { useState } from "react";
import { apiFetch, ApiError } from "@/lib/api-client";

export function InspectionForm({
  donationId,
  defaultWeightKg,
  defaultTempC,
  onSubmitted,
}: {
  donationId: number;
  defaultWeightKg: number;
  defaultTempC: number | null;
  onSubmitted: () => void;
}) {
  const [visualOk, setVisualOk] = useState(true);
  const [odourOk, setOdourOk] = useState(true);
  const [packagingOk, setPackagingOk] = useState(true);
  const [labelOk, setLabelOk] = useState(true);
  const [tempOk, setTempOk] = useState(true);
  const [tempC, setTempC] = useState(defaultTempC !== null ? String(defaultTempC) : "4.5");
  const [weightKg, setWeightKg] = useState(String(defaultWeightKg));
  const [fitDecision, setFitDecision] = useState<"FIT_TO_EAT" | "UNFIT_REJECT">("FIT_TO_EAT");
  const [notes, setNotes] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const anyFailed = !visualOk || !odourOk || !packagingOk || !labelOk || !tempOk;
  const effectiveFit = anyFailed ? "UNFIT_REJECT" : fitDecision;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const payload = {
        visual_ok: visualOk,
        odour_ok: odourOk,
        packaging_handling_ok: packagingOk,
        label_complete_ok: labelOk,
        temperature_c: tempC.trim() ? Number(tempC) : null,
        temperature_ok: tempOk,
        measured_weight_kg: Number(weightKg),
        fit_decision: effectiveFit,
        notes:
          notes.trim() ||
          (effectiveFit === "FIT_TO_EAT"
            ? "All physical checks passed."
            : "Failed physical inspection."),
      };
      if (photo) {
        const fd = new FormData();
        fd.append("payload_json", JSON.stringify(payload));
        fd.append("evidence_photo", photo);
        await apiFetch(`/api/v1/donations/${donationId}/inspection`, {
          method: "POST",
          body: fd,
        });
      } else {
        await apiFetch(`/api/v1/donations/${donationId}/inspection`, {
          method: "POST",
          body: JSON.stringify(payload),
        });
      }
      onSubmitted();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to submit inspection.");
    } finally {
      setSubmitting(false);
    }
  };

  const checks = [
    { key: "visual", label: "Visual appearance clean (no spoilage/contamination)", val: visualOk, set: setVisualOk },
    { key: "odour", label: "Odour normal (no sour or off smell)", val: odourOk, set: setOdourOk },
    { key: "packaging", label: "Packaging intact and hygienic handling", val: packagingOk, set: setPackagingOk },
    { key: "label", label: "Label complete (item, prep/use-by, veg/non-veg)", val: labelOk, set: setLabelOk },
    { key: "temp", label: "Temperature within safe holding limits", val: tempOk, set: setTempOk },
  ];

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-4 border border-[rgba(243,239,230,0.16)] bg-[#11100D] p-4 sm:p-5"
    >
      <div className="border-b border-[rgba(243,239,230,0.12)] pb-3">
        <span className="font-mono-tabular text-[11px] uppercase tracking-[0.2em] text-[#C9A461]">
          Mandatory Gate
        </span>
        <h3 className="mt-1 font-display text-lg text-[#F3EFE6]">Physical pickup inspection</h3>
        <p className="mt-1 text-xs text-[#9E978B]">
          Every mandatory check must pass before a handover code can be generated. Any failure blocks pickup.
        </p>
      </div>

      <div className="space-y-2">
        {checks.map((c) => (
          <div
            key={c.key}
            role="group"
            aria-label={c.label}
            className="flex flex-col justify-between gap-2 border border-[rgba(243,239,230,0.14)] bg-[#0D0C0A] p-3 sm:flex-row sm:items-center"
          >
            <span className="text-sm text-[#F3EFE6]">{c.label}</span>
            <div className="flex shrink-0 gap-2">
              <button
                type="button"
                onClick={() => c.set(true)}
                className={`min-h-11 min-w-20 border px-3 text-xs font-medium ${
                  c.val
                    ? "border-[#C9A461] bg-[#C9A461] text-[#0D0C0A]"
                    : "border-[rgba(243,239,230,0.2)] bg-[#11100D] text-[#9E978B]"
                }`}
              >
                Pass
              </button>
              <button
                type="button"
                onClick={() => {
                  c.set(false);
                  setFitDecision("UNFIT_REJECT");
                }}
                className={`min-h-11 min-w-20 border px-3 text-xs font-medium ${
                  !c.val
                    ? "border-[#F87171] bg-[#F87171] text-[#0D0C0A]"
                    : "border-[rgba(243,239,230,0.2)] bg-[#11100D] text-[#9E978B]"
                }`}
              >
                Fail
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="font-medium text-[#F3EFE6]">Measured temp (°C)</span>
          <input
            type="number"
            step="0.1"
            value={tempC}
            onChange={(e) => setTempC(e.target.value)}
            className="mt-1 block h-11 w-full px-3 font-mono-tabular text-sm"
          />
        </label>
        <label className="block text-sm">
          <span className="font-medium text-[#F3EFE6]">Measured weight (kg)</span>
          <input
            type="number"
            step="0.1"
            min="0.1"
            required
            value={weightKg}
            onChange={(e) => setWeightKg(e.target.value)}
            className="mt-1 block h-11 w-full px-3 font-mono-tabular text-sm"
          />
        </label>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="font-medium text-[#F3EFE6]">Fit decision</span>
          <select
            value={effectiveFit}
            disabled={anyFailed}
            onChange={(e) => setFitDecision(e.target.value as "FIT_TO_EAT" | "UNFIT_REJECT")}
            className="mt-1 block h-11 w-full bg-[#11100D] px-3 text-sm text-[#F3EFE6]"
          >
            <option value="FIT_TO_EAT">FIT_TO_EAT — Pass inspection</option>
            <option value="UNFIT_REJECT">UNFIT_REJECT — Block pickup</option>
          </select>
        </label>
        <label className="block text-sm">
          <span className="font-medium text-[#F3EFE6]">Evidence photo (optional)</span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => setPhoto(e.target.files?.[0] || null)}
            className="mt-1 block h-11 w-full px-2 py-2 text-xs"
          />
        </label>
      </div>

      <label className="block text-sm">
        <span className="font-medium text-[#F3EFE6]">
          Inspection notes {effectiveFit === "UNFIT_REJECT" ? "(reason required)" : ""}
        </span>
        <textarea
          rows={2}
          required
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Record observed condition, container seal, and measured temperature"
          className="mt-1 block w-full px-3 py-2 text-sm"
        />
      </label>

      {error && (
        <p role="alert" className="border border-[rgba(248,113,113,0.4)] bg-[#181612] px-3 py-2 text-xs text-[#F87171]">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={submitting}
        className={`min-h-11 w-full border px-4 text-xs font-semibold uppercase tracking-[0.16em] ${
          effectiveFit === "UNFIT_REJECT"
            ? "border-[#F87171] bg-[#F87171] text-[#0D0C0A] hover:opacity-90"
            : "border-[#C9A461] bg-[#C9A461] text-[#0D0C0A] hover:bg-[#D6B472]"
        }`}
      >
        {submitting
          ? "Recording inspection..."
          : effectiveFit === "UNFIT_REJECT"
            ? "Reject food and block pickup"
            : "Pass inspection"}
      </button>
    </form>
  );
}
