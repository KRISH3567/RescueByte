export const IST_TZ = "Asia/Kolkata";

export function formatIST(isoString: string | null | undefined): string {
  if (!isoString) return "—";
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: IST_TZ,
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(d);
}

export function formatTimeRemaining(targetIso: string | null | undefined, serverOffsetMs = 0): string {
  if (!targetIso) return "—";
  const target = new Date(targetIso).getTime();
  if (Number.isNaN(target)) return "—";
  const now = Date.now() + serverOffsetMs;
  const diffMin = Math.floor((target - now) / 60000);
  if (diffMin <= 0) return "Elapsed";
  if (diffMin < 60) return `${diffMin}m left`;
  const h = Math.floor(diffMin / 60);
  const m = diffMin % 60;
  return `${h}h ${m.toString().padStart(2, "0")}m left`;
}

export function formatDistanceKm(km: number | null | undefined): string {
  if (km === null || km === undefined) return "—";
  return `${km.toFixed(2)} km straight-line`;
}

export function toLocalDateInputValue(date: Date, tz = IST_TZ): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const map: Record<string, string> = {};
  for (const p of parts) map[p.type] = p.value;
  return `${map.year}-${map.month}-${map.day}`;
}

export const STATUS_META: Record<
  string,
  { label: string; tone: "neutral" | "forest" | "amber" | "error" }
> = {
  DRAFT: { label: "Draft", tone: "neutral" },
  PENDING_REVIEW: { label: "Admin review", tone: "amber" },
  AVAILABLE: { label: "Available", tone: "forest" },
  REJECTED: { label: "Rejected", tone: "error" },
  CLAIMED: { label: "Claimed", tone: "amber" },
  INSPECTION_PASSED: { label: "Inspection passed", tone: "forest" },
  REJECTED_AT_PICKUP: { label: "Rejected at pickup", tone: "error" },
  PICKED_UP: { label: "Picked up", tone: "forest" },
  COMPLETED: { label: "Completed", tone: "forest" },
  DELIVERY_FAILED: { label: "Delivery failed", tone: "error" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
  EXPIRED: { label: "Expired", tone: "neutral" },
};
