"use client";

import React, { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight } from "lucide-react";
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

const LOCAL_ACCESS_CODE = "RescueByteDemo!2026";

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

  const onInstantRole = async (acctEmail: string) => {
    setError("");
    setBusy(true);
    try {
      const endpoint = demoMode ? "/api/v1/auth/demo-switch" : "/api/v1/auth/login";
      const payload = demoMode ? { email: acctEmail } : { email: acctEmail, password: LOCAL_ACCESS_CODE };
      const data = await apiFetch<AuthMeDto>(endpoint, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      applySession(data);
      navigateAfterLogin(data.user.role);
    } catch (err) {
      setEmail(acctEmail);
      setError(err instanceof ApiError ? err.message : "Could not enter role workspace.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl rounded-2xl border border-[#DCE0DD] bg-[#FFFFFF] p-8 shadow-sm">
      <div className="mb-8 border-b border-[#DCE0DD] pb-6">
        <h1 className="font-display text-3xl font-bold tracking-[-0.025em] text-[#141917]">
          Operator access
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-[#48504B]">
          Select an organization profile on the right to enter immediately without typing a password, or sign in with specific credentials on the left.
        </p>
      </div>

      <div className="grid gap-10 md:grid-cols-12">
        <section className="md:col-span-5">
          <h2 className="font-display text-xl font-bold text-[#141917]">Credentials</h2>
          <form onSubmit={onLogin} className="mt-5 space-y-4">
            <label className="block text-sm">
              <span className="font-medium text-[#141917]">Email address</span>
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
              <span className="font-medium text-[#141917]">Password</span>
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
              <p role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#991B1B]">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="min-h-11 w-full rounded-lg bg-[#134E32] px-4 text-sm font-medium text-white hover:bg-[#0D3824] disabled:opacity-50"
            >
              {busy ? "Signing in..." : "Sign in"}
            </button>
          </form>
        </section>

        <section className="border-t border-[#DCE0DD] pt-8 md:col-span-7 md:border-l md:border-t-0 md:pl-10 md:pt-0">
          <h2 className="font-display text-xl font-bold text-[#141917]">Instant role switch</h2>
          <p className="mt-1.5 text-sm text-[#48504B]">
            Click any verified workspace profile to open that role view immediately.
          </p>
          <div className="mt-5 divide-y divide-[#DCE0DD] border-y border-[#DCE0DD]">
            {STARTER_ACCOUNTS.map((acct) => (
              <button
                key={acct.email}
                type="button"
                disabled={busy}
                onClick={() => void onInstantRole(acct.email)}
                className="flex min-h-14 w-full items-center justify-between px-2 py-3 text-left text-sm transition-colors hover:bg-[#EAECEB]/65"
              >
                <div>
                  <div className="font-semibold text-[#141917]">{acct.label}</div>
                  <div className="font-num text-xs text-[#48504B]">{acct.email}</div>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#134E32]">
                  {acct.role}
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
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
      <Suspense fallback={<div className="p-8 text-sm text-[#4A554E]">Loading access page...</div>}>
        <LoginFormContent />
      </Suspense>
    </AppShell>
  );
}
