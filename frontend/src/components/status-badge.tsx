"use client";

import { Clock } from "lucide-react";
import { STATUS_META, formatTimeRemaining } from "@/lib/format";

export function StatusBadge({ status }: { status: string }) {
  const meta = STATUS_META[status] || { label: status, tone: "neutral" as const };
  const toneStyles = {
    neutral: {
      chip: "border-[rgba(243,239,230,0.12)] bg-[#1D1A16] text-[#C8C0B4]",
      dot: "bg-[#A8A095]",
    },
    forest: {
      chip: "border-[#6EE7B7]/20 bg-[#6EE7B7]/10 text-[#6EE7B7]",
      dot: "bg-[#6EE7B7]",
    },
    amber: {
      chip: "border-[#C9A461]/25 bg-[#C9A461]/12 text-[#E5C687]",
      dot: "bg-[#C9A461]",
    },
    error: {
      chip: "border-[#F87171]/25 bg-[#F87171]/12 text-[#FCA5A5]",
      dot: "bg-[#F87171]",
    },
  }[meta.tone];

  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 py-0.5 text-xs font-medium ${toneStyles.chip}`}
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
