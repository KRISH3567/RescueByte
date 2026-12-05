"use client";

import React, { useState } from "react";
import { Mail, ShieldCheck } from "lucide-react";
import { apiFetch, ApiError } from "@/lib/api-client";
import type { PublicContactResponseDto } from "@/lib/types";
import { AppShell } from "@/components/app-shell";
import { PageBannerOverlay } from "@/components/PageBannerOverlay";
import { SUPPORT_EMAIL } from "@/lib/format";

const TIERS = [
  { name: "Community Shelf Sponsor", range: "₹15,000 / month", impact: "Funds ~500 RescuePass beneficiary meal slots via verified local NGOs." },
  { name: "Cold-Chain & Audit Kit", range: "₹45,000 / month", impact: "Equips 15 partner kitchens and shelter kitchens with digital probes and tamper seals." },
  { name: "City Zero-Waste Partner", range: "Custom CSR Grant", impact: "Underwrites 100% of walk-in subsidy discounts and FSSAI Schedule-II logistics across a ward." },
] as const;

export default function SponsorshipPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [interest, setInterest] = useState<string>(TIERS[0].name);
  const [message, setMessage] = useState("");
  const [website, setWebsite] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<PublicContactResponseDto | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setResult(null);
    setBusy(true);
    try {
      const res = await apiFetch<PublicContactResponseDto>("/api/v1/public/contact", {
        method: "POST",
        body: JSON.stringify({
          sender_name: name,
          sender_email: email || SUPPORT_EMAIL,
          role_type: `CSR: ${interest}`.slice(0, 60),
          organization_name: name,
          message,
          website,
        }),
      });
      setResult(res);
      setMessage("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not send inquiry.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell allowPublic fullBleed>
      <PageBannerOverlay
        imageSrc="/images/backdrop-harvest.webp"
        eyebrow="Public CSR & RescuePass Patronage (No Login Required)"
        title="Sponsor verified neighborhood food rescue"
        subtitle="Zero sponsor logins required. Support verified NGO RescuePasses or cold-chain kits directly through transparent FSSAI-logged grants."
        rightSlot={
          <a
            href={`mailto:${SUPPORT_EMAIL}?subject=RescueByte%20CSR%20%26%20Sponsorship`}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#E59F3E] px-4 text-xs font-semibold text-[#111A15] hover:bg-[#EDA94C]"
          >
            <Mail className="h-4 w-4" strokeWidth={1.75} />
            Email {SUPPORT_EMAIL}
          </a>
        }
      />

      <div className="mx-auto max-w-7xl space-y-8 px-6 py-8 lg:px-8">
        <div className="grid gap-5 md:grid-cols-3">
          {TIERS.map((t) => (
            <div key={t.name} className="rounded-xl border border-[#DCE0DD] bg-white p-6 space-y-2 shadow-sm">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#134E32]">
                <ShieldCheck className="h-4 w-4" strokeWidth={1.75} />
                {t.name}
              </div>
              <div className="font-num text-2xl font-semibold text-[#141715]">{t.range}</div>
              <p className="text-xs leading-relaxed text-[#48504B]">{t.impact}</p>
            </div>
          ))}
        </div>

        <form onSubmit={submit} className="max-w-2xl rounded-2xl border border-[#DCE0DD] bg-white p-6 space-y-4 shadow-sm">
          <div>
            <h2 className="font-display text-xl font-medium text-[#141715]">Direct CSR / Sponsorship Inquiry</h2>
            <p className="mt-1 text-xs text-[#48504B]">
              Saves to our partner ledger and routes directly to <strong>{SUPPORT_EMAIL}</strong> without creating an account.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs">
              <span className="font-medium text-[#141715]">Name or Company *</span>
              <input type="text" required value={name} onChange={(e) => setName(e.target.value)} className="mt-1 block h-10 w-full px-3 text-xs" />
            </label>
            <label className="block text-xs">
              <span className="font-medium text-[#141715]">Reply Email *</span>
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1 block h-10 w-full px-3 text-xs" />
            </label>
          </div>
          <label className="block text-xs">
            <span className="font-medium text-[#141715]">Program Interest</span>
            <select value={interest} onChange={(e) => setInterest(e.target.value)} className="mt-1 block h-10 w-full bg-white px-3 text-xs text-[#141715]">
              {TIERS.map((t) => <option key={t.name} value={t.name}>{t.name}</option>)}
            </select>
          </label>
          <label className="block text-xs">
            <span className="font-medium text-[#141715]">Message *</span>
            <textarea rows={3} required value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Share target city/ward or CSR timeline..." className="mt-1 block w-full px-3 py-2 text-xs" />
          </label>
          <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" value={website} onChange={(e) => setWebsite(e.target.value)} className="hidden" />
          {error && <p role="alert" className="text-xs text-[#991B1B]">{error}</p>}
          {result && (
            <p className="rounded-lg border border-[#BBF7D0] bg-[#ECFDF3] px-3 py-2 text-xs text-[#166534]">
              Saved &amp; queued for {result.recipient}.{" "}
              <a href={result.mailto_url} className="font-semibold underline">Open in email client →</a>
            </p>
          )}
          <button type="submit" disabled={busy} className="min-h-10 rounded-lg bg-[#134E32] px-5 text-xs font-semibold text-white hover:bg-[#0D3824] disabled:opacity-50">
            {busy ? "Sending..." : "Submit CSR Inquiry"}
          </button>
        </form>
      </div>
    </AppShell>
  );
}
