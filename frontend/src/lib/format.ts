export const IST_TZ = "Asia/Kolkata";
export const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL || "support@rescuebyte.org";

/** Strict open-redirect guard: allow only single-leading-slash relative paths without '//' or '\\'. */
export function sanitizeNextPath(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\")) {
    return null;
  }
  return trimmed;
}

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
  if (diffMin < 60) return `${diffMin} min left`;
  const h = Math.floor(diffMin / 60);
  const m = diffMin % 60;
  return `${h}h ${m.toString().padStart(2, "0")}m left`;
}

export function formatDistanceKm(km: number | null | undefined): string {
  if (km === null || km === undefined) return "—";
  return `${km.toFixed(1)} km away`;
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
  PENDING_REVIEW: { label: "Needs review", tone: "amber" },
  AVAILABLE: { label: "Available", tone: "forest" },
  REJECTED: { label: "Rejected", tone: "error" },
  CLAIMED: { label: "Claimed", tone: "amber" },
  INSPECTION_PASSED: { label: "5/5 Audit Passed", tone: "forest" },
  REJECTED_AT_PICKUP: { label: "Rejected at pickup", tone: "error" },
  PICKED_UP: { label: "In transit", tone: "forest" },
  COMPLETED: { label: "Delivered", tone: "forest" },
  DELIVERY_FAILED: { label: "Delivery failed", tone: "error" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
  EXPIRED: { label: "Expired", tone: "neutral" },
};

function toSentenceCase(raw: string): string {
  const spaced = raw.replaceAll(/[_-]+/g, " ").trim().toLowerCase();
  return spaced ? spaced.charAt(0).toUpperCase() + spaced.slice(1) : "—";
}

export function formatStatusLabel(status: string | null | undefined): string {
  if (!status) return "—";
  return STATUS_META[status]?.label || toSentenceCase(status);
}

const ROLE_LABELS: Record<string, string> = {
  DONOR: "Donor",
  NGO_COORDINATOR: "Verified NGO",
  RECEIVER: "Receiver / Buyer",
  ADMIN: "Administrator",
  DEMO_OPERATOR: "Demo Operator",
  SYSTEM: "System",
};

export function formatRoleLabel(role: string | null | undefined): string {
  if (!role) return "—";
  return ROLE_LABELS[role] || toSentenceCase(role);
}

const AUDIT_ACTION_LABELS: Record<string, string> = {
  DONATION_CREATED: "Batch drafted",
  DONOR_SUBMITTED: "Submitted for checks",
  PHOTO_UPLOADED: "Photo uploaded",
  AI_SCREENED: "Photo screened",
  HOLD_REVIEW: "Held for coordinator review",
  REVIEW_APPROVED: "Approved for dispatch",
  REVIEW_REJECTED: "Rejected during review",
  DONATION_CLAIMED: "Batch claimed",
  RECEIVER_ARRIVED: "Receiver arrived at counter",
  INSPECTION_PASSED: "5/5 on-site audit passed",
  REJECTED_AT_PICKUP: "Rejected at pickup",
  PICKED_UP: "OTP handover verified",
  COMPLETED: "Delivery confirmed",
  DELIVERY_FAILED: "Delivery failed",
  CANCELLED: "Batch cancelled",
  EXPIRED: "Claim or pickup expired",
  ORG_VERIFIED: "Organization verified",
  ORG_SUSPENDED: "Organization suspended",
};

export function formatAuditAction(action: string | null | undefined): string {
  if (!action) return "—";
  return AUDIT_ACTION_LABELS[action] || toSentenceCase(action);
}

const RULE_LABELS: Record<string, string> = {
  "R-AI-CONCERN": "Visual screening flagged concern",
  "R-TEMP-UNKNOWN": "Temperature not declared",
  "R-COLD-HOLD-EXCEEDED": "Cold storage above 5.0 °C ceiling",
  "R-HOT-HOLD-UNCONFIGURED": "Hot storage below 60.0 °C floor",
  "R-DONOR-UNVERIFIED": "Donor organization pending verification",
  "R-SHORT-WINDOW": "Pickup window near expiry",
  "R-ALL-PASS": "All automated eligibility checks passed",
};

export function formatRuleLabel(ruleId: string): string {
  return RULE_LABELS[ruleId] || toSentenceCase(ruleId.replace(/^R-/, ""));
}
