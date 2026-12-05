"use client";

import React, { useState } from "react";
import { ArrowRight, Mail, ShieldCheck } from "lucide-react";
import { apiFetch, ApiError } from "@/lib/api-client";
import { SUPPORT_EMAIL } from "@/lib/format";
import type { PublicContactResponseDto } from "@/lib/types";

const DEMO_PORTAL_PROFILES = [
  { email: "donor@saffron.local", label: "Saffron Hearth Bakery", portal: "Donor · Shop/Hotel" },
  { email: "ngo@asha.local", label: "Asha Community Kitchen", portal: "Receiver · Verified NGO" },
  { email: "buyer@local.test", label: "Kiran Deshmukh", portal: "Receiver · Walk-In Buyer (<=3 kg)" },
  { email: "admin@rescuebyte.local", label: "RescueByte Operations", portal: "Admin Verification Desk" },
];

export function PublicInquiryPanel({
  demoMode,
  busy,
  onDemoSwitch,
}: {
  demoMode: boolean;
  busy: boolean;
  onDemoSwitch: (email: string) => Promise<void>;
}) {
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactRole, setContactRole] = useState("Sponsorship / CSR Partner Inquiry");
  const [contactMessage, setContactMessage] = useState("");
  const [honeypot, setHoneypot] = useState("");
  const [contactResult, setContactResult] = useState<PublicContactResponseDto | null>(null);
  const [contactError, setContactError] = useState("");
  const [sendingContact, setSendingContact] = useState(false);

  const onSendOwnerContact = async (e: React.FormEvent) => {
    e.preventDefault();
    setContactError("");
    setContactResult(null);
    setSendingContact(true);
    try {
      const res = await apiFetch<PublicContactResponseDto>("/api/v1/public/contact", {
        method: "POST",
        body: JSON.stringify({
          sender_name: contactName,
          sender_email: contactEmail,
          role_type: contactRole,
          message: contactMessage,
          website: honeypot,
        }),
      });
      setContactResult(res);
      setContactMessage("");
    } catch (err) {
      setContactError(err instanceof ApiError ? err.message : "Could not submit inquiry.");
    } finally {
      setSendingContact(false);
    }
  };

  return (
    <section className="border-t border-[#DCE0DD] pt-8 md:col-span-7 md:border-l md:border-t-0 md:pl-10 md:pt-0">
      {demoMode ? (
        <>
          <h2 className="font-display text-xl font-medium text-[#141715]">Demo profile switch</h2>
          <p className="mt-1.5 text-sm text-[#48504B]">
            Demo Mode is active. Select a seeded v2.0 role profile to preview the locked workflow (0%–40% cap, Demo Payment Gateway, and RescuePass).
          </p>
          <div className="mt-5 divide-y divide-[#DCE0DD] border-y border-[#DCE0DD]">
            {DEMO_PORTAL_PROFILES.map((acct) => (
              <button
                key={acct.email}
                type="button"
                disabled={busy}
                onClick={() => void onDemoSwitch(acct.email)}
                className="flex min-h-14 w-full items-center justify-between px-2 py-3 text-left text-sm transition-colors hover:bg-[#EAECEB]/65"
              >
                <div>
                  <div className="font-medium text-[#141715]">{acct.label}</div>
                  <div className="font-num text-xs text-[#48504B]">{acct.email}</div>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#134E32]">
                  {acct.portal}
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                </span>
              </button>
            ))}
          </div>
        </>
      ) : (
        <div className="space-y-6">
          <div>
            <p className="font-num text-xs font-medium text-[#9A4316]">Public Sponsorship & NGO Support</p>
            <h2 className="mt-1 font-display text-xl font-medium text-[#141715]">
              Direct inquiry & partner onboarding
            </h2>
            <p className="mt-1.5 text-sm text-[#48504B]">
              Sponsorship inquiries operate zero-login and route to{" "}
              <a href={`mailto:${SUPPORT_EMAIL}`} className="font-medium text-[#134E32] hover:underline">
                {SUPPORT_EMAIL}
              </a>.
            </p>
          </div>

          <div className="grid gap-4 border-y border-[#DCE0DD] py-4 sm:grid-cols-3">
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-medium text-[#141715]">
                <ShieldCheck className="h-3.5 w-3.5 text-[#134E32]" strokeWidth={1.75} />
                Donor Portal
              </div>
              <p className="text-xs text-[#48504B]">Rs 0 Free or 1%–40% max cap with EXIF-stripped intake.</p>
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-medium text-[#141715]">
                <ShieldCheck className="h-3.5 w-3.5 text-[#134E32]" strokeWidth={1.75} />
                Receiver Portal
              </div>
              <p className="text-xs text-[#48504B]">Verified NGOs (&lt;5 km) &amp; Walk-In Buyers (&lt;=3 kg/day).</p>
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-medium text-[#141715]">
                <ShieldCheck className="h-3.5 w-3.5 text-[#134E32]" strokeWidth={1.75} />
                Direct 5/5 Custody
              </div>
              <p className="text-xs text-[#48504B]">Claiming NGO staff or buyer completes on-site thermal & OTP check.</p>
            </div>
          </div>

          <form onSubmit={onSendOwnerContact} className="space-y-3 pt-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-base font-medium text-[#141715]">
                Zero-Login Sponsorship / Inquiry Form
              </h3>
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#134E32] hover:underline"
              >
                <Mail className="h-3.5 w-3.5" strokeWidth={1.75} />
                Email Operations
              </a>
            </div>
            <input
              type="text"
              name="website"
              value={honeypot}
              onChange={(e) => setHoneypot(e.target.value)}
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              className="hidden"
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-medium text-[#141715]">
                Your name
                <input
                  type="text"
                  required
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  placeholder="Full name"
                  className="mt-1 block h-10 w-full px-3 text-sm"
                />
              </label>
              <label className="block text-xs font-medium text-[#141715]">
                Your email
                <input
                  type="email"
                  required
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="you@organization.org"
                  className="mt-1 block h-10 w-full px-3 text-sm"
                />
              </label>
            </div>
            <label className="block text-xs font-medium text-[#141715]">
              Inquiry type
              <select
                value={contactRole}
                onChange={(e) => setContactRole(e.target.value)}
                className="mt-1 block h-10 w-full px-3 text-sm"
              >
                <option value="Sponsorship / CSR Partner Inquiry">Sponsorship / CSR Partner Inquiry</option>
                <option value="NGO Partnership Request">NGO Partnership Request</option>
                <option value="Donor Kitchen Onboarding">Donor Kitchen Onboarding</option>
                <option value="General Support">General Support</option>
              </select>
            </label>
            <label className="block text-xs font-medium text-[#141715]">
              Details
              <textarea
                required
                rows={3}
                value={contactMessage}
                onChange={(e) => setContactMessage(e.target.value)}
                placeholder="Share your NGO location, CSR sponsorship interest, or kitchen inquiry..."
                className="mt-1 block w-full p-3 text-sm"
              />
            </label>

            {contactError && (
              <p role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]">
                {contactError}
              </p>
            )}
            {contactResult && (
              <div className="rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] p-3 text-xs text-[#14532D] space-y-1.5">
                <p className="font-medium">Inquiry recorded for {contactResult.recipient}.</p>
                <a href={contactResult.mailto_url} className="inline-flex items-center gap-1 font-semibold underline">
                  Send directly from email client →
                </a>
              </div>
            )}

            <button
              type="submit"
              disabled={sendingContact}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#134E32] px-4 text-xs font-medium text-white hover:bg-[#0D3824] disabled:opacity-50"
            >
              {sendingContact ? "Sending..." : "Submit inquiry"}
            </button>
          </form>
        </div>
      )}
    </section>
  );
}
