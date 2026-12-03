"use client";

import { Clock } from "lucide-react";
import { STATUS_META, formatTimeRemaining } from "@/lib/format";

export function StatusBadge({ status }: { status: string }) {
  const meta = STATUS_META[status] || { label: status, tone: "neutral" as const };
  const toneClasses = {
    neutral: "bg-[#1D1A16] text-[#A8A095]",
    forest: "bg-[#6EE7B7]/12 text-[#6EE7B7]",
    amber: "bg-[#C9A461]/15 text-[#E5C687]",
    error: "bg-[#F87171]/15 text-[#FCA5A5]",
  }[meta.tone];

  return (
    <span
      className={`inline-flex items-center rounded-md px-2.5 py-1 text-xs font-medium ${toneClasses}`}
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
    <span className="inline-flex items-center gap-1.5 text-xs text-[#A8A095] tabular-nums">
      <Clock className="h-3.5 w-3.5 text-[#A8A095]" strokeWidth={1.5} aria-hidden="true" />
      <span>{label}:</span>
      <span className="font-medium text-[#F3EFE6]">{text}</span>
    </span>
  );
}
