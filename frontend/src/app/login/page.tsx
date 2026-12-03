"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, Mail, ShieldCheck } from "lucide-react";
import { apiFetch, ApiError } from "@/lib/api-client";
import { AuthMeDto, useAuth } from "@/lib/auth-context";
import type { PublicContactResponseDto, PublicNgoOptionDto, PublicOverviewDto } from "@/lib/types";
import { AppShell } from "@/components/app-shell";

const STARTER_ACCOUNTS = [
  { email: "donor@saffron.local", label: "Saffron Hearth Bakery", role: "Donor" },
  { email: "ngo@asha.local", label: "Asha Community Kitchen", role: "Coordinator" },
  { email: "volunteer@asha.local", label: "Vikram Singh (Asha)", role: "Volunteer" },
  { email: "admin@rescuebyte.local", label: "RescueByte Operations", role: "Admin" },
  { email: "demo@rescuebyte.local", label: "Demo Operator", role: "Demo" },
];

const LOCAL_ACCESS_CODE = "RescueByteDemo!2026";

type AccessTab = "signin" | "donor" | "volunteer" | "ngo";

function LoginFormContent() {
  const { applySession, demoMode } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next");
  const initialTab = searchParams.get("tab");

  const [tab, setTab] = useState<AccessTab>(
    initialTab === "donor" || initialTab === "volunteer" || initialTab === "ngo" ? initialTab : "signin",
  );

  // Sign-in state
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  // Donor registration state
  const [shopName, setShopName] = useState("");
  const [donorName, setDonorName] = useState("");
  const [donorEmail, setDonorEmail] = useState("");
  const [donorPassword, setDonorPassword] = useState("");
  const [proofRef, setProofRef] = useState("");
  const [areaHint, setAreaHint] = useState("");
  const [address, setAddress] = useState("");

  // Volunteer registration state
  const [volName, setVolName] = useState("");
  const [volEmail, setVolEmail] = useState("");
  const [volPassword, setVolPassword] = useState("");
  const [ngoId, setNgoId] = useState("");
  const [ngos, setNgos] = useState<PublicNgoOptionDto[]>([]);

  // Partner NGO registration state
  const [ngoName, setNgoName] = useState("");
  const [ngoCoordinator, setNgoCoordinator] = useState("");
  const [ngoEmail, setNgoEmail] = useState("");
  const [ngoPassword, setNgoPassword] = useState("");
  const [ngoRegRef, setNgoRegRef] = useState("");
  const [ngoArea, setNgoArea] = useState("");
  const [ngoAddress, setNgoAddress] = useState("");
  const [ngoCapacity, setNgoCapacity] = useState("");

  // Direct owner message state
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactRole, setContactRole] = useState("Volunteer / NGO Onboarding");
  const [contactMessage, setContactMessage] = useState("");
  const [contactResult, setContactResult] = useState<PublicContactResponseDto | null>(null);
  const [contactError, setContactError] = useState("");
  const [sendingContact, setSendingContact] = useState(false);

  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void apiFetch<PublicOverviewDto>("/api/v1/public/overview")
      .then((res) => {
        if (res.verified_ngos && res.verified_ngos.length > 0) {
          setNgos(res.verified_ngos);
          setNgoId(String(res.verified_ngos[0].id));
        }
      })
      .catch(() => {
        // ignore
      });
  }, []);

  const navigateAfterLogin = (role: string) => {
    if (nextPath && nextPath.startsWith("/")) {
      router.push(nextPath);
      return;
    }
    if (role === "VOLUNTEER") router.push("/volunteer");
    else if (role === "NGO_COORDINATOR") router.push("/dispatch");
    else if (role === "ADMIN") router.push("/review");
    else if (role === "DONOR") router.push("/donate");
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
      if (nextPath && nextPath.startsWith("/")) {
        router.push(nextPath);
      } else if (data.user.role === "VOLUNTEER") {
        router.push("/volunteer");
      } else if (data.user.role === "NGO_COORDINATOR") {
        router.push("/dispatch");
      } else if (data.user.role === "ADMIN") {
        router.push("/review");
      } else {
        router.push("/");
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Sign-in failed.");
    } finally {
      setBusy(false);
    }
  };

  const onRegisterDonor = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const data = await apiFetch<AuthMeDto>("/api/v1/auth/register-donor", {
        method: "POST",
        body: JSON.stringify({
          shop_name: shopName,
          full_name: donorName,
          email: donorEmail,
          password: donorPassword,
          proof_reference: proofRef,
          area_hint: areaHint,
          address,
        }),
      });
      applySession(data);
      navigateAfterLogin(data.user.role);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Shop verification failed.");
    } finally {
      setBusy(false);
    }
  };

  const onRegisterVolunteer = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const data = await apiFetch<AuthMeDto>("/api/v1/auth/register-volunteer", {
        method: "POST",
        body: JSON.stringify({
          full_name: volName,
          email: volEmail,
          password: volPassword,
          ngo_org_id: ngoId ? Number(ngoId) : null,
        }),
      });
      applySession(data);
      navigateAfterLogin(data.user.role);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Volunteer registration failed.");
    } finally {
      setBusy(false);
    }
  };

  const onRegisterNgo = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const data = await apiFetch<AuthMeDto>("/api/v1/auth/register-ngo", {
        method: "POST",
        body: JSON.stringify({
          ngo_name: ngoName,
          full_name: ngoCoordinator,
          email: ngoEmail,
          password: ngoPassword,
          registration_ref: ngoRegRef,
          area_hint: ngoArea,
          address: ngoAddress,
          capacity_kg: Number(ngoCapacity) || 80,
        }),
      });
      applySession(data);
      navigateAfterLogin(data.user.role);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "NGO registration failed.");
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
      if (nextPath && nextPath.startsWith("/")) {
        router.push(nextPath);
      } else if (data.user.role === "VOLUNTEER") {
        router.push("/volunteer");
      } else if (data.user.role === "NGO_COORDINATOR") {
        router.push("/dispatch");
      } else if (data.user.role === "ADMIN") {
        router.push("/review");
      } else {
        router.push("/");
      }
    } catch (err) {
      setEmail(acctEmail);
      setError(err instanceof ApiError ? err.message : "Could not enter role workspace.");
    } finally {
      setBusy(false);
    }
  };

  const onSendOwnerContact = async (e: React.FormEvent) => {
    e.preventDefault();
    setContactError("");
    setContactResult(null);
    setSendingContact(true);
    try {
      const res = await apiFetch<PublicContactResponseDto>("/api/v1/public/contact", {
        method: "POST",
        body: JSON.stringify({
          sender_name: contactName,
          sender_email: contactEmail,
          role_type: contactRole,
          message: contactMessage,
        }),
      });
      setContactResult(res);
      setContactMessage("");
    } catch (err) {
      setContactError(err instanceof ApiError ? err.message : "Could not send request.");
    } finally {
      setSendingContact(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl rounded-2xl border border-[#DCE0DD] bg-[#FFFFFF] p-8 shadow-sm">
      <div className="mb-8 border-b border-[#DCE0DD] pb-6">
        <h1 className="font-display text-3xl font-medium tracking-[-0.025em] text-[#141715]">
          Operator access & verification
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-[#48504B]">
          Public food scanning needs no account. Verify your kitchen or shop to assign NGOs, register as a pickup volunteer, or sign in directly below.
        </p>

        <div role="tablist" aria-label="Access mode" className="mt-5 flex flex-wrap gap-2">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "signin"}
            onClick={() => {
              setError("");
              setTab("signin");
            }}
            className={`rounded-lg px-4 py-2 text-xs font-medium transition-colors ${
              tab === "signin"
                ? "bg-[#134E32] text-white"
                : "border border-[#DCE0DD] bg-[#F4F5F4] text-[#48504B] hover:text-[#141715]"
            }`}
          >
            Sign in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "donor"}
            onClick={() => {
              setError("");
              setTab("donor");
            }}
            className={`rounded-lg px-4 py-2 text-xs font-medium transition-colors ${
              tab === "donor"
                ? "bg-[#134E32] text-white"
                : "border border-[#DCE0DD] bg-[#F4F5F4] text-[#48504B] hover:text-[#141715]"
            }`}
          >
            Verify shop / donor
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "volunteer"}
            onClick={() => {
              setError("");
              setTab("volunteer");
            }}
            className={`rounded-lg px-4 py-2 text-xs font-medium transition-colors ${
              tab === "volunteer"
                ? "bg-[#134E32] text-white"
                : "border border-[#DCE0DD] bg-[#F4F5F4] text-[#48504B] hover:text-[#141715]"
            }`}
          >
            Register as volunteer
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "ngo"}
            onClick={() => {
              setError("");
              setTab("ngo");
            }}
            className={`rounded-lg px-4 py-2 text-xs font-medium transition-colors ${
              tab === "ngo"
                ? "bg-[#134E32] text-white"
                : "border border-[#DCE0DD] bg-[#F4F5F4] text-[#48504B] hover:text-[#141715]"
            }`}
          >
            Partner NGO
          </button>
        </div>
      </div>

      <div className="grid gap-10 md:grid-cols-12">
        <section className="md:col-span-5">
          {tab === "signin" && (
            <>
              <h2 className="font-display text-xl font-medium text-[#141715]">Credentials</h2>
              <form onSubmit={onLogin} className="mt-5 space-y-4">
                <label className="block text-sm">
                  <span className="font-medium text-[#141715]">Email address</span>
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
                  <span className="font-medium text-[#141715]">Password</span>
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
            </>
          )}

          {tab === "donor" && (
            <>
              <h2 className="font-display text-xl font-medium text-[#141715]">Verify shop or kitchen</h2>
              <p className="mt-1 text-xs text-[#48504B]">
                Enter your shop details and license/proof reference to verify as a donor and assign NGOs.
              </p>
              <form onSubmit={onRegisterDonor} className="mt-4 space-y-3">
                <label className="block text-xs font-medium text-[#141715]">
                  Shop / kitchen name
                  <input
                    type="text"
                    required
                    value={shopName}
                    onChange={(e) => setShopName(e.target.value)}
                    placeholder="Green Oven Bakery"
                    className="mt-1 block h-10 w-full px-3 text-sm"
                  />
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block text-xs font-medium text-[#141715]">
                    Contact person
                    <input
                      type="text"
                      required
                      value={donorName}
                      onChange={(e) => setDonorName(e.target.value)}
                      placeholder="Riya Sharma"
                      className="mt-1 block h-10 w-full px-3 text-sm"
                    />
                  </label>
                  <label className="block text-xs font-medium text-[#141715]">
                    Shop license / proof ref
                    <input
                      type="text"
                      required
                      value={proofRef}
                      onChange={(e) => setProofRef(e.target.value)}
                      placeholder="FSSAI-294810"
                      className="mt-1 block h-10 w-full px-3 text-sm"
                    />
                  </label>
                </div>
                <label className="block text-xs font-medium text-[#141715]">
                  Area hint
                  <input
                    type="text"
                    required
                    value={areaHint}
                    onChange={(e) => setAreaHint(e.target.value)}
                    className="mt-1 block h-10 w-full px-3 text-sm"
                  />
                </label>
                <label className="block text-xs font-medium text-[#141715]">
                  Pickup street address
                  <input
                    type="text"
                    required
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="18 Church Street, Bengaluru"
                    className="mt-1 block h-10 w-full px-3 text-sm"
                  />
                </label>
                <label className="block text-xs font-medium text-[#141715]">
                  Work email
                  <input
                    type="email"
                    required
                    value={donorEmail}
                    onChange={(e) => setDonorEmail(e.target.value)}
                    placeholder="owner@greenoven.local"
                    className="mt-1 block h-10 w-full px-3 text-sm"
                  />
                </label>
                <label className="block text-xs font-medium text-[#141715]">
                  Password (8+ chars)
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={donorPassword}
                    onChange={(e) => setDonorPassword(e.target.value)}
                    className="mt-1 block h-10 w-full px-3 text-sm"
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
                  {busy ? "Verifying shop..." : "Verify shop & continue to donate"}
                </button>
              </form>
            </>
          )}

          {tab === "volunteer" && (
            <>
              <h2 className="font-display text-xl font-medium text-[#141715]">Register as volunteer</h2>
              <p className="mt-1 text-xs text-[#48504B]">
                Join an active local NGO to accept pickups, log arrival inspections, and complete meal handovers.
              </p>
              <form onSubmit={onRegisterVolunteer} className="mt-4 space-y-3">
                <label className="block text-xs font-medium text-[#141715]">
                  Full name
                  <input
                    type="text"
                    required
                    value={volName}
                    onChange={(e) => setVolName(e.target.value)}
                    placeholder="Kiran Rao"
                    className="mt-1 block h-10 w-full px-3 text-sm"
                  />
                </label>
                <label className="block text-xs font-medium text-[#141715]">
                  Partner NGO
                  <select
                    value={ngoId}
                    onChange={(e) => setNgoId(e.target.value)}
                    className="mt-1 block h-10 w-full px-3 text-sm"
                  >
                    {ngos.length === 0 ? (
                      <option value="">Default verified NGO</option>
                    ) : (
                      ngos.map((n) => (
                        <option key={n.id} value={String(n.id)}>
                          {n.name} ({n.area_hint})
                        </option>
                      ))
                    )}
                  </select>
                </label>
                <label className="block text-xs font-medium text-[#141715]">
                  Email address
                  <input
                    type="email"
                    required
                    value={volEmail}
                    onChange={(e) => setVolEmail(e.target.value)}
                    placeholder="kiran@volunteer.local"
                    className="mt-1 block h-10 w-full px-3 text-sm"
                  />
                </label>
                <label className="block text-xs font-medium text-[#141715]">
                  Password (8+ chars)
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={volPassword}
                    onChange={(e) => setVolPassword(e.target.value)}
                    className="mt-1 block h-10 w-full px-3 text-sm"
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
                  {busy ? "Creating account..." : "Create volunteer profile"}
                </button>
              </form>
            </>
          )}

          {tab === "ngo" && (
            <>
              <h2 className="font-display text-xl font-medium text-[#141715]">Partner as NGO / shelter</h2>
              <p className="mt-1 text-xs text-[#48504B]">
                Connect your community kitchen to claim nearby surplus food batches and assign pickup volunteers.
              </p>
              <form onSubmit={onRegisterNgo} className="mt-4 space-y-3">
                <label className="block text-xs font-medium text-[#141715]">
                  NGO / shelter name
                  <input
                    type="text"
                    required
                    value={ngoName}
                    onChange={(e) => setNgoName(e.target.value)}
                    placeholder="Seva Community Kitchen"
                    className="mt-1 block h-10 w-full px-3 text-sm"
                  />
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block text-xs font-medium text-[#141715]">
                    Coordinator name
                    <input
                      type="text"
                      required
                      value={ngoCoordinator}
                      onChange={(e) => setNgoCoordinator(e.target.value)}
                      placeholder="Meera Nair"
                      className="mt-1 block h-10 w-full px-3 text-sm"
                    />
                  </label>
                  <label className="block text-xs font-medium text-[#141715]">
                    Reg / trust ID
                    <input
                      type="text"
                      required
                      value={ngoRegRef}
                      onChange={(e) => setNgoRegRef(e.target.value)}
                      placeholder="TRUST-4081"
                      className="mt-1 block h-10 w-full px-3 text-sm"
                    />
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block text-xs font-medium text-[#141715]">
                    Service area
                    <input
                      type="text"
                      required
                      value={ngoArea}
                      onChange={(e) => setNgoArea(e.target.value)}
                      className="mt-1 block h-10 w-full px-3 text-sm"
                    />
                  </label>
                  <label className="block text-xs font-medium text-[#141715]">
                    Daily capacity (kg)
                    <input
                      type="number"
                      min={1}
                      max={5000}
                      required
                      value={ngoCapacity}
                      onChange={(e) => setNgoCapacity(e.target.value)}
                      className="mt-1 block h-10 w-full px-3 text-sm"
                    />
                  </label>
                </div>
                <label className="block text-xs font-medium text-[#141715]">
                  Drop-off address
                  <input
                    type="text"
                    required
                    value={ngoAddress}
                    onChange={(e) => setNgoAddress(e.target.value)}
                    placeholder="12th Main, Indiranagar, Bengaluru"
                    className="mt-1 block h-10 w-full px-3 text-sm"
                  />
                </label>
                <label className="block text-xs font-medium text-[#141715]">
                  Coordinator email
                  <input
                    type="email"
                    required
                    value={ngoEmail}
                    onChange={(e) => setNgoEmail(e.target.value)}
                    placeholder="coord@seva.local"
                    className="mt-1 block h-10 w-full px-3 text-sm"
                  />
                </label>
                <label className="block text-xs font-medium text-[#141715]">
                  Password (8+ chars)
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={ngoPassword}
                    onChange={(e) => setNgoPassword(e.target.value)}
                    className="mt-1 block h-10 w-full px-3 text-sm"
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
                  {busy ? "Registering NGO..." : "Register partner NGO"}
                </button>
              </form>
            </>
          )}
        </section>

        <section className="border-t border-[#DCE0DD] pt-8 md:col-span-7 md:border-l md:border-t-0 md:pl-10 md:pt-0">
          {demoMode ? (
            <>
              <h2 className="font-display text-xl font-medium text-[#141715]">Demo role switch</h2>
              <p className="mt-1.5 text-sm text-[#48504B]">
                Demo mode active—click a seeded profile to preview that workspace role.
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
                      <div className="font-medium text-[#141715]">{acct.label}</div>
                      <div className="font-num text-xs text-[#48504B]">{acct.email}</div>
                    </div>
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#134E32]">
                      {acct.role}
                      <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </span>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <div className="space-y-6">
              <div>
                <p className="font-num text-xs font-medium text-[#9A4316]">Owner & Coordination Desk</p>
                <h2 className="mt-1 font-display text-xl font-medium text-[#141715]">
                  Direct inquiry & partner verification
                </h2>
                <p className="mt-1.5 text-sm text-[#48504B]">
                  Every new volunteer registration, shop onboarding, NGO partnership inquiry, and daily analysis routes directly to{" "}
                  <a href="mailto:ks19782008@gmail.com" className="font-medium text-[#134E32] hover:underline">
                    ks19782008@gmail.com
                  </a>.
                </p>
              </div>

              <div className="grid gap-4 border-y border-[#DCE0DD] py-4 sm:grid-cols-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-[#141715]">
                    <ShieldCheck className="h-3.5 w-3.5 text-[#134E32]" strokeWidth={1.75} />
                    Verified Shops
                  </div>
                  <p className="text-xs text-[#48504B]">List real surplus batches with fresh tray photos & temperature proof.</p>
                </div>
                <div className="space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-[#141715]">
                    <ShieldCheck className="h-3.5 w-3.5 text-[#134E32]" strokeWidth={1.75} />
                    NGOs (5 km)
                  </div>
                  <p className="text-xs text-[#48504B]">Claim nearby verified food & receive instant OTP pickup codes.</p>
                </div>
                <div className="space-y-1">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-[#141715]">
                    <ShieldCheck className="h-3.5 w-3.5 text-[#134E32]" strokeWidth={1.75} />
                    Volunteers
                  </div>
                  <p className="text-xs text-[#48504B]">Perform 5-point in-person food checks & complete handover.</p>
                </div>
              </div>

              <form onSubmit={onSendOwnerContact} className="space-y-3 pt-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-base font-medium text-[#141715]">
                    Message owner directly (ks19782008@gmail.com)
                  </h3>
                  <a
                    href="mailto:ks19782008@gmail.com"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#134E32] hover:underline"
                  >
                    <Mail className="h-3.5 w-3.5" strokeWidth={1.75} />
                    Open Gmail
                  </a>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block text-xs font-medium text-[#141715]">
                    Your name
                    <input
                      type="text"
                      required
                      value={contactName}
                      onChange={(e) => setContactName(e.target.value)}
                      placeholder="Full name"
                      className="mt-1 block h-10 w-full px-3 text-sm"
                    />
                  </label>
                  <label className="block text-xs font-medium text-[#141715]">
                    Your email
                    <input
                      type="email"
                      required
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      placeholder="you@organization.org"
                      className="mt-1 block h-10 w-full px-3 text-sm"
                    />
                  </label>
                </div>
                <label className="block text-xs font-medium text-[#141715]">
                  Request type
                  <select
                    value={contactRole}
                    onChange={(e) => setContactRole(e.target.value)}
                    className="mt-1 block h-10 w-full px-3 text-sm"
                  >
                    <option value="Volunteer Request">Volunteer Request</option>
                    <option value="NGO Partnership Request">NGO Partnership Request</option>
                    <option value="Donor Kitchen Onboarding">Donor Kitchen Onboarding</option>
                    <option value="General Report / Support">General Report / Support</option>
                  </select>
                </label>
                <label className="block text-xs font-medium text-[#141715]">
                  Details
                  <textarea
                    required
                    rows={3}
                    value={contactMessage}
                    onChange={(e) => setContactMessage(e.target.value)}
                    placeholder="Share your NGO location, volunteer availability, or batch capacity..."
                    className="mt-1 block w-full p-3 text-sm"
                  />
                </label>

                {contactError && (
                  <p role="alert" className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]">
                    {contactError}
                  </p>
                )}
                {contactResult && (
                  <div className="rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] p-3 text-xs text-[#14532D] space-y-1.5">
                    <p className="font-medium">Request logged for {contactResult.recipient}.</p>
                    <a
                      href={contactResult.mailto_url}
                      className="inline-flex items-center gap-1 font-semibold underline"
                    >
                      Send directly from your email client →
                    </a>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={sendingContact}
                  className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#134E32] px-4 text-xs font-medium text-white hover:bg-[#0D3824] disabled:opacity-50"
                >
                  {sendingContact ? "Sending..." : "Send request to ks19782008@gmail.com"}
                </button>
              </form>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <AppShell>
      <Suspense fallback={<div className="py-12 text-center text-sm text-[#48504B]">Loading access...</div>}>
        <LoginFormContent />
      </Suspense>
    </AppShell>
  );
}
