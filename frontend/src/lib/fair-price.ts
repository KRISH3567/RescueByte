/**
 * Transparent fair-price estimator bridging small-business ingredient recovery
 * and NGO low-cost child meal distribution budgets.
 */
export interface FairPriceBand {
  weightKg: number;
  retailInr: number;
  ngoFloorInr: number;
  balancedInr: number;
  sellerCeilingInr: number;
  perServingInr: number;
}

const round10 = (val: number) => Math.max(10, Math.round(val / 10) * 10);

export function estimateFairPriceBand(
  weightKgRaw: number,
  storageForm: string,
): FairPriceBand {
  const weightKg = Number.isFinite(weightKgRaw) && weightKgRaw > 0 ? weightKgRaw : 10;
  const isPackaged = storageForm.toUpperCase() === "PACKAGED";

  const retailRate = isPackaged ? 110 : 160;
  const floorRate = isPackaged ? 35 : 45;
  const balancedRate = isPackaged ? 45 : 60;
  const ceilingRate = isPackaged ? 60 : 80;

  const balancedInr = round10(weightKg * balancedRate);
  const servings = Math.max(1, weightKg / 0.4); // 400g per meal benchmark

  return {
    weightKg,
    retailInr: round10(weightKg * retailRate),
    ngoFloorInr: round10(weightKg * floorRate),
    balancedInr,
    sellerCeilingInr: round10(weightKg * ceilingRate),
    perServingInr: Math.max(5, Math.round(balancedInr / servings)),
  };
}
