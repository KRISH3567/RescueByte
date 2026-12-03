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
      <section className="surface-panel min-w-0 rounded-xl p-5 sm:p-6">
        <div className="flex items-center justify-between gap-2 border-b border-[rgba(243,239,230,0.09)] pb-3">
          <h2 className="flex items-center gap-2 text-base font-medium text-[#F3EFE6]">
            <ShieldAlert className="h-4 w-4 text-[#C9A461]" strokeWidth={1.5} aria-hidden="true" />
            Eligibility rules
          </h2>
          <span className="text-xs text-[#A8A095]">Automated check</span>
        </div>
        {review ? (
          <div className="mt-4 space-y-3 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#A8A095]">Outcome</span>
              <span className="font-medium text-[#F3EFE6]">
                {formatDecisionLabel(review.decision)}
              </span>
            </div>
            <p className="text-sm leading-relaxed text-[#A8A095]">{review.reason}</p>
            {review.rule_ids.length > 0 && (
              <p className="pt-1 text-xs text-[#A8A095]">
                Checks: {review.rule_ids.map(formatRuleLabel).join(", ")}
              </p>
            )}
          </div>
        ) : (
          <p className="mt-4 text-sm text-[#A8A095]">
            Eligibility rules run automatically when a batch is submitted.
          </p>
        )}
      </section>

      <section className="surface-panel min-w-0 rounded-xl p-5 sm:p-6">
        <div className="flex items-center justify-between gap-2 border-b border-[rgba(243,239,230,0.09)] pb-3">
          <h2 className="flex items-center gap-2 text-base font-medium text-[#F3EFE6]">
            <Eye className="h-4 w-4 text-[#C9A461]" strokeWidth={1.5} aria-hidden="true" />
            Photo screening
          </h2>
          <span className="text-xs text-[#A8A095]">
            {ai ? (ai.status === "READY_GEMINI" ? "Gemini advisory" : "Offline fallback") : "Pending"}
          </span>
        </div>
        {ai ? (
          <div className="mt-4 space-y-3 text-sm">
            <p className="leading-relaxed text-[#F3EFE6]">{ai.short_description}</p>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-[#A8A095] tabular-nums">
              <span>Model: {ai.model}</span>
              {ai.confidence !== null && <span>Confidence: {(ai.confidence * 100).toFixed(0)}%</span>}
              <span>Time: {(ai.processing_ms / 1000).toFixed(1)}s</span>
            </div>
            {ai.food_labels.length > 0 && (
              <p className="text-xs text-[#A8A095]">
                Detected contents: {ai.food_labels.join(", ")}
              </p>
            )}
            {ai.visible_concern_flags.length > 0 && (
              <div className="border-l-2 border-[#C9A461] bg-[#1B1915] py-2.5 pl-4 pr-3 text-xs text-[#EAE3D5]">
                <div className="flex items-center gap-1.5 font-medium text-[#F3EFE6]">
                  <AlertTriangle className="h-3.5 w-3.5 text-[#C9A461]" strokeWidth={1.5} aria-hidden="true" />
                  Concerns flagged for review
                </div>
                <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-[#C8C0B4]">
                  {ai.visible_concern_flags.map((f) => (
                    <li key={f}>{f}</li>
                  ))}
                </ul>
              </div>
            )}
            <p className="border-t border-[rgba(243,239,230,0.09)] pt-3 text-xs text-[#A8A095]">
              {ai.limitations}
            </p>
          </div>
        ) : (
          <p className="mt-4 text-sm text-[#A8A095]">
            No visual screening run yet. Physical inspection remains mandatory before pickup.
          </p>
        )}
      </section>
    </div>
  );
}
