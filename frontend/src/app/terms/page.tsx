import { PolicyDocument } from "@/components/policy-document";

export default function TermsPage() {
  return (
    <PolicyDocument
      eyebrow="RescueByte Governance"
      title="Terms of Service"
      updated="December 2026"
      sections={[
        {
          heading: "1. Direct Surplus Rescue Model (Zero Volunteers)",
          body: "RescueByte operates strictly with two user accounts: Donors (shops, hotels, bakeries, caterers) and Receivers (verified NGOs within 5 km and walk-in buyers capped at 3 kg / 2 slots per day IST). No volunteer intermediary accounts operate on the platform.",
        },
        {
          heading: "2. 0%–40% Hard Price Ceiling",
          body: "All listings are offered free (₹0, skipping payment processing) or capped strictly between 1% and 40% of verified Retail/MRP or weekly Mandi ceilings. Unclaimed paid batches opt into automated decay (25% at +45 min, ₹0 at T-60 min).",
        },
        {
          heading: "3. Mandatory 5/5 On-Site Audit & FSSAI Schedule-II",
          body: "Every handover requires a physical 5-point check (visual, odour, seal, label, and cold ≤ 5.0 °C / hot ≥ 60.0 °C) verified by one-time QR/PIN custody and logged to FSSAI 2019 Schedule-II records.",
        },
      ]}
    />
  );
}
