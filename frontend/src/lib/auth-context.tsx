"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { MotionConfig } from "motion/react";
import { apiFetch, getCsrfToken, setCsrfToken } from "./api-client";

export interface UserDto {
  id: number;
  organization_id: number;
  email: string;
  full_name: string;
  role: "DONOR" | "NGO_COORDINATOR" | "RECEIVER" | "ADMIN" | "DEMO_OPERATOR";
  login_role: "donor" | "receiver" | "admin";
  account_subtype: "shop_hotel" | "home_donor" | "verified_ngo" | "buy_and_donate" | "individual_buyer" | "admin";
  is_verified: boolean;
  is_active: boolean;
}

export interface OrganizationDto {
  id: number;
  name: string;
  org_type: "DONOR" | "NGO" | "RECEIVER" | "PLATFORM";
  account_subtype: string;
  verified_status: "PENDING" | "VERIFIED" | "SUSPENDED";
  is_verified: boolean;
  fssai_verified: boolean;
  fssai_number: string | null;
  accepted_diet_types: string[];
  wishlist_categories?: string[];
  capacity_kg: number;
  operating_hours_json: Record<string, string>;
  address?: string | null;
  area_hint: string;
  latitude: number;
  longitude: number;
  payouts_paused?: boolean;
  cooldown_until: string | null;
  is_demo: boolean;
}

export interface AuthMeDto {
  user: UserDto;
  organization: OrganizationDto;
  csrf_token: string;
  demo_mode: boolean;
  payment_mode: string;
  server_time_utc: string;
  clock_offset_minutes: number;
  display_timezone: string;
}

interface AuthContextValue {
  session: AuthMeDto | null;
  demoMode: boolean;
  loading: boolean;
  serverOffsetMs: number;
  refreshSession: () => Promise<void>;
  applySession: (data: AuthMeDto) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  session: null,
  demoMode: false,
  loading: true,
  serverOffsetMs: 0,
  refreshSession: async () => {},
  applySession: () => {},
  logout: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<AuthMeDto | null>(null);
  const [demoMode, setDemoMode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);

  const applySession = useCallback((data: AuthMeDto) => {
    setCsrfToken(data.csrf_token);
    setSession(data);
    setDemoMode(data.demo_mode);
    const serverMs = new Date(data.server_time_utc).getTime();
    if (!Number.isNaN(serverMs)) {
      setServerOffsetMs(serverMs - Date.now());
    }
    setLoading(false);
  }, []);

  const refreshSession = useCallback(async () => {
    try {
      const probe = await apiFetch<{
        authenticated: boolean;
        demo_mode: boolean;
        session: AuthMeDto | null;
      }>("/api/v1/auth/session");
      setDemoMode(probe.demo_mode);
      if (probe.authenticated && probe.session) {
        applySession(probe.session);
      } else {
        setCsrfToken("");
        setSession(null);
        setLoading(false);
      }
    } catch {
      setCsrfToken("");
      setSession(null);
      setLoading(false);
    }
  }, [applySession]);

  const logout = useCallback(async () => {
    const token = getCsrfToken();
    setCsrfToken("");
    setSession(null);
    try {
      await apiFetch("/api/v1/auth/logout", {
        method: "POST",
        headers: token ? { "X-CSRF-Token": token } : {},
      });
    } catch {
      // ignore if already expired
    }
  }, []);

  useEffect(() => {
    refreshSession();
  }, [refreshSession]);

  return (
    <MotionConfig reducedMotion="user">
      <AuthContext.Provider value={{ session, demoMode, loading, serverOffsetMs, refreshSession, applySession, logout }}>
        {children}
      </AuthContext.Provider>
    </MotionConfig>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
