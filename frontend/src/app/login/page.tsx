"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { MapPin } from "lucide-react";
import { apiFetch, ApiError } from "@/lib/api-client";
import { AuthMeDto, useAuth } from "@/lib/auth-context";
import { sanitizeNextPath } from "@/lib/format";
import { AppShell } from "@/components/app-shell";
import { PublicInquiryPanel } from "@/components/public-inquiry-panel";

type AccessTab = "signin" | "donor" | "receiver";

function LoginFormContent() {
  const { applySession, demoMode } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const safeNext = sanitizeNextPath(searchParams.get("next"));
  const initialTab = searchParams.get("tab");

  const [tab, setTab] = useState<AccessTab>(
    initialTab === "donor" || initialTab === "receiver" ? initialTab : "signin",
  );

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  // Donor Onboarding (shop_hotel | home_donor)
  const [donorSubtype, setDonorSubtype] = useState<"shop_hotel" | "home_donor">("shop_hotel");
  const [shopName, setShopName] = useState("");
  const [donorName, setDonorName] = useState("");
  const [donorEmail, setDonorEmail] = useState("");
  const [donorPassword, setDonorPassword] = useState("");
  const [proofRef, setProofRef] = useState("");
  const [areaHint, setAreaHint] = useState("");
  const [address, setAddress] = useState("");
  const [donorLat, setDonorLat] = useState("12.9716");
  const [donorLng, setDonorLng] = useState("77.5946");
  const [acceptedTerms, setAcceptedTerms] = useState(false);

  // Receiver Onboarding (verified_ngo | buy_and_donate | individual_buyer)
  const [receiverSubtype, setReceiverSubtype] = useState<"verified_ngo" | "buy_and_donate" | "individual_buyer">("verified_ngo");
  const [orgName, setOrgName] = useState("");
  const [recName, setRecName] = useState("");
  const [recEmail, setRecEmail] = useState("");
  const [recPassword, setRecPassword] = useState("");
  const [recRef, setRecRef] = useState("PERSONAL-BUYER");
  const [recArea, setRecArea] = useState("");
  const [recAddress, setRecAddress] = useState("");
  const [recCapacity, setRecCapacity] = useState("60");
  const [recLat, setRecLat] = useState("12.9784");
  const [recLng, setRecLng] = useState("77.6105");
  const [acceptedReceiverTerms, setAcceptedReceiverTerms] = useState(false);

  const [error, setError] = useState("");
  const [pendingNotice, setPendingNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const routeAfterAuth = (data: AuthMeDto) => {
    if (safeNext) {
      router.push(safeNext);
      return;
    }
    if (data.user.login_role === "admin") router.push("/admin");
    else if (data.user.login_role === "receiver") router.push("/dispatch");
    else if (data.user.login_role === "donor") router.push("/donate");
    else router.push("/");
  };

  const onLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setPendingNotice("");
    setBusy(true);
    try {
      const data = await apiFetch<AuthMeDto>("/api/v1/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      applySession(data);
      routeAfterAuth(data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Sign-in failed.");
    } finally {
      setBusy(false);
    }
  };

  const captureGps = (target: "donor" | "receiver") => {
    if (!navigator.geolocation) {
      setError("Browser GPS unavailable; keep default coordinates or enter them manually.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude.toFixed(5);
        const lng = pos.coords.longitude.toFixed(5);
        if (target === "donor") {
          setDonorLat(lat);
          setDonorLng(lng);
        } else {
          setRecLat(lat);
          setRecLng(lng);
        }
      },
      () => setError("Could not read browser GPS; check location permissions."),
    );
  };

  const onRegisterDonor = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setPendingNotice("");
    if (donorSubtype === "shop_hotel" && !acceptedTerms) {
      setError("Please confirm the RescueByte Food-Safety Terms & FSSAI Liability agreement.");
      return;
    }
    setBusy(true);
    try {
      const data = await apiFetch<AuthMeDto>("/api/v1/auth/register-donor", {
        method: "POST",
        body: JSON.stringify({
          account_subtype: donorSubtype,
          shop_name: shopName,
          full_name: donorName,
          email: donorEmail,
          password: donorPassword,
          proof_reference: proofRef,
          accepted_terms: donorSubtype === "shop_hotel" ? acceptedTerms : true,
          area_hint: areaHint,
          address,
          latitude: Number(donorLat) || 12.9716,
          longitude: Number(donorLng) || 77.5946,
        }),
      });
      applySession(data);
      if (!data.organization.is_verified) {
        setPendingNotice("Account created with PENDING verification. An administrator must approve your FSSAI/shop proof before publishing listings.");
      } else {
        routeAfterAuth(data);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Donor registration failed.");
    } finally {
      setBusy(false);
    }
  };

  const onRegisterReceiver = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setPendingNotice("");
    if (!acceptedReceiverTerms) {
      setError("Please accept the RescueByte Terms, Privacy Policy, and 5/5 inspection rules.");
      return;
    }
    setBusy(true);
    try {
      const data = await apiFetch<AuthMeDto>("/api/v1/auth/register-receiver", {
        method: "POST",
        body: JSON.stringify({
          account_subtype: receiverSubtype,
          organization_name: receiverSubtype === "individual_buyer" ? `${recName.trim()} (Personal)` : orgName,
          full_name: recName,
          email: recEmail,
          password: recPassword,
          registration_ref: recRef || "PERSONAL-BUYER",
          accepted_terms: acceptedReceiverTerms,
          area_hint: recArea,
          address: recAddress,
          capacity_kg: receiverSubtype === "individual_buyer" ? 3 : Number(recCapacity) || 60,
          latitude: Number(recLat) || 12.9784,
          longitude: Number(recLng) || 77.6105,
        }),
      });
      applySession(data);
      if (!data.organization.is_verified) {
        setPendingNotice("NGO/Buyer organization created with PENDING verification. Admin verification unlocks bulk 5 km claims.");
      } else {
        routeAfterAuth(data);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Receiver registration failed.");
    } finally {
      setBusy(false);
    }
  };

  const onDemoSwitch = async (acctEmail: string) => {
    if (!demoMode) return;
    setError("");
    setBusy(true);
    try {
      const data = await apiFetch<AuthMeDto>("/api/v1/auth/demo-switch", {
        method: "POST",
        body: JSON.stringify({ email: acctEmail }),
      });
      applySession(data);
      routeAfterAuth(data);
    } catch (err) {
      setEmail(acctEmail);
      setError(err instanceof ApiError ? err.message : "Could not enter demo profile.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl rounded-2xl border border-[#DCE0DD] bg-[#FFFFFF] p-8 shadow-sm">
      <div className="mb-8 border-b border-[#DCE0DD] pb-6">
        <h1 className="font-display text-3xl font-medium tracking-[-0.025em] text-[#141715]">
          Two-portal access: Donor & Receiver
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-[#48504B]">
          RescueByte enforces strictly two user-facing logins (Donor or Receiver) plus Admin oversight — zero volunteer logins and zero sponsor accounts.
        </p>

        <div role="tablist" aria-label="Access portal" className="mt-5 flex flex-wrap gap-2">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "signin"}
            onClick={() => { setError(""); setPendingNotice(""); setTab("signin"); }}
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
            onClick={() => { setError(""); setPendingNotice(""); setTab("donor"); }}
            className={`rounded-lg px-4 py-2 text-xs font-medium transition-colors ${
              tab === "donor"
                ? "bg-[#134E32] text-white"
                : "border border-[#DCE0DD] bg-[#F4F5F4] text-[#48504B] hover:text-[#141715]"
            }`}
          >
            Register: Donor Portal
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "receiver"}
            onClick={() => { setError(""); setPendingNotice(""); setTab("receiver"); }}
            className={`rounded-lg px-4 py-2 text-xs font-medium transition-colors ${
              tab === "receiver"
                ? "bg-[#134E32] text-white"
                : "border border-[#DCE0DD] bg-[#F4F5F4] text-[#48504B] hover:text-[#141715]"
            }`}
          >
            Register: Receiver Portal
          </button>
        </div>
      </div>

      {pendingNotice && (
        <div role="status" className="mb-6 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-4 text-sm text-[#92400E]">
          {pendingNotice}
        </div>
      )}

      <div className="grid gap-10 md:grid-cols-12">
        <section className="md:col-span-5">
          {tab === "signin" && (
            <>
              <h2 className="font-display text-xl font-medium text-[#141715]">Account credentials</h2>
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
              <h2 className="font-display text-xl font-medium text-[#141715]">Donor onboarding</h2>
              <p className="mt-1 text-xs text-[#48504B]">
                List surplus at Rs 0 Free or 1%–40% MRP cap. Shop/Hotel accounts undergo admin verification.
              </p>
              <form onSubmit={onRegisterDonor} className="mt-4 space-y-3">
                <label className="block text-xs font-medium text-[#141715]">
                  Donor subtype
                  <select
                    value={donorSubtype}
                    onChange={(e) => setDonorSubtype(e.target.value as "shop_hotel" | "home_donor")}
                    className="mt-1 block h-10 w-full px-3 text-sm"
                  >
                    <option value="shop_hotel">Shop / Hotel / Bakery</option>
                    <option value="home_donor">Home Donor (Micro Surplus)</option>
                  </select>
                </label>
                <label className="block text-xs font-medium text-[#141715]">
                  Kitchen / shop name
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
                    {donorSubtype === "shop_hotel" ? "14-digit FSSAI License *" : "Proof reference"}
                    <input
                      type="text"
                      required
                      value={proofRef}
                      onChange={(e) => setProofRef(e.target.value)}
                      placeholder={donorSubtype === "shop_hotel" ? "11223344556677" : "HOME-ID-01"}
                      className="mt-1 block h-10 w-full px-3 text-sm tabular-nums"
                    />
                  </label>
                </div>
                <label className="block text-xs font-medium text-[#141715]">
                  Locality / zone
                  <input
                    type="text"
                    required
                    value={areaHint}
                    onChange={(e) => setAreaHint(e.target.value)}
                    placeholder="Indiranagar"
                    className="mt-1 block h-10 w-full px-3 text-sm"
                  />
                </label>
                <label className="block text-xs font-medium text-[#141715]">
                  Pickup address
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
                <div className="grid grid-cols-3 items-end gap-2">
                  <label className="block text-xs font-medium text-[#141715]">
                    Latitude
                    <input
                      type="number"
                      step="any"
                      value={donorLat}
                      onChange={(e) => setDonorLat(e.target.value)}
                      className="mt-1 block h-10 w-full px-2.5 text-xs tabular-nums"
                    />
                  </label>
                  <label className="block text-xs font-medium text-[#141715]">
                    Longitude
                    <input
                      type="number"
                      step="any"
                      value={donorLng}
                      onChange={(e) => setDonorLng(e.target.value)}
                      className="mt-1 block h-10 w-full px-2.5 text-xs tabular-nums"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => captureGps("donor")}
                    className="inline-flex h-10 items-center justify-center gap-1 rounded-lg border border-[#C4C9C5] bg-[#F4F5F4] px-2.5 text-xs font-medium text-[#141715] hover:border-[#134E32]"
                  >
                    <MapPin className="h-3.5 w-3.5 text-[#134E32]" strokeWidth={1.75} />
                    Use GPS
                  </button>
                </div>
                {donorSubtype === "shop_hotel" && (
                  <label className="flex items-start gap-2 text-xs text-[#48504B]">
                    <input
                      type="checkbox"
                      checked={acceptedTerms}
                      onChange={(e) => setAcceptedTerms(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span>
                      I confirm my FSSAI license is valid and accept the{" "}
                      <Link href="/terms" className="font-medium text-[#134E32] underline">
                        RescueByte Food-Safety Terms &amp; Liability
                      </Link>
                      .
                    </span>
                  </label>
                )}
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
                  {busy ? "Submitting..." : "Submit Donor registration"}
                </button>
              </form>
            </>
          )}

          {tab === "receiver" && (
            <>
              <h2 className="font-display text-xl font-medium text-[#141715]">Receiver onboarding</h2>
              <p className="mt-1 text-xs text-[#48504B]">
                Verified NGOs claim &gt;= 10 kg batches with their own staff; local buyers reserve up to 3 kg/day walk-in slots.
              </p>
              <form onSubmit={onRegisterReceiver} className="mt-4 space-y-3">
                <label className="block text-xs font-medium text-[#141715]">
                  Receiver subtype
                  <select
                    value={receiverSubtype}
                    onChange={(e) => setReceiverSubtype(e.target.value as "verified_ngo" | "buy_and_donate" | "individual_buyer")}
                    className="mt-1 block h-10 w-full px-3 text-sm"
                  >
                    <option value="verified_ngo">Verified NGO / Shelter (&lt;5 km bulk claims)</option>
                    <option value="buy_and_donate">Buy &amp; Donate Sponsor (Escrow paid for NGO)</option>
                    <option value="individual_buyer">Walk-In Buyer (&lt;=3 kg/day, max 2 slots)</option>
                  </select>
                </label>

                {receiverSubtype !== "individual_buyer" && (
                  <label className="block text-xs font-medium text-[#141715]">
                    Organization / NGO name
                    <input
                      type="text"
                      required
                      value={orgName}
                      onChange={(e) => setOrgName(e.target.value)}
                      placeholder="Seva Community Kitchen"
                      className="mt-1 block h-10 w-full px-3 text-sm"
                    />
                  </label>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <label className="block text-xs font-medium text-[#141715]">
                    Full name
                    <input
                      type="text"
                      required
                      value={recName}
                      onChange={(e) => setRecName(e.target.value)}
                      placeholder="Meera Nair"
                      className="mt-1 block h-10 w-full px-3 text-sm"
                    />
                  </label>
                  <label className="block text-xs font-medium text-[#141715]">
                    {receiverSubtype === "individual_buyer" ? "ID / Phone ref" : "Trust / NGO ID"}
                    <input
                      type="text"
                      required
                      value={recRef}
                      onChange={(e) => setRecRef(e.target.value)}
                      className="mt-1 block h-10 w-full px-3 text-sm"
                    />
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block text-xs font-medium text-[#141715]">
                    Locality / area
                    <input
                      type="text"
                      required
                      value={recArea}
                      onChange={(e) => setRecArea(e.target.value)}
                      placeholder="Ulsoor"
                      className="mt-1 block h-10 w-full px-3 text-sm"
                    />
                  </label>
                  {receiverSubtype !== "individual_buyer" && (
                    <label className="block text-xs font-medium text-[#141715]">
                      Daily capacity (kg)
                      <input
                        type="number"
                        min={1}
                        max={5000}
                        required
                        value={recCapacity}
                        onChange={(e) => setRecCapacity(e.target.value)}
                        className="mt-1 block h-10 w-full px-3 text-sm"
                      />
                    </label>
                  )}
                </div>
                <label className="block text-xs font-medium text-[#141715]">
                  Street address / hub
                  <input
                    type="text"
                    required
                    value={recAddress}
                    onChange={(e) => setRecAddress(e.target.value)}
                    placeholder="14 Cambridge Road, Bengaluru"
                    className="mt-1 block h-10 w-full px-3 text-sm"
                  />
                </label>
                <label className="block text-xs font-medium text-[#141715]">
                  Email address
                  <input
                    type="email"
                    required
                    value={recEmail}
                    onChange={(e) => setRecEmail(e.target.value)}
                    placeholder="coord@seva.local"
                    className="mt-1 block h-10 w-full px-3 text-sm"
                  />
                </label>
                <div className="grid grid-cols-3 items-end gap-2">
                  <label className="block text-xs font-medium text-[#141715]">
                    Latitude
                    <input
                      type="number"
                      step="any"
                      value={recLat}
                      onChange={(e) => setRecLat(e.target.value)}
                      className="mt-1 block h-10 w-full px-2.5 text-xs tabular-nums"
                    />
                  </label>
                  <label className="block text-xs font-medium text-[#141715]">
                    Longitude
                    <input
                      type="number"
                      step="any"
                      value={recLng}
                      onChange={(e) => setRecLng(e.target.value)}
                      className="mt-1 block h-10 w-full px-2.5 text-xs tabular-nums"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => captureGps("receiver")}
                    className="inline-flex h-10 items-center justify-center gap-1 rounded-lg border border-[#C4C9C5] bg-[#F4F5F4] px-2.5 text-xs font-medium text-[#141715] hover:border-[#134E32]"
                  >
                    <MapPin className="h-3.5 w-3.5 text-[#134E32]" strokeWidth={1.75} />
                    Use GPS
                  </button>
                </div>
                <label className="block text-xs font-medium text-[#141715]">
                  Password (8+ chars)
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={recPassword}
                    onChange={(e) => setRecPassword(e.target.value)}
                    className="mt-1 block h-10 w-full px-3 text-sm"
                  />
                </label>
                <label className="flex items-start gap-2 text-xs text-[#48504B]">
                  <input
                    type="checkbox"
                    checked={acceptedReceiverTerms}
                    onChange={(e) => setAcceptedReceiverTerms(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>
                    I agree to the{" "}
                    <Link href="/terms" className="font-medium text-[#134E32] underline">
                      Terms
                    </Link>{" "}
                    &amp;{" "}
                    <Link href="/privacy" className="font-medium text-[#134E32] underline">
                      Privacy Policy
                    </Link>{" "}
                    and 5/5 on-site inspection rules.
                  </span>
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
                  {busy ? "Registering..." : "Create Receiver account"}
                </button>
              </form>
            </>
          )}
        </section>

        <PublicInquiryPanel demoMode={demoMode} busy={busy} onDemoSwitch={onDemoSwitch} />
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
