"use client";

import { Clock } from "lucide-react";
import { STATUS_META, formatTimeRemaining } from "@/lib/format";

export function StatusBadge({ status }: { status: string }) {
  const meta = STATUS_META[status] || { label: status, tone: "neutral" as const };
  const toneClasses = {
    neutral: "bg-[#181612] text-[#9E978B] border-[rgba(243,239,230,0.18)]",
    forest: "bg-[#181612] text-[#6EE7B7] border-[rgba(110,231,183,0.32)]",
    amber: "bg-[#181612] text-[#F59E0B] border-[rgba(245,158,11,0.38)]",
    error: "bg-[#181612] text-[#F87171] border-[rgba(248,113,113,0.38)]",
  }[meta.tone];

  return (
    <span
      className={`inline-flex items-center gap-1.5 border px-2 py-0.5 font-mono-tabular text-[11px] uppercase tracking-[0.08em] ${toneClasses}`}
    >
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 ${
          meta.tone === "forest"
            ? "bg-[#6EE7B7]"
            : meta.tone === "amber"
              ? "bg-[#F59E0B]"
              : meta.tone === "error"
                ? "bg-[#F87171]"
                : "bg-[#9E978B]"
        }`}
      />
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
    <span className="inline-flex items-center gap-1.5 font-mono-tabular text-xs text-[#9E978B]">
      <Clock className="h-3.5 w-3.5 text-[#C9A461]" strokeWidth={1.5} aria-hidden="true" />
      <span>{label}:</span>
      <span className="font-medium text-[#F3EFE6]">{text}</span>
    </span>
  );
}
