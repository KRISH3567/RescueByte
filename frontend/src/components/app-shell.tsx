"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Bell, LogOut, Menu, Radio, X } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { formatIST } from "@/lib/format";
import { useRescueEvents } from "@/lib/sse-client";
import { BrandLogo } from "@/components/BrandLogo";
import { DarkroomBackdrop } from "@/components/DarkroomBackdrop";

interface NotificationItem {
  id: number;
  kind: string;
  title: string;
  body: string;
  donation_id: number | null;
  read_at: string | null;
  created_at: string;
}

export function AppShell({
  children,
  onLiveRefresh,
  allowPublic = false,
}: {
  children: React.ReactNode;
  onLiveRefresh?: () => void;
  allowPublic?: boolean;
}) {
  const { session, loading, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [notifOpen, setNotifOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  const loadNotifications = useCallback(async () => {
    if (!session) return;
    try {
      const items = await apiFetch<NotificationItem[]>("/api/v1/notifications");
      setNotifications(items);
    } catch {
      // ignore transient notification errors
    }
  }, [session]);

  const handleEvent = useCallback(() => {
    loadNotifications();
    if (onLiveRefresh) onLiveRefresh();
  }, [loadNotifications, onLiveRefresh]);

  const sseState = useRescueEvents(Boolean(session), handleEvent);

  useEffect(() => {
    if (session) {
      loadNotifications();
    }
  }, [session, loadNotifications]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setNotifOpen(false);
        setMobileNavOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const unreadCount = notifications.filter((n) => !n.read_at).length;

  const markAllRead = async () => {
    try {
      await apiFetch("/api/v1/notifications", { method: "PATCH" });
      await loadNotifications();
    } catch {
      // ignore
    }
  };

  const role = session?.user.role;
  const navLinks = [
    { href: "/", label: "Overview", roles: ["DONOR", "NGO_COORDINATOR", "VOLUNTEER", "ADMIN", "DEMO_OPERATOR"] },
    { href: "/donate", label: "Donate food", roles: ["DONOR"] },
    { href: "/dispatch", label: "NGO dispatch", roles: ["NGO_COORDINATOR", "ADMIN"] },
    { href: "/volunteer", label: "Volunteer task", roles: ["VOLUNTEER", "ADMIN"] },
    { href: "/review", label: "Review queue", roles: ["ADMIN"] },
    { href: "/reports", label: "Impact & EOD", roles: ["NGO_COORDINATOR", "ADMIN", "DEMO_OPERATOR"] },
    { href: "/admin", label: "Admin", roles: ["ADMIN", "DEMO_OPERATOR"] },
  ].filter((item) => !role || item.roles.includes(role));

  if (pathname === "/login") {
    return (
      <div className="relative min-h-screen flex flex-col bg-[#0D0C0A] text-[#F3EFE6]">
        <DarkroomBackdrop />
        <header className="border-b border-[rgba(243,239,230,0.12)] bg-[#0D0C0A]/90 px-4 py-4 backdrop-blur-md sm:px-6">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-4">
            <BrandLogo />
            <Link
              href="/"
              className="text-xs uppercase tracking-[0.18em] text-[#9E978B] hover:text-[#C9A461]"
            >
              Return to dispatch ledger
            </Link>
          </div>
        </header>
        <main className="flex-1">{children}</main>
        <footer className="border-t border-[rgba(243,239,230,0.12)] bg-[#0D0C0A] px-6 py-4 text-xs text-[#9E978B]">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
            <BrandLogo size="sm" />
            <span>
              Gemini AI output is advisory only. Mandatory physical inspection is required before pickup.
            </span>
          </div>
        </footer>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen flex flex-col bg-[#0D0C0A] text-[#F3EFE6]">
      <DarkroomBackdrop />

      {session?.demo_mode && (
        <div
          role="status"
          className="no-print border-b border-[rgba(245,158,11,0.35)] bg-[#181612] px-4 py-1.5 text-center font-mono-tabular text-xs text-[#F59E0B]"
        >
          DEMO DATA ACTIVE — Simulated clock offset ({session.clock_offset_minutes} min)
        </div>
      )}

      <header className="no-print sticky top-0 z-30 h-[72px] border-b border-[rgba(243,239,230,0.12)] bg-[#0D0C0A]/90 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-7">
            <BrandLogo />
            {session && (
              <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-1">
                {navLinks.map((item) => {
                  const active = pathname === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={`border-b-2 px-3 py-2 text-sm font-medium ${
                        active
                          ? "border-[#C9A461] text-[#F3EFE6]"
                          : "border-transparent text-[#9E978B] hover:text-[#F3EFE6]"
                      }`}
                    >
                      {item.label}
                    </Link>
                  );
                })}
              </nav>
            )}
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {session ? (
              <>
                <span
                  title="Real-time server stream status"
                  className="hidden sm:inline-flex items-center gap-1.5 border border-[rgba(243,239,230,0.16)] bg-[#11100D] px-2.5 py-1 font-mono-tabular text-xs text-[#9E978B]"
                >
                  <Radio
                    className={`h-3.5 w-3.5 ${
                      sseState === "connected" ? "text-[#6EE7B7]" : "text-[#F59E0B]"
                    }`}
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  {sseState === "connected" ? "Live" : "Reconnecting"}
                </span>

                <div className="relative">
                  <button
                    type="button"
                    aria-label="Notifications"
                    aria-expanded={notifOpen}
                    onClick={() => setNotifOpen((v) => !v)}
                    className="relative inline-flex h-10 w-10 items-center justify-center border border-[rgba(243,239,230,0.18)] bg-[#11100D] text-[#F3EFE6] hover:border-[#C9A461]"
                  >
                    <Bell className="h-4 w-4" strokeWidth={1.5} />
                    {unreadCount > 0 && (
                      <span className="absolute -right-1 -top-1 inline-flex h-4 min-w-4 items-center justify-center bg-[#C9A461] px-1 font-mono-tabular text-[10px] font-semibold text-[#0D0C0A]">
                        {unreadCount}
                      </span>
                    )}
                  </button>

                  {notifOpen && (
                    <div
                      role="dialog"
                      aria-label="Notifications"
                      className="absolute right-0 mt-2 w-80 max-w-[90vw] origin-top-right border border-[rgba(243,239,230,0.22)] bg-[#11100D] p-3.5 shadow-2xl"
                    >
                      <div className="flex items-center justify-between border-b border-[rgba(243,239,230,0.14)] pb-2">
                        <span className="font-mono-tabular text-xs uppercase tracking-[0.18em] text-[#C9A461]">
                          Notifications
                        </span>
                        <div className="flex items-center gap-2">
                          {unreadCount > 0 && (
                            <button
                              type="button"
                              onClick={markAllRead}
                              className="text-xs font-medium text-[#C9A461] hover:underline"
                            >
                              Mark all read
                            </button>
                          )}
                          <button
                            type="button"
                            aria-label="Close notifications"
                            onClick={() => setNotifOpen(false)}
                            className="p-1 text-[#9E978B] hover:text-[#F3EFE6]"
                          >
                            <X className="h-4 w-4" strokeWidth={1.5} />
                          </button>
                        </div>
                      </div>
                      <div className="mt-2 max-h-80 space-y-2 overflow-y-auto">
                        {notifications.length === 0 ? (
                          <p className="py-4 text-center text-xs text-[#9E978B]">No notifications yet</p>
                        ) : (
                          notifications.map((n) => (
                            <div
                              key={n.id}
                              className={`border p-2.5 text-xs ${
                                n.read_at
                                  ? "border-[rgba(243,239,230,0.12)] bg-[#0D0C0A]"
                                  : "border-[rgba(201,164,97,0.45)] bg-[#181612]"
                              }`}
                            >
                              <div className="font-medium text-[#F3EFE6]">{n.title}</div>
                              <div className="mt-0.5 text-[#9E978B]">{n.body}</div>
                              <div className="mt-1.5 flex items-center justify-between font-mono-tabular text-[11px] text-[#9E978B]">
                                <span>{formatIST(n.created_at)}</span>
                                {n.donation_id && (
                                  <Link
                                    href={`/donations/${n.donation_id}`}
                                    onClick={() => setNotifOpen(false)}
                                    className="font-sans font-medium text-[#C9A461] hover:underline"
                                  >
                                    Open #{n.donation_id}
                                  </Link>
                                )}
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>

                <div className="hidden sm:flex flex-col items-end text-right leading-tight">
                  <span className="text-xs font-medium text-[#F3EFE6]">{session.user.full_name}</span>
                  <span className="text-[11px] text-[#9E978B]">{session.organization.name}</span>
                </div>

                <button
                  type="button"
                  onClick={async () => {
                    await logout();
                    router.push("/login");
                  }}
                  className="inline-flex h-10 items-center gap-1.5 border border-[rgba(243,239,230,0.2)] bg-[#11100D] px-3 text-xs font-medium text-[#F3EFE6] hover:border-[#C9A461]"
                >
                  <LogOut className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                  <span className="hidden sm:inline">Sign out</span>
                </button>

                <button
                  type="button"
                  aria-label="Toggle navigation menu"
                  aria-expanded={mobileNavOpen}
                  onClick={() => setMobileNavOpen((v) => !v)}
                  className="inline-flex h-10 w-10 items-center justify-center border border-[rgba(243,239,230,0.2)] bg-[#11100D] text-[#F3EFE6] md:hidden"
                >
                  {mobileNavOpen ? <X className="h-4 w-4" strokeWidth={1.5} /> : <Menu className="h-4 w-4" strokeWidth={1.5} />}
                </button>
              </>
            ) : (
              !loading && (
                <div className="flex items-center gap-2">
                  <Link
                    href="/donate"
                    className="hidden sm:inline-flex h-10 items-center border border-[rgba(243,239,230,0.24)] px-3.5 text-xs uppercase tracking-[0.14em] text-[#F3EFE6] hover:border-[#C9A461] hover:text-[#C9A461]"
                  >
                    Donate food
                  </Link>
                  <Link
                    href="/login"
                    className="inline-flex h-10 items-center border border-[#C9A461] bg-[#C9A461] px-4 text-xs font-semibold uppercase tracking-[0.16em] text-[#0D0C0A] hover:bg-[#D6B472]"
                  >
                    Sign in
                  </Link>
                </div>
              )
            )}
          </div>
        </div>

        {mobileNavOpen && session && (
          <div className="border-b border-[rgba(243,239,230,0.16)] bg-[#11100D] px-4 py-3 shadow-2xl md:hidden">
            <div className="mb-2 border-b border-[rgba(243,239,230,0.14)] pb-2 text-xs text-[#9E978B]">
              <div className="font-medium text-[#F3EFE6]">{session.user.full_name}</div>
              <div>{session.organization.name}</div>
            </div>
            <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
              {navLinks.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileNavOpen(false)}
                  className={`flex min-h-11 items-center border-l-2 px-3 text-sm font-medium ${
                    pathname === item.href
                      ? "border-[#C9A461] bg-[#181612] text-[#F3EFE6]"
                      : "border-transparent text-[#9E978B] hover:text-[#F3EFE6]"
                  }`}
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          </div>
        )}
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        {loading && !allowPublic ? (
          <div className="border border-[rgba(243,239,230,0.14)] bg-[#11100D] p-8 text-sm text-[#9E978B]">
            Loading RescueByte workspace...
          </div>
        ) : !session && !allowPublic ? (
          <div className="mx-auto max-w-lg border border-[rgba(243,239,230,0.18)] bg-[#11100D] p-6">
            <span className="font-mono-tabular text-[11px] uppercase tracking-[0.2em] text-[#C9A461]">
              Operator Authentication
            </span>
            <h1 className="mt-2 font-display text-2xl text-[#F3EFE6]">Sign in to access this station</h1>
            <p className="mt-2 text-sm text-[#9E978B]">
              This operational workstation modifies verified chain-of-custody records and requires an authenticated organization session.
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Link
                href={`/login?next=${encodeURIComponent(pathname)}`}
                className="inline-flex h-11 items-center border border-[#C9A461] bg-[#C9A461] px-5 text-xs font-semibold uppercase tracking-[0.16em] text-[#0D0C0A] hover:bg-[#D6B472]"
              >
                Sign in to continue
              </Link>
              <Link
                href="/"
                className="inline-flex h-11 items-center border border-[rgba(243,239,230,0.24)] px-4 text-xs uppercase tracking-[0.14em] text-[#F3EFE6] hover:border-[#C9A461]"
              >
                Live overview
              </Link>
            </div>
          </div>
        ) : (
          children
        )}
      </main>

      <footer className="no-print border-t border-[rgba(243,239,230,0.12)] bg-[#0D0C0A] px-4 py-5 text-xs text-[#9E978B] sm:px-6">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
          <BrandLogo size="sm" />
          <div className="flex flex-wrap items-center gap-4">
            <span className="font-mono-tabular text-[11px]">ML unavailable: rules-based mode</span>
            <span>Gemini AI output is advisory only; RescueByte does not certify regulatory compliance.</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
