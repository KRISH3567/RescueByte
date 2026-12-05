"use client";

import React, { useState } from "react";
import { apiFetch, ApiError } from "@/lib/api-client";

export function InspectionForm({
  donationId,
  defaultWeightKg,
  defaultTempC,
  storageMethod = "cold",
  allowProbeWaiver = false,
  onSubmitted,
}: {
  donationId: number;
  defaultWeightKg: number;
  defaultTempC: number | null;
  storageMethod?: "cold" | "hot" | "ambient";
  allowProbeWaiver?: boolean;
  onSubmitted: () => void;
}) {
  const [visualOk, setVisualOk] = useState(true);
  const [odourOk, setOdourOk] = useState(true);
  const [packagingOk, setPackagingOk] = useState(true);
  const [labelOk, setLabelOk] = useState(true);
  const [tempOk, setTempOk] = useState(true);
  const [tempC, setTempC] = useState(
    defaultTempC !== null ? String(defaultTempC) : allowProbeWaiver ? "" : "4.5",
  );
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
    { key: "visual", label: "Visual appearance clean (no spoilage or contamination)", val: visualOk, set: setVisualOk },
    { key: "odour", label: "Odour normal (no sour or off smell)", val: odourOk, set: setOdourOk },
    { key: "packaging", label: "Packaging intact and hygienic handling", val: packagingOk, set: setPackagingOk },
    { key: "label", label: "Label complete (item, prep/use-by, dietary category)", val: labelOk, set: setLabelOk },
    { key: "temp", label: "Temperature safe (Cold ≤ 5.0 °C / Hot ≥ 60.0 °C)", val: tempOk, set: setTempOk },
  ];

  const numericTemp = tempC.trim() ? Number(tempC) : null;
  const thermalBreach =
    (storageMethod === "cold" &&
      ((numericTemp === null && !allowProbeWaiver) || (numericTemp !== null && (Number.isNaN(numericTemp) || numericTemp > 5.0)))) ||
    (storageMethod === "hot" &&
      ((numericTemp === null && !allowProbeWaiver) || (numericTemp !== null && (Number.isNaN(numericTemp) || numericTemp < 60.0))));

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-5 rounded-xl border border-[#E5E2DC] bg-[#FFFFFF] p-5 sm:p-6"
    >
      <div className="border-b border-[#E5E2DC] pb-3">
        <h3 className="text-lg font-medium text-[#141917]">Direct 5/5 on-site physical audit</h3>
        <p className="mt-1 text-sm text-[#4A554E]">
          {allowProbeWaiver
            ? "Walk-in / sealed counter pickup: verify visual, odour, seal, label, and cool/hot feel (digital probe optional). Any UNFIT_REJECT requires defect details (10+ chars) and triggers escrow refund."
            : "Collecting NGO staff must verify all 5 physical checks with numeric probe temp (Cold ≤ 5.0 °C / Hot ≥ 60.0 °C). Any fail blocks handover, tags disposal, and triggers auto-refund."}
        </p>
      </div>
      {thermalBreach && (
        <div role="alert" className="rounded-lg border border-[#FCD34D] bg-[#FFFBEB] px-3.5 py-2.5 text-xs text-[#92400E]">
          Probe threshold alert ({storageMethod}): Cold food must read ≤ 5.0 °C and hot food ≥ 60.0 °C, or record UNFIT_REJECT.
        </div>
      )}

      <div className="divide-y divide-[#E5E2DC]">
        {checks.map((c) => (
          <div
            key={c.key}
            role="group"
            aria-label={c.label}
            className="flex flex-col justify-between gap-3 py-3 sm:flex-row sm:items-center"
          >
            <span className="text-sm text-[#141917]">{c.label}</span>
            <div className="flex shrink-0 gap-2">
              <button
                type="button"
                onClick={() => c.set(true)}
                className={`min-h-11 min-w-20 rounded-lg px-3.5 text-sm font-medium ${
                  c.val
                    ? "bg-[#134E32] text-[#FFFFFF]"
                    : "bg-[#EFECE6] text-[#4A554E] hover:text-[#141917]"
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
                className={`min-h-11 min-w-20 rounded-lg px-3.5 text-sm font-medium ${
                  !c.val
                    ? "bg-[#F87171] text-[#FFFFFF]"
                    : "bg-[#EFECE6] text-[#4A554E] hover:text-[#141917]"
                }`}
              >
                Fail
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="font-medium text-[#141917]">Measured temp (°C)</span>
          <input
            type="number"
            step="0.1"
            value={tempC}
            onChange={(e) => setTempC(e.target.value)}
            className="mt-1.5 block h-11 w-full px-3 text-sm tabular-nums"
          />
        </label>
        <label className="block text-sm">
          <span className="font-medium text-[#141917]">Measured weight (kg)</span>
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
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="font-medium text-[#141917]">Inspection decision</span>
          <select
            value={effectiveFit}
            disabled={anyFailed}
            onChange={(e) => setFitDecision(e.target.value as "FIT_TO_EAT" | "UNFIT_REJECT")}
            className="mt-1.5 block h-11 w-full bg-[#FFFFFF] px-3 text-sm text-[#141917]"
          >
            <option value="FIT_TO_EAT">Pass inspection (fit for pickup)</option>
            <option value="UNFIT_REJECT">Block pickup (reject batch)</option>
          </select>
        </label>
        <label className="block text-sm">
          <span className="font-medium text-[#141917]">Evidence photo (optional)</span>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => setPhoto(e.target.files?.[0] || null)}
            className="mt-1.5 block h-11 w-full px-2.5 py-2 text-xs"
          />
        </label>
      </div>

      <label className="block text-sm">
        <span className="font-medium text-[#141917]">
          Inspection notes {effectiveFit === "UNFIT_REJECT" ? "(reason required)" : ""}
        </span>
        <textarea
          rows={2}
          required
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Record observed condition, container seal, and measured temperature"
          className="mt-1.5 block w-full px-3 py-2.5 text-sm"
        />
      </label>

      {error && (
        <p role="alert" className="rounded-lg bg-[#FEF2F2] border border-[#FECACA] px-3.5 py-2.5 text-xs text-[#991B1B]">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={submitting}
        className={`min-h-11 w-full rounded-lg px-4 text-sm font-semibold ${
          effectiveFit === "UNFIT_REJECT"
            ? "bg-[#F87171] text-[#FFFFFF] hover:opacity-90"
            : "bg-[#134E32] text-[#FFFFFF] hover:bg-[#0D3824]"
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
