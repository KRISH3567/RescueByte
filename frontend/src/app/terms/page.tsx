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
          body: "Every handover requires a physical 5-point check (visual, odour, seal, label, and cold ≤ 5.0 °C / hot ≥ 60.0 °C for bulk NGO pickups, or seal/odour/visual counter audit for packaged micro-slots) verified by one-time QR/PIN custody and logged to FSSAI 2019 Schedule-II records.",
        },
        {
          heading: "4. Food Business Operator (FBO) Liability & Indemnity",
          body: "Commercial Donors represent that they hold a valid 14-digit FSSAI license under the Food Safety and Standards Act, 2006, and that surplus batches were hygienically stored until handover. Donors indemnify RescueByte against claims arising from undisclosed allergens, mislabeled expiry times, or pre-handover contamination.",
        },
        {
          heading: "5. Escrow, Demo Mode & Automated Refund Governance",
          body: "₹0 Free NGO listings bypass payment processing. Paid discounted listings run through server-verified escrow (Razorpay UPI/cards when live keys are configured, or Demo Mode simulation with no real charge during pilot evaluation). Failed 5/5 inspections accompanied by defect notes (>=10 chars) or evidence photos trigger automatic escrow refunds.",
        },
      ]}
    />
  );
}
