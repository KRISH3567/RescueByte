import React from "react";
import Link from "next/link";
import { AppShell } from "@/components/app-shell";

export function PolicyDocument({
  eyebrow,
  title,
  updated,
  sections,
}: {
  eyebrow: string;
  title: string;
  updated: string;
  sections: ReadonlyArray<{ heading: string; body: string }>;
}) {
  return (
    <AppShell allowPublic>
      <div className="mx-auto max-w-3xl space-y-6 rounded-2xl border border-[#DCE0DD] bg-white p-6 sm:p-8 shadow-sm">
        <div className="border-b border-[#DCE0DD] pb-4 space-y-1.5">
          <p className="font-num text-xs font-semibold uppercase tracking-[0.04em] text-[#134E32]">{eyebrow}</p>
          <h1 className="font-display text-2xl font-semibold text-[#141715]">{title}</h1>
          <p className="text-xs text-[#6A726D]">Effective date: {updated}</p>
        </div>
        <div className="space-y-5">
          {sections.map((s) => (
            <section key={s.heading} className="space-y-1.5">
              <h2 className="text-base font-medium text-[#141715]">{s.heading}</h2>
              <p className="text-sm leading-relaxed text-[#48504B]">{s.body}</p>
            </section>
          ))}
        </div>
        <div className="border-t border-[#DCE0DD] pt-4 text-xs text-[#48504B] flex flex-wrap gap-4">
          <Link href="/refund-policy" className="text-[#134E32] hover:underline">Refund Policy</Link>
          <Link href="/privacy" className="text-[#134E32] hover:underline">Privacy Policy</Link>
          <Link href="/terms" className="text-[#134E32] hover:underline">Terms of Service</Link>
          <Link href="/contact" className="text-[#134E32] hover:underline">Contact</Link>
        </div>
      </div>
    </AppShell>
  );
}
