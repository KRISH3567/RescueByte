import { PolicyDocument } from "@/components/policy-document";

export default function PrivacyPage() {
  return (
    <PolicyDocument
      eyebrow="Data Protection & EXIF Hygiene"
      title="Privacy Policy"
      updated="December 2026"
      sections={[
        {
          heading: "1. EXIF Metadata Stripping & Address Privacy",
          body: "All uploaded food photos undergo server-side re-encoding to strip embedded GPS coordinates and device metadata. Exact donor street addresses remain masked from public APIs and are revealed only to the claiming verified NGO or buyer.",
        },
        {
          heading: "2. Authentication & Session Revocation",
          body: "Sessions are stored in HttpOnly SameSite cookies paired with CSRF verification tokens. Sign-out records an immutable revocation digest on the server so logged-out cookies cannot be replayed.",
        },
        {
          heading: "3. RescuePass & Contact Inquiries",
          body: "RescuePass issuance stores only hashed beneficiary PINs and 150 m pickup distance checks. Public inquiries and CSR sponsorship requests are retained strictly to route support via ks19782008@gmail.com.",
        },
      ]}
    />
  );
}
