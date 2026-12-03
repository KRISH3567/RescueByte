"use client";

import { Clock } from "lucide-react";
import { STATUS_META, formatTimeRemaining } from "@/lib/format";

export function StatusBadge({ status }: { status: string }) {
  const meta = STATUS_META[status] || { label: status, tone: "neutral" as const };
  const toneClasses = {
    neutral: "bg-[#F4F2ED] text-[#5F6B63] border-[#E7E5E4]",
    forest: "bg-[#ECFDF3] text-[#14532D] border-[#BBF7D0]",
    amber: "bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]",
    error: "bg-[#FEF3F2] text-[#B42318] border-[#FECACA]",
  }[meta.tone];

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium ${toneClasses}`}
    >
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 rounded-full ${
          meta.tone === "forest"
            ? "bg-[#166534]"
            : meta.tone === "amber"
              ? "bg-[#D97706]"
              : meta.tone === "error"
                ? "bg-[#B42318]"
                : "bg-[#5F6B63]"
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
    <span className="inline-flex items-center gap-1.5 font-mono-tabular text-xs text-[#5F6B63]">
      <Clock className="h-3.5 w-3.5 text-[#5F6B63]" strokeWidth={1.5} aria-hidden="true" />
      <span>{label}:</span>
      <span className="font-medium text-[#1C2420]">{text}</span>
    </span>
  );
}
