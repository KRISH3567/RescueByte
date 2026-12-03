import React from "react";
import { Check, ShieldAlert, ShieldCheck } from "lucide-react";
import type { DashboardSummaryDto } from "@/lib/types";

interface InspectionRateChartsProps {
  summary: DashboardSummaryDto | null;
  heading?: string;
  compact?: boolean;
}

const INSPECTION_GATES = [
  { gate: "01 · Visual Integrity", rule: "Clean food trays, zero spoilage or moisture", passWeight: 100 },
  { gate: "02 · Neutral Odour", rule: "Fresh aroma, zero souring or off-notes", passWeight: 100 },
  { gate: "03 · Tamper-Free Seal", rule: "Foil/lid intact before leaving donor kitchen", passWeight: 100 },
  { gate: "04 · Diet & Use-By Tag", rule: "Diet type, allergens & IST cut-off visible", passWeight: 100 },
  { gate: "05 · Thermal Probe", rule: "Cold <= 5.0 °C or Hot >= 60.0 °C verified", passWeight: 100 },
] as const;

export function InspectionRateCharts({
  summary,
  heading = "Inspection Pass vs. Fail Breakdown & Gate Rules",
  compact = false,
}: InspectionRateChartsProps) {
  const hasMeasured = summary?.inspection_pass_rate !== null && summary?.inspection_pass_rate !== undefined;
  const passPct = hasMeasured ? Math.round((summary.inspection_pass_rate ?? 0) * 100) : 100;
  const failPct = hasMeasured ? Math.max(0, 100 - passPct) : 0;
  const rejPct =
    summary?.rejection_rate !== null && summary?.rejection_rate !== undefined
      ? Math.round(summary.rejection_rate * 100)
      : 0;

  // SVG donut geometry (circumference = 2 * pi * 44 ≈ 276.46)
  const radius = 44;
  const circ = 2 * Math.PI * radius;
  const passStroke = (passPct / 100) * circ;
  const failStroke = Math.max(0, circ - passStroke);

  return (
    <section
      aria-label="Pass and non-pass food safety analytics"
      className={compact ? "" : "mx-auto max-w-7xl px-6 py-8 lg:px-8"}
    >
      <div className="rounded-2xl border border-[#DCE0DD] bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-[#DCE0DD] pb-4">
          <div>
            <p className="font-num text-xs font-medium uppercase tracking-[0.04em] text-[#134E32]">
              Pass &amp; Non-Pass Metrics Definition
            </p>
            <h2 className="mt-1 font-display text-xl font-medium text-[#141715]">{heading}</h2>
          </div>
          <span className="rounded-md bg-[#ECFDF3] px-3 py-1 font-num text-xs font-medium text-[#134E32]">
            {hasMeasured
              ? `Measured live · ${passPct}% Pass / ${failPct}% Fail`
              : "Rule Baseline · 0 completed audits yet"}
          </span>
        </div>

        <div className="mt-6 grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
          {/* Left: Donut Graph + Split Metrics */}
          <div className="flex flex-col items-center gap-6 sm:flex-row lg:col-span-5">
            <div className="relative h-36 w-36 shrink-0">
              <svg viewBox="0 0 112 112" className="h-full w-full -rotate-90" role="img" aria-label={`Inspection pass rate ${passPct}% and fail rate ${failPct}%`}>
                <circle
                  cx="56"
                  cy="56"
                  r={radius}
                  fill="none"
                  stroke="#FEE2E2"
                  strokeWidth="12"
                />
                <circle
                  cx="56"
                  cy="56"
                  r={radius}
                  fill="none"
                  stroke="#DC2626"
                  strokeWidth="12"
                  strokeDasharray={`${failStroke} ${circ}`}
                  strokeDashoffset={-passStroke}
                />
                <circle
                  cx="56"
                  cy="56"
                  r={radius}
                  fill="none"
                  stroke="#134E32"
                  strokeWidth="12"
                  strokeDasharray={`${passStroke} ${circ}`}
                  strokeLinecap="butt"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="font-num text-2xl font-bold text-[#141715] tabular-nums">
                  {hasMeasured ? `${passPct}%` : "5 / 5"}
                </span>
                <span className="text-xs font-medium text-[#48504B]">
                  {hasMeasured ? "Pass rate" : "Gate rule"}
                </span>
              </div>
            </div>

            <div className="w-full space-y-3">
              <div className="space-y-1 border-l-2 border-[#134E32] pl-3">
                <div className="flex items-center justify-between text-xs font-semibold text-[#134E32]">
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="h-3.5 w-3.5" strokeWidth={2} />
                    PASS (Good &amp; Safe)
                  </span>
                  <span className="font-num tabular-nums">{hasMeasured ? `${passPct}%` : "5/5 checks"}</span>
                </div>
                <p className="text-xs leading-relaxed text-[#48504B]">
                  All 5 simple visual, odour, seal, label &amp; temperature checks passed before handover.
                </p>
              </div>

              <div className="space-y-1 border-l-2 border-[#DC2626] pl-3">
                <div className="flex items-center justify-between text-xs font-semibold text-[#991B1B]">
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldAlert className="h-3.5 w-3.5" strokeWidth={2} />
                    NOT PASS (Blocked)
                  </span>
                  <span className="font-num tabular-nums">{hasMeasured ? `${failPct}%` : "Any check fails"}</span>
                </div>
                <p className="text-xs leading-relaxed text-[#48504B]">
                  If even 1 check fails (bad smell, broken seal, or unsafe temp), pickup is blocked for safety.
                </p>
              </div>

              <div className="flex items-center justify-between border-t border-[#DCE0DD] pt-2 text-xs text-[#48504B]">
                <span>Intake + pickup rejection ratio</span>
                <span className="font-num font-semibold text-[#141715] tabular-nums">
                  {summary?.rejection_rate !== null && summary?.rejection_rate !== undefined ? `${rejPct}% rejected` : "0% rejected"}
                </span>
              </div>
            </div>
          </div>

          {/* Right: Horizontal Gate Criteria Bar Graph */}
          <div className="space-y-3 border-t border-[#DCE0DD] pt-6 lg:col-span-7 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
            <div className="flex items-center justify-between text-xs font-medium text-[#141715]">
              <span>Mandatory 5-Check Pass Threshold Breakdown (100% required to pass)</span>
              <span className="font-num text-[#134E32]">Pass = 5/5 · Fail = &lt;5/5</span>
            </div>

            <div className="space-y-2.5">
              {INSPECTION_GATES.map((item) => (
                <div key={item.gate} className="space-y-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-medium text-[#141715]">
                      <Check className="h-3.5 w-3.5 text-[#134E32]" strokeWidth={2} />
                      {item.gate}
                    </span>
                    <span className="text-xs text-[#48504B]">{item.rule}</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#EAECEB]">
                    <div
                      className="h-full rounded-full bg-[#134E32]"
                      style={{ width: `${hasMeasured ? Math.max(passPct, 12) : item.passWeight}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
