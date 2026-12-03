"use client";

import React, { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { KeyRound, ShieldCheck } from "lucide-react";
import { apiFetch, ApiError } from "@/lib/api-client";
import { AuthMeDto, useAuth } from "@/lib/auth-context";
import { AppShell } from "@/components/app-shell";

const STARTER_ACCOUNTS = [
  { email: "donor@saffron.local", label: "Donor — Saffron Hearth Bakery", role: "DONOR" },
  { email: "ngo@asha.local", label: "NGO Coordinator — Asha Community Kitchen", role: "NGO_COORDINATOR" },
  { email: "volunteer@asha.local", label: "Volunteer — Vikram Singh (Asha)", role: "VOLUNTEER" },
  { email: "admin@rescuebyte.local", label: "Admin — RescueByte Operations", role: "ADMIN" },
  { email: "demo@rescuebyte.local", label: "Demo Operator", role: "DEMO_OPERATOR" },
];

function LoginFormContent() {
  const { applySession, demoMode } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const navigateAfterLogin = (role: string) => {
    if (nextPath && nextPath.startsWith("/")) {
      router.push(nextPath);
      return;
    }
    if (role === "VOLUNTEER") router.push("/volunteer");
    else if (role === "NGO_COORDINATOR") router.push("/dispatch");
    else if (role === "ADMIN") router.push("/review");
    else router.push("/");
  };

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
      navigateAfterLogin(data.user.role);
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
      navigateAfterLogin(data.user.role);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Demo switcher unavailable outside demo mode.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <div className="grid gap-6 md:grid-cols-2">
        <section className="border border-[rgba(243,239,230,0.16)] bg-[#11100D] p-6 sm:p-8">
          <span className="font-mono-tabular text-[11px] uppercase tracking-[0.2em] text-[#C9A461]">
            Operator Access
          </span>
          <h1 className="mt-2 flex items-center gap-2 font-display text-2xl text-[#F3EFE6]">
            <KeyRound className="h-5 w-5 text-[#C9A461]" strokeWidth={1.5} aria-hidden="true" />
            Sign in to RescueByte
          </h1>
          <p className="mt-2 text-sm text-[#9E978B]">
            Sign in with your organization credentials. Sessions use secure HttpOnly cookies and CSRF protection.
          </p>

          <form onSubmit={onLogin} className="mt-6 space-y-4">
            <label className="block text-sm">
              <span className="font-medium text-[#F3EFE6]">Email address</span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="donor@saffron.local"
                className="mt-1.5 block h-11 w-full px-3 text-sm"
              />
            </label>

            <label className="block text-sm">
              <span className="font-medium text-[#F3EFE6]">Password</span>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="mt-1.5 block h-11 w-full px-3 text-sm"
              />
            </label>

            {error && (
              <p role="alert" className="border border-[rgba(248,113,113,0.4)] bg-[#181612] px-3 py-2 text-xs text-[#F87171]">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="min-h-11 w-full border border-[#C9A461] bg-[#C9A461] px-4 text-xs font-semibold uppercase tracking-[0.16em] text-[#0D0C0A] hover:bg-[#D6B472] disabled:opacity-50"
            >
              {busy ? "Signing in..." : "Sign in"}
            </button>
          </form>
        </section>

        <section className="border border-[rgba(243,239,230,0.16)] bg-[#11100D] p-6 sm:p-8">
          <span className="font-mono-tabular text-[11px] uppercase tracking-[0.2em] text-[#C9A461]">
            {demoMode ? "Demo Controls" : "Starter Organizations"}
          </span>
          <h2 className="mt-2 flex items-center gap-2 font-display text-xl text-[#F3EFE6]">
            <ShieldCheck className="h-4 w-4 text-[#C9A461]" strokeWidth={1.5} aria-hidden="true" />
            {demoMode ? "Demo mode role switcher" : "Provisioned local accounts"}
          </h2>
          <p className="mt-2 text-xs leading-relaxed text-[#9E978B]">
            {demoMode
              ? "Active only when DEMO_MODE=true. Click any role below to switch immediately."
              : "Fake donations are disabled (DEMO_MODE=false). Select an email below to pre-fill the login field, then enter your password."}
          </p>
          <div className="mt-5 space-y-2">
            {STARTER_ACCOUNTS.map((acct) => (
              <button
                key={acct.email}
                type="button"
                disabled={busy}
                onClick={() => {
                  if (demoMode) {
                    void onDemoSwitch(acct.email);
                  } else {
                    setEmail(acct.email);
                  }
                }}
                className="flex min-h-11 w-full items-center justify-between border border-[rgba(243,239,230,0.16)] bg-[#0D0C0A] px-3.5 py-2 text-left text-xs hover:border-[#C9A461]"
              >
                <div>
                  <div className="font-medium text-[#F3EFE6]">{acct.label}</div>
                  <div className="font-mono-tabular text-[11px] text-[#9E978B]">{acct.email}</div>
                </div>
                <span className="font-mono-tabular text-[11px] uppercase tracking-[0.12em] text-[#C9A461]">
                  {acct.role}
                </span>
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <AppShell>
      <Suspense fallback={<div className="p-8 text-sm text-[#9E978B]">Loading sign-in...</div>}>
        <LoginFormContent />
      </Suspense>
    </AppShell>
  );
}
