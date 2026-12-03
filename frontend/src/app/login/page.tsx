"use client";

import React, { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { KeyRound } from "lucide-react";
import { apiFetch, ApiError } from "@/lib/api-client";
import { AuthMeDto, useAuth } from "@/lib/auth-context";
import { AppShell } from "@/components/app-shell";

const STARTER_ACCOUNTS = [
  { email: "donor@saffron.local", label: "Saffron Hearth Bakery", role: "Donor" },
  { email: "ngo@asha.local", label: "Asha Community Kitchen", role: "Coordinator" },
  { email: "volunteer@asha.local", label: "Vikram Singh (Asha)", role: "Volunteer" },
  { email: "admin@rescuebyte.local", label: "RescueByte Operations", role: "Admin" },
  { email: "demo@rescuebyte.local", label: "Demo Operator", role: "Demo" },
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
      <div className="grid gap-8 md:grid-cols-2">
        <section className="rounded-xl border border-[rgba(243,239,230,0.10)] bg-[#151310] p-6 sm:p-8">
          <h1 className="flex items-center gap-2.5 font-display text-2xl text-[#F3EFE6]">
            <KeyRound className="h-5 w-5 text-[#C9A461]" strokeWidth={1.5} aria-hidden="true" />
            Sign in to RescueByte
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#A8A095]">
            Enter your organization email and password to access dispatch, inspection, and handover tools.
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
              <p role="alert" className="rounded-lg bg-[#F87171]/15 px-3.5 py-2.5 text-xs text-[#FCA5A5]">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="min-h-11 w-full rounded-lg bg-[#C9A461] px-4 text-sm font-semibold text-[#0D0C0A] hover:bg-[#D6B472] disabled:opacity-50"
            >
              {busy ? "Signing in..." : "Sign in"}
            </button>
          </form>
        </section>

        <section className="rounded-xl border border-[rgba(243,239,230,0.10)] bg-[#151310] p-6 sm:p-8">
          <h2 className="font-display text-xl text-[#F3EFE6]">
            {demoMode ? "Quick role switch (demo)" : "Provisioned accounts"}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[#A8A095]">
            {demoMode
              ? "Select any account below to switch operator roles immediately."
              : "Click an organization below to populate the email field, then enter your password."}
          </p>
          <div className="mt-5 divide-y divide-[rgba(243,239,230,0.08)]">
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
                className="flex min-h-12 w-full items-center justify-between px-2 py-2.5 text-left text-sm hover:bg-white/[0.03]"
              >
                <div>
                  <div className="font-medium text-[#F3EFE6]">{acct.label}</div>
                  <div className="text-xs text-[#A8A095]">{acct.email}</div>
                </div>
                <span className="text-xs font-medium text-[#C9A461]">{acct.role}</span>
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
      <Suspense fallback={<div className="p-8 text-sm text-[#A8A095]">Loading sign-in...</div>}>
        <LoginFormContent />
      </Suspense>
    </AppShell>
  );
}
