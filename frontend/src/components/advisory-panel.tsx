"use client";

import { AlertTriangle, Eye, ShieldAlert } from "lucide-react";

export interface AIAnalysisDto {
  id: number;
  status: "READY_GEMINI" | "FALLBACK" | "ERROR";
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
      <section className="border border-[rgba(243,239,230,0.16)] bg-[#11100D] p-5">
        <div className="flex items-center justify-between gap-2 border-b border-[rgba(243,239,230,0.12)] pb-3">
          <h2 className="flex items-center gap-2 text-sm font-medium text-[#F3EFE6]">
            <ShieldAlert className="h-4 w-4 text-[#C9A461]" strokeWidth={1.5} aria-hidden="true" />
            Deterministic eligibility rules
          </h2>
          <span className="font-mono-tabular text-[11px] text-[#9E978B]">
            System calculated · {review?.policy_version || "v1"}
          </span>
        </div>
        {review ? (
          <div className="mt-3 space-y-3 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-[#9E978B]">Decision</span>
              <span className="font-mono-tabular font-medium text-[#F3EFE6]">{review.decision}</span>
            </div>
            <div>
              <span className="text-xs text-[#9E978B]">Fired rule IDs</span>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {review.rule_ids.map((r) => (
                  <code
                    key={r}
                    className="border border-[rgba(243,239,230,0.18)] bg-[#181612] px-1.5 py-0.5 font-mono-tabular text-xs text-[#C9A461]"
                  >
                    {r}
                  </code>
                ))}
              </div>
            </div>
            <p className="text-xs leading-relaxed text-[#9E978B]">{review.reason}</p>
          </div>
        ) : (
          <p className="mt-3 text-xs text-[#9E978B]">
            Rules run on submission. ML unavailable: rules-based mode.
          </p>
        )}
      </section>

      <section className="border border-[rgba(243,239,230,0.16)] bg-[#11100D] p-5">
        <div className="flex items-center justify-between gap-2 border-b border-[rgba(243,239,230,0.12)] pb-3">
          <h2 className="flex items-center gap-2 text-sm font-medium text-[#F3EFE6]">
            <Eye className="h-4 w-4 text-[#F59E0B]" strokeWidth={1.5} aria-hidden="true" />
            Gemini visual advisory
          </h2>
          <span className="font-mono-tabular text-[11px] text-[#9E978B]">
            Model generated · {ai?.status || "PENDING"}
          </span>
        </div>
        {ai ? (
          <div className="mt-3 space-y-2.5 text-sm">
            <p className="text-[#F3EFE6]">{ai.short_description}</p>
            <div className="flex flex-wrap items-center gap-3 font-mono-tabular text-xs text-[#9E978B]">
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
                    className="border border-[rgba(243,239,230,0.16)] bg-[#181612] px-2 py-0.5 text-xs text-[#F3EFE6]"
                  >
                    {lbl}
                  </span>
                ))}
              </div>
            )}
            {ai.visible_concern_flags.length > 0 && (
              <div className="border border-[rgba(245,158,11,0.38)] bg-[#181612] p-2.5 text-xs text-[#F59E0B]">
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
            <p className="border-t border-[rgba(243,239,230,0.12)] pt-2 text-[11px] text-[#9E978B]">
              {ai.limitations}
            </p>
          </div>
        ) : (
          <p className="mt-3 text-xs text-[#9E978B]">
            No visual analysis performed yet. Advisory only; physical inspection is mandatory before pickup.
          </p>
        )}
      </section>
    </div>
  );
}
