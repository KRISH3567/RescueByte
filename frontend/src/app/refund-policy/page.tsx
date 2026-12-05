import { PolicyDocument } from "@/components/policy-document";

export default function RefundPolicyPage() {
  return (
    <PolicyDocument
      eyebrow="Escrow & Buyer Protection"
      title="Escrow & Refund Policy"
      updated="December 2026"
      sections={[
        {
          heading: "1. ₹0 Free Donations",
          body: "Free surplus listings (₹0 asking price) skip payment gateways completely with ₹0 platform fees and no charges to NGOs or RescuePass beneficiaries.",
        },
        {
          heading: "2. Automated 100% Refunds (5–7 Business Days)",
          body: "For paid fair-price claims (1%–40% of MRP), funds remain held in escrow until 5/5 inspection passes. Any failed 5/5 inspection, seller cancellation, or unclaimed timeout triggers an immediate automated 100% refund back to the buyer or NGO payment instrument within 5–7 business days.",
        },
        {
          heading: "3. Nightly Settlement After Safe Handover",
          body: "Once single-use OTP handover succeeds, net donor proceeds (minus the 6% platform fee) batch into nightly UPI settlement. In Demo Gateway mode (no real charge), test buttons simulate this full escrow and refund lifecycle end-to-end.",
        },
      ]}
    />
  );
}
