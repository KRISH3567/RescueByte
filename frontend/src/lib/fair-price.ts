/**
 * Strictly capped 0%–40% surplus food price calculator (per RescueByte v2.0 policy).
 * Free = Rs 0/kg; Discounted max ceiling = 40% of retail/MRP per kg.
 */
export interface FairPriceBand {
  weightKg: number;
  retailPerKgInr: number;
  maxAskingPerKgInr: number;
  decay25PerKgInr: number;
  totalRetailInr: number;
  maxTotalAskingInr: number;
  perServingCeilingInr: number;
}

export function clampTo40Percent(askingPerKg: number, retailPerKg: number, ocrMrpPerKg?: number | null): number {
  const effectiveRetail = ocrMrpPerKg && ocrMrpPerKg > 0 ? Math.min(retailPerKg, ocrMrpPerKg) : retailPerKg;
  if (!Number.isFinite(askingPerKg) || askingPerKg <= 0 || effectiveRetail <= 0) {
    return 0;
  }
  const hardMax = Math.round(effectiveRetail * 0.4 * 100) / 100;
  return Math.min(Math.round(askingPerKg * 100) / 100, hardMax);
}

export function estimateFairPriceBand(
  weightKgRaw: number,
  storageForm: string,
  retailOverridePerKg?: number,
): FairPriceBand {
  const weightKg = Number.isFinite(weightKgRaw) && weightKgRaw > 0 ? weightKgRaw : 10;
  const isPackaged = storageForm.toUpperCase() === "PACKAGED";
  const defaultRetailRate = isPackaged ? 100 : 140;
  const retailPerKgInr =
    retailOverridePerKg !== undefined && Number.isFinite(retailOverridePerKg) && retailOverridePerKg >= 0
      ? Math.round(retailOverridePerKg * 100) / 100
      : defaultRetailRate;

  const maxAskingPerKgInr = Math.round(retailPerKgInr * 0.4 * 100) / 100;
  const decay25PerKgInr = Math.round(retailPerKgInr * 0.25 * 100) / 100;
  const totalRetailInr = Math.round(weightKg * retailPerKgInr * 100) / 100;
  const maxTotalAskingInr = Math.round(weightKg * maxAskingPerKgInr * 100) / 100;
  const servings = Math.max(1, weightKg / 0.4);

  return {
    weightKg,
    retailPerKgInr,
    maxAskingPerKgInr,
    decay25PerKgInr,
    totalRetailInr,
    maxTotalAskingInr,
    perServingCeilingInr: Math.max(0, Math.round((maxTotalAskingInr / servings) * 10) / 10),
  };
}
