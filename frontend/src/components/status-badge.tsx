"use client";

import { Clock } from "lucide-react";
import { STATUS_META, formatTimeRemaining } from "@/lib/format";

export function StatusBadge({ status }: { status: string }) {
  const meta = STATUS_META[status] || { label: status, tone: "neutral" as const };
  const toneStyles = {
    neutral: {
      chip: "border-[#CBD5E1] bg-[#F8FAFC] text-[#334155]",
      dot: "bg-[#64748B]",
    },
    forest: {
      chip: "border-[#BBF7D0] bg-[#ECFDF5] text-[#166534]",
      dot: "bg-[#16A34A]",
    },
    amber: {
      chip: "border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]",
      dot: "bg-[#D97706]",
    },
    error: {
      chip: "border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]",
      dot: "bg-[#DC2626]",
    },
  }[meta.tone];

  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium tracking-tight ${toneStyles.chip}`}
    >
      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${toneStyles.dot}`} />
      {meta.label}
    </span>
  );
}

export function CountdownChip({
  targetIso,
  serverOffsetMs,
  label,
}: {
  targetIso: string | null | undefined;
  serverOffsetMs: number;
  label: string;
}) {
  const text = formatTimeRemaining(targetIso, serverOffsetMs);
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs text-[#475569] tabular-nums">
      <Clock className="h-3.5 w-3.5 text-[#0F766E]" strokeWidth={1.5} aria-hidden="true" />
      <span>{label}:</span>
      <span className="font-semibold text-[#0F172A]">{text}</span>
    </span>
  );
}
