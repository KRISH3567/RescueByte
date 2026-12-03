"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Bell, LogOut, Menu, Radio, X } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { formatIST } from "@/lib/format";
import { useRescueEvents } from "@/lib/sse-client";

interface NotificationItem {
  id: number;
  kind: string;
  title: string;
  body: string;
  donation_id: number | null;
  read_at: string | null;
  created_at: string;
}

export function RescueByteLogo() {
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg
        width="28"
        height="28"
        viewBox="0 0 28 28"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <rect x="2" y="4" width="24" height="20" rx="5" fill="#14532D" />
        <path
          d="M8.5 14.5C8.5 10.9 11.4 8 15 8H19.5V12.5C19.5 16.1 16.6 19 13 19H8.5V14.5Z"
          fill="#FAF9F6"
        />
        <path
          d="M11.5 16L16.5 11"
          stroke="#166534"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </svg>
      <span className="text-[17px] font-semibold tracking-tight text-[#1C2420]">
        RescueByte
      </span>
    </span>
  );
}

export function AppShell({
  children,
  onLiveRefresh,
}: {
  children: React.ReactNode;
  onLiveRefresh?: () => void;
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
    { href: "/admin", label: "Admin & demo", roles: ["ADMIN", "DEMO_OPERATOR"] },
  ].filter((item) => !role || item.roles.includes(role));

  if (pathname === "/login") {
    return (
      <div className="min-h-screen flex flex-col bg-[#FAF9F6] text-[#1C2420]">
        <main className="flex-1">{children}</main>
        <footer className="border-t border-[#E7E5E4] bg-white py-4 px-6 text-xs text-[#5F6B63]">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
            <RescueByteLogo />
            <span>
              Advisory AI never certifies food safety. Physical inspection is required before pickup.
            </span>
          </div>
        </footer>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF9F6] text-[#1C2420]">
      {session?.demo_mode && (
        <div
          role="status"
          className="no-print border-b border-[#FDE68A] bg-[#FFFBEB] px-4 py-1.5 text-center text-xs font-medium text-[#92400E]"
        >
          DEMO DATA — Fictional local organizations and simulated clock offset ({session.clock_offset_minutes} min)
        </div>
      )}

      <header className="no-print sticky top-0 z-30 h-16 border-b border-[#E7E5E4] bg-white">
        <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-6">
            <Link href="/" className="shrink-0 focus-visible:outline-2">
              <RescueByteLogo />
            </Link>
            {session && (
              <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-1">
                {navLinks.map((item) => {
                  const active = pathname === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={`rounded-md px-3 py-1.5 text-sm font-medium ${
                        active
                          ? "bg-[#F4F2ED] text-[#14532D]"
                          : "text-[#5F6B63] hover:bg-[#F4F2ED] hover:text-[#1C2420]"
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
                  className="hidden sm:inline-flex items-center gap-1.5 rounded-md border border-[#E7E5E4] bg-[#FAF9F6] px-2.5 py-1 text-xs font-medium text-[#5F6B63]"
                >
                  <Radio
                    className={`h-3.5 w-3.5 ${
                      sseState === "connected" ? "text-[#166534]" : "text-[#D97706]"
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
                    className="relative inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#E7E5E4] bg-white text-[#1C2420] hover:bg-[#F4F2ED]"
                  >
                    <Bell className="h-4 w-4" strokeWidth={1.5} />
                    {unreadCount > 0 && (
                      <span className="absolute -right-1 -top-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#14532D] px-1 font-mono-tabular text-[10px] font-medium text-white">
                        {unreadCount}
                      </span>
                    )}
                  </button>

                  {notifOpen && (
                    <div
                      role="dialog"
                      aria-label="Notifications"
                      className="absolute right-0 mt-2 w-80 max-w-[90vw] origin-top-right rounded-xl border border-[#E7E5E4] bg-white p-3 shadow-lg"
                    >
                      <div className="flex items-center justify-between border-b border-[#E7E5E4] pb-2">
                        <span className="text-sm font-semibold text-[#1C2420]">Notifications</span>
                        <div className="flex items-center gap-2">
                          {unreadCount > 0 && (
                            <button
                              type="button"
                              onClick={markAllRead}
                              className="text-xs font-medium text-[#14532D] hover:underline"
                            >
                              Mark all read
                            </button>
                          )}
                          <button
                            type="button"
                            aria-label="Close notifications"
                            onClick={() => setNotifOpen(false)}
                            className="rounded p-1 text-[#5F6B63] hover:bg-[#F4F2ED]"
                          >
                            <X className="h-4 w-4" strokeWidth={1.5} />
                          </button>
                        </div>
                      </div>
                      <div className="mt-2 max-h-80 space-y-2 overflow-y-auto">
                        {notifications.length === 0 ? (
                          <p className="py-4 text-center text-xs text-[#5F6B63]">No notifications yet</p>
                        ) : (
                          notifications.map((n) => (
                            <div
                              key={n.id}
                              className={`rounded-lg border p-2.5 text-xs ${
                                n.read_at
                                  ? "border-[#E7E5E4] bg-[#FAF9F6]"
                                  : "border-[#BBF7D0] bg-[#ECFDF3]"
                              }`}
                            >
                              <div className="font-medium text-[#1C2420]">{n.title}</div>
                              <div className="mt-0.5 text-[#5F6B63]">{n.body}</div>
                              <div className="mt-1 flex items-center justify-between font-mono-tabular text-[11px] text-[#5F6B63]">
                                <span>{formatIST(n.created_at)}</span>
                                {n.donation_id && (
                                  <Link
                                    href={`/donations/${n.donation_id}`}
                                    onClick={() => setNotifOpen(false)}
                                    className="font-sans font-medium text-[#14532D] hover:underline"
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
                  <span className="text-xs font-medium text-[#1C2420]">{session.user.full_name}</span>
                  <span className="text-[11px] text-[#5F6B63]">{session.organization.name}</span>
                </div>

                <button
                  type="button"
                  onClick={async () => {
                    await logout();
                    router.push("/login");
                  }}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#E7E5E4] bg-white px-3 text-xs font-medium text-[#1C2420] hover:bg-[#F4F2ED]"
                >
                  <LogOut className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                  <span className="hidden sm:inline">Sign out</span>
                </button>

                <button
                  type="button"
                  aria-label="Toggle navigation menu"
                  aria-expanded={mobileNavOpen}
                  onClick={() => setMobileNavOpen((v) => !v)}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#E7E5E4] bg-white text-[#1C2420] md:hidden"
                >
                  {mobileNavOpen ? <X className="h-4 w-4" strokeWidth={1.5} /> : <Menu className="h-4 w-4" strokeWidth={1.5} />}
                </button>
              </>
            ) : (
              !loading && (
                <Link
                  href="/login"
                  className="inline-flex h-10 items-center rounded-lg bg-[#14532D] px-4 text-sm font-medium text-white hover:bg-[#166534]"
                >
                  Sign in
                </Link>
              )
            )}
          </div>
        </div>

        {mobileNavOpen && session && (
          <div className="border-b border-[#E7E5E4] bg-white px-4 py-3 shadow-md md:hidden">
            <div className="mb-2 border-b border-[#E7E5E4] pb-2 text-xs text-[#5F6B63]">
              <div className="font-medium text-[#1C2420]">{session.user.full_name}</div>
              <div>{session.organization.name}</div>
            </div>
            <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
              {navLinks.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileNavOpen(false)}
                  className={`flex min-h-11 items-center rounded-md px-3 text-sm font-medium ${
                    pathname === item.href
                      ? "bg-[#F4F2ED] text-[#14532D]"
                      : "text-[#1C2420] hover:bg-[#F4F2ED]"
                  }`}
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          </div>
        )}
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
        {loading ? (
          <div className="rounded-xl border border-[#E7E5E4] bg-white p-8 text-sm text-[#5F6B63]">
            Loading RescueByte workspace...
          </div>
        ) : !session ? (
          <div className="mx-auto max-w-md rounded-xl border border-[#E7E5E4] bg-white p-6">
            <h1 className="text-lg font-semibold text-[#1C2420]">Sign in required</h1>
            <p className="mt-2 text-sm text-[#5F6B63]">
              Sign in with your RescueByte organization account to view listings and active handovers.
            </p>
            <Link
              href="/login"
              className="mt-4 inline-flex h-11 items-center rounded-lg bg-[#14532D] px-4 text-sm font-medium text-white hover:bg-[#166534]"
            >
              Go to sign-in
            </Link>
          </div>
        ) : (
          children
        )}
      </main>

      <footer className="no-print border-t border-[#E7E5E4] bg-white px-4 py-4 text-xs text-[#5F6B63] sm:px-6">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
          <RescueByteLogo />
          <div className="flex flex-wrap items-center gap-4">
            <span>ML unavailable: rules-based mode</span>
            <span>AI output is advisory only; RescueByte does not certify regulatory compliance.</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
