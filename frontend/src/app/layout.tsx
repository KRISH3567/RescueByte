import type { Metadata } from "next";
import "./globals.css";
import { AuthProvider } from "@/lib/auth-context";
import { ErrorBoundary } from "@/components/error-boundary";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://rescuebyte.onrender.com";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "RescueByte — Surplus Food Logistics & Verification",
  description:
    "Surplus food rescue and 0%–40% fair-price dispatch platform connecting kitchens directly with verified NGOs and local buyers within 5 km with mandatory 5/5 inspection and escrow protection.",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    title: "RescueByte — Surplus Food Logistics & Verification",
    description:
      "Donate surplus free or sell at 0%–40% capped fair pricing directly to verified NGOs and local buyers within 5 km.",
    type: "website",
    siteName: "RescueByte",
    url: "/",
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="font-sans">
      <body className="min-h-screen bg-[#F4F5F4] text-[#141715] font-sans antialiased">
        <ErrorBoundary>
          <AuthProvider>{children}</AuthProvider>
        </ErrorBoundary>
      </body>
    </html>
  );
}
