import { PolicyDocument } from "@/components/policy-document";
import { SUPPORT_EMAIL } from "@/lib/format";

export default function ContactPage() {
  return (
    <PolicyDocument
      eyebrow="Operator Support & Grievance Desk"
      title="Contact RescueByte"
      updated="December 2026"
      sections={[
        {
          heading: "Registered Operating Desk",
          body: "RescueByte Food Rescue Operations · Residency Road / Ashok Nagar Operating Zone, Bengaluru, Karnataka 560025, India.",
        },
        {
          heading: "Direct Email & Escalations",
          body: `Operations & Compliance Support: ${SUPPORT_EMAIL} (handles NGO verification, FSSAI Schedule-II inquiries, CSR sponsorship grants, and refund escalations).`,
        },
        {
          heading: "Phone & Hours",
          body: "Operations Desk: +91-80-4000-0192 · Active Dispatch Monitoring: Daily 06:00–23:30 IST (Nightly UPI Payout Batch at 23:00 IST).",
        },
      ]}
    />
  );
}
