"use client";

import { AlertTriangle, Eye, ShieldAlert } from "lucide-react";
import { formatRuleLabel } from "@/lib/format";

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

function formatDecisionLabel(decision: string): string {
  if (decision === "HOLD_REVIEW") return "Held for coordinator review";
  if (decision === "AUTO_AVAILABLE" || decision === "APPROVE") return "Eligible for dispatch";
  if (decision === "REJECT" || decision === "AUTO_REJECT") return "Not eligible";
  return decision;
}

export function AdvisoryPanel({
  ai,
  review,
}: {
  ai: AIAnalysisDto | null;
  review: ReviewDecisionDto | null;
}) {
  return (
    <div className="grid gap-5 md:grid-cols-2">
      <section className="border border-[#DCE0DD] bg-[#FFFFFF] min-w-0 rounded-xl p-5 sm:p-6">
        <div className="flex items-center justify-between gap-2 border-b border-[#DCE0DD] pb-3">
          <h2 className="flex items-center gap-2 text-base font-medium text-[#141917]">
            <ShieldAlert className="h-4 w-4 text-[#134E32]" strokeWidth={1.5} aria-hidden="true" />
            Eligibility rules
          </h2>
          <span className="text-xs text-[#4A554E]">Automated check</span>
        </div>
        {review ? (
          <div className="mt-4 space-y-3 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#4A554E]">Outcome</span>
              <span className="font-medium text-[#141917]">
                {formatDecisionLabel(review.decision)}
              </span>
            </div>
            <p className="text-sm leading-relaxed text-[#4A554E]">{review.reason}</p>
            {review.rule_ids.length > 0 && (
              <p className="pt-1 text-xs text-[#4A554E]">
                Checks: {review.rule_ids.map(formatRuleLabel).join(", ")}
              </p>
            )}
          </div>
        ) : (
          <p className="mt-4 text-sm text-[#4A554E]">
            Eligibility rules run automatically when a batch is submitted.
          </p>
        )}
      </section>

      <section className="border border-[#DCE0DD] bg-[#FFFFFF] min-w-0 rounded-xl p-5 sm:p-6">
        <div className="flex items-center justify-between gap-2 border-b border-[#DCE0DD] pb-3">
          <h2 className="flex items-center gap-2 text-base font-medium text-[#141917]">
            <Eye className="h-4 w-4 text-[#134E32]" strokeWidth={1.5} aria-hidden="true" />
            Photo screening
          </h2>
          <span className="text-xs text-[#4A554E]">
            {ai ? (ai.status === "READY_GEMINI" ? "Gemini advisory" : "Offline fallback") : "Pending"}
          </span>
        </div>
        {ai ? (
          <div className="mt-4 space-y-3 text-sm">
            <p className="leading-relaxed text-[#141917]">{ai.short_description}</p>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-[#4A554E] tabular-nums">
              <span>Model: {ai.model}</span>
              {ai.confidence !== null && <span>Confidence: {(ai.confidence * 100).toFixed(0)}%</span>}
              <span>Time: {(ai.processing_ms / 1000).toFixed(1)}s</span>
            </div>
            {ai.food_labels.length > 0 && (
              <p className="text-xs text-[#4A554E]">
                Detected contents: {ai.food_labels.join(", ")}
              </p>
            )}
            {ai.visible_concern_flags.length > 0 && (
              <div className="border-l-2 border-[#D97706] bg-[#FFFBEB] py-2.5 pl-4 pr-3 text-xs text-[#78350F]">
                <div className="flex items-center gap-1.5 font-semibold text-[#92400E]">
                  <AlertTriangle className="h-3.5 w-3.5 text-[#D97706]" strokeWidth={1.75} aria-hidden="true" />
                  Concerns flagged for review
                </div>
                <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-[#78350F]">
                  {ai.visible_concern_flags.map((f) => (
                    <li key={f}>{f}</li>
                  ))}
                </ul>
              </div>
            )}
            <p className="border-t border-[#DCE0DD] pt-3 text-xs text-[#4A554E]">
              {ai.limitations}
            </p>
          </div>
        ) : (
          <p className="mt-4 text-sm text-[#4A554E]">
            No visual screening run yet. Physical inspection remains mandatory before pickup.
          </p>
        )}
      </section>
    </div>
  );
}
