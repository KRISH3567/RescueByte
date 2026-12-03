"use client";

import { AlertTriangle, Eye, ShieldAlert } from "lucide-react";

export interface AIAnalysisDto {
  id: number;
  status: "READY_BEDROCK" | "READY_GEMINI" | "FALLBACK" | "ERROR";
  provider: string;
  model: string;
  version: string;
  food_labels: string[];
  short_description: string;
  visible_concern_flags: string[];
  requires_human_review: boolean;
  confidence: number | null;
  processing_ms: number;
  limitations: string;
  created_at: string;
}

export interface ReviewDecisionDto {
  id: number;
  policy_version: string;
  decision: string;
  rule_ids: string[];
  reason: string;
  reviewer_user_id: number | null;
  created_at: string;
}

export function AdvisoryPanel({
  ai,
  review,
}: {
  ai: AIAnalysisDto | null;
  review: ReviewDecisionDto | null;
}) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <section className="rounded-xl border border-[#E7E5E4] bg-white p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-[#1C2420]">
            <ShieldAlert className="h-4 w-4 text-[#14532D]" strokeWidth={1.5} aria-hidden="true" />
            Deterministic eligibility rules
          </h2>
          <span className="font-mono-tabular text-[11px] text-[#5F6B63]">
            System calculated · {review?.policy_version || "v1"}
          </span>
        </div>
        {review ? (
          <div className="mt-3 space-y-2 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-[#5F6B63]">Decision</span>
              <span className="font-medium text-[#1C2420]">{review.decision}</span>
            </div>
            <div>
              <span className="text-xs text-[#5F6B63]">Fired rule IDs</span>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {review.rule_ids.map((r) => (
                  <code
                    key={r}
                    className="rounded border border-[#E7E5E4] bg-[#F4F2ED] px-1.5 py-0.5 font-mono-tabular text-xs text-[#1C2420]"
                  >
                    {r}
                  </code>
                ))}
              </div>
            </div>
            <p className="text-xs leading-relaxed text-[#5F6B63]">{review.reason}</p>
          </div>
        ) : (
          <p className="mt-3 text-xs text-[#5F6B63]">
            Rules run on submission. ML unavailable: rules-based mode.
          </p>
        )}
      </section>

      <section className="rounded-xl border border-[#E7E5E4] bg-white p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-[#1C2420]">
            <Eye className="h-4 w-4 text-[#D97706]" strokeWidth={1.5} aria-hidden="true" />
            Visual AI advisory note
          </h2>
          <span className="font-mono-tabular text-[11px] text-[#5F6B63]">
            Model generated · {ai?.status || "PENDING"}
          </span>
        </div>
        {ai ? (
          <div className="mt-3 space-y-2 text-sm">
            <p className="text-[#1C2420]">{ai.short_description}</p>
            <div className="flex flex-wrap items-center gap-3 text-xs text-[#5F6B63] font-mono-tabular">
              <span>Provider: {ai.provider}</span>
              <span>Model: {ai.model}</span>
              {ai.confidence !== null && <span>Confidence: {(ai.confidence * 100).toFixed(0)}%</span>}
              <span>{ai.processing_ms} ms</span>
            </div>
            {ai.food_labels.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {ai.food_labels.map((lbl) => (
                  <span
                    key={lbl}
                    className="rounded border border-[#E7E5E4] bg-[#FAF9F6] px-2 py-0.5 text-xs text-[#1C2420]"
                  >
                    {lbl}
                  </span>
                ))}
              </div>
            )}
            {ai.visible_concern_flags.length > 0 && (
              <div className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] p-2.5 text-xs text-[#92400E]">
                <div className="flex items-center gap-1.5 font-medium">
                  <AlertTriangle className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                  Visible concern flags
                </div>
                <ul className="mt-1 list-disc pl-4">
                  {ai.visible_concern_flags.map((f) => (
                    <li key={f}>{f}</li>
                  ))}
                </ul>
              </div>
            )}
            <p className="border-t border-[#E7E5E4] pt-2 text-[11px] text-[#5F6B63]">
              {ai.limitations}
            </p>
          </div>
        ) : (
          <p className="mt-3 text-xs text-[#5F6B63]">
            No visual analysis performed yet. Advisory only; physical inspection is mandatory before pickup.
          </p>
        )}
      </section>
    </div>
  );
}
