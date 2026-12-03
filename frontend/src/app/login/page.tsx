"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, ShieldCheck } from "lucide-react";
import { apiFetch, ApiError } from "@/lib/api-client";
import { AuthMeDto, useAuth } from "@/lib/auth-context";
import { AppShell } from "@/components/app-shell";

const DEMO_ACCOUNTS = [
  { email: "donor@saffron.local", label: "Donor — Saffron Hearth Bakery", role: "DONOR" },
  { email: "ngo@asha.local", label: "NGO Coordinator — Asha Community Kitchen", role: "NGO_COORDINATOR" },
  { email: "volunteer@asha.local", label: "Volunteer — Vikram Singh (Asha)", role: "VOLUNTEER" },
  { email: "admin@rescuebyte.local", label: "Admin — RescueByte Operations", role: "ADMIN" },
  { email: "demo@rescuebyte.local", label: "Demo Operator", role: "DEMO_OPERATOR" },
];

export default function LoginPage() {
  const { applySession, demoMode } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const onLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const data = await apiFetch<AuthMeDto>("/api/v1/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      applySession(data);
      router.push("/");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Sign-in failed.");
    } finally {
      setBusy(false);
    }
  };

  const onDemoSwitch = async (demoEmail: string) => {
    setError("");
    setBusy(true);
    try {
      const data = await apiFetch<AuthMeDto>("/api/v1/auth/demo-switch", {
        method: "POST",
        body: JSON.stringify({ email: demoEmail }),
      });
      applySession(data);
      if (data.user.role === "VOLUNTEER") router.push("/volunteer");
      else if (data.user.role === "NGO_COORDINATOR") router.push("/dispatch");
      else if (data.user.role === "ADMIN") router.push("/review");
      else router.push("/");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Demo switcher unavailable outside demo mode.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
        <div className="grid gap-6 md:grid-cols-2">
          <section className="rounded-xl border border-[#E7E5E4] bg-white p-6">
            <h1 className="flex items-center gap-2 text-xl font-semibold text-[#1C2420]">
              <KeyRound className="h-5 w-5 text-[#14532D]" strokeWidth={1.5} aria-hidden="true" />
              Sign in to RescueByte
            </h1>
            <p className="mt-1.5 text-sm text-[#5F6B63]">
              Sign in with your organization credentials. Sessions use secure HttpOnly cookies.
            </p>

            <form onSubmit={onLogin} className="mt-5 space-y-4">
              <label className="block text-sm">
                <span className="font-medium text-[#1C2420]">Email address</span>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="donor@saffron.local"
                  className="mt-1 block h-11 w-full rounded-lg px-3 text-sm"
                />
              </label>

              <label className="block text-sm">
                <span className="font-medium text-[#1C2420]">Password</span>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="mt-1 block h-11 w-full rounded-lg px-3 text-sm"
                />
              </label>

              {error && (
                <p role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF3F2] px-3 py-2 text-xs text-[#B42318]">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={busy}
                className="min-h-11 w-full rounded-lg bg-[#14532D] px-4 text-sm font-medium text-white hover:bg-[#166534] disabled:opacity-50"
              >
                {busy ? "Signing in..." : "Sign in"}
              </button>
            </form>
          </section>

          {demoMode && (
          <section className="rounded-xl border border-[#E7E5E4] bg-white p-6">
            <h2 className="flex items-center gap-2 text-base font-semibold text-[#1C2420]">
              <ShieldCheck className="h-4 w-4 text-[#D97706]" strokeWidth={1.5} aria-hidden="true" />
              Demo mode role switcher
            </h2>
            <p className="mt-1.5 text-xs text-[#5F6B63]">
              Active only when the backend runs with DEMO_MODE=true. Open separate browser profiles to test live updates across roles.
            </p>
            <div className="mt-4 space-y-2">
              {DEMO_ACCOUNTS.map((acct) => (
                <button
                  key={acct.email}
                  type="button"
                  disabled={busy}
                  onClick={() => onDemoSwitch(acct.email)}
                  className="flex min-h-11 w-full items-center justify-between rounded-lg border border-[#E7E5E4] bg-[#FAF9F6] px-3 py-2 text-left text-xs hover:bg-[#F4F2ED]"
                >
                  <span className="font-medium text-[#1C2420]">{acct.label}</span>
                  <span className="font-mono-tabular text-[11px] text-[#5F6B63]">{acct.role}</span>
                </button>
              ))}
            </div>
          </section>
          )}
        </div>
      </div>
    </AppShell>
  );
}
