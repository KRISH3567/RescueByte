"use client";

import { Clock } from "lucide-react";
import { STATUS_META, formatTimeRemaining } from "@/lib/format";

export function StatusBadge({ status }: { status: string }) {
  const meta = STATUS_META[status] || { label: status, tone: "neutral" as const };
  const toneStyles = {
    neutral: {
      chip: "border-[rgba(243,239,230,0.12)] bg-[#1A1815] text-[#C8C0B4]",
      dot: "bg-[#8E8579]",
    },
    forest: {
      chip: "border-[rgba(110,231,183,0.18)] bg-[#141A17] text-[#B8EBCD]",
      dot: "bg-[#5EEAD4]",
    },
    amber: {
      chip: "border-[rgba(243,239,230,0.16)] bg-[#1C1A16] text-[#EDE6D8]",
      dot: "bg-[#D99B52]",
    },
    error: {
      chip: "border-[rgba(248,113,113,0.22)] bg-[#1F1515] text-[#F5B7B1]",
      dot: "bg-[#F87171]",
    },
  }[meta.tone];

  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded border px-2 py-0.5 text-xs font-medium tracking-tight ${toneStyles.chip}`}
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
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs text-[#A8A095] tabular-nums">
      <Clock className="h-3.5 w-3.5 text-[#A8A095]" strokeWidth={1.5} aria-hidden="true" />
      <span>{label}:</span>
      <span className="font-medium text-[#F3EFE6]">{text}</span>
    </span>
  );
}
