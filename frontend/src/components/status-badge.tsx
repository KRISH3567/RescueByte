"use client";

import { Clock } from "lucide-react";
import { STATUS_META, formatTimeRemaining } from "@/lib/format";

export function StatusBadge({ status }: { status: string }) {
  const meta = STATUS_META[status] || { label: status, tone: "neutral" as const };
  const toneClass = {
    neutral: "bg-[#EFECE6] text-[#4A554E] border-[#E5E2DC]",
    forest: "bg-[#ECFDF3] text-[#15803D] border-[#BBF7D0]",
    amber: "bg-[#FEF3C7] text-[#92400E] border-[#FDE68A]",
    error: "bg-[#FEF2F2] text-[#991B1B] border-[#FECACA]",
  }[meta.tone];

  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium ${toneClass}`}
    >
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
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[#FDE68A] bg-[#FEF3C7] px-2.5 py-0.5 text-xs font-medium text-[#92400E] font-code tabular-nums">
      <Clock className="h-3.5 w-3.5 text-[#92400E]" strokeWidth={1.75} aria-hidden="true" />
      <span>{label}:</span>
      <span>{text}</span>
    </span>
  );
}
