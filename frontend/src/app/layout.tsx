import type { Metadata } from "next";
import "./globals.css";
import { AuthProvider } from "@/lib/auth-context";
import { ErrorBoundary } from "@/components/error-boundary";

export const metadata: Metadata = {
  title: "RescueByte — Surplus Food Logistics & Verification",
  description:
    "Surplus food dispatch platform connecting verified commercial kitchens, NGOs, and volunteers within 5 km with mandatory on-site inspection.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="font-sans">
      <body className="min-h-screen bg-[#F8F9F8] text-[#141917] font-sans antialiased">
        <ErrorBoundary>
          <AuthProvider>{children}</AuthProvider>
        </ErrorBoundary>
      </body>
    </html>
  );
}
