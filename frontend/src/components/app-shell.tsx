"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { Bell, Menu, X } from "lucide-react";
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
    { href: "/dispatch", label: "Dispatch", roles: ["NGO_COORDINATOR", "ADMIN"] },
    { href: "/volunteer", label: "Pickup tasks", roles: ["VOLUNTEER", "ADMIN"] },
    { href: "/review", label: "Review queue", roles: ["ADMIN"] },
    { href: "/reports", label: "Reports", roles: ["NGO_COORDINATOR", "ADMIN", "DEMO_OPERATOR"] },
    { href: "/admin", label: "Admin", roles: ["ADMIN", "DEMO_OPERATOR"] },
  ].filter((item) => !role || item.roles.includes(role));

  if (pathname === "/login") {
    return (
      <div className="relative min-h-screen flex flex-col bg-[#0D0C0A] text-[#F3EFE6]">
        <DarkroomBackdrop />
        <header className="border-b border-[rgba(243,239,230,0.09)] bg-[#0D0C0A]/90 px-4 py-4 backdrop-blur-md sm:px-6">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
            <BrandLogo />
            <Link
              href="/"
              className="text-sm text-[#A8A095] hover:text-[#F3EFE6]"
            >
              Back to overview
            </Link>
          </div>
        </header>
        <main className="flex-1">{children}</main>
        <footer className="border-t border-[rgba(243,239,230,0.09)] bg-[#0D0C0A] px-6 py-5 text-xs text-[#A8A095]">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
            <BrandLogo size="sm" />
            <span>Physical inspection is mandatory before every pickup handover.</span>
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
          className="no-print border-b border-[rgba(245,158,11,0.28)] bg-[#151310] px-4 py-2 text-center text-xs text-[#F59E0B] tabular-nums"
        >
          Demo mode active (simulated clock offset: {session.clock_offset_minutes} min)
        </div>
      )}

      <header className="no-print sticky top-0 z-30 h-16 border-b border-[rgba(243,239,230,0.09)] bg-[#0D0C0A]/92 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-6">
            <BrandLogo />
            {session && (
              <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-1.5">
                {navLinks.map((item) => {
                  const active = pathname === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                        active
                          ? "border border-[rgba(243,239,230,0.11)] bg-[#1A1713] text-[#F3EFE6]"
                          : "border border-transparent text-[#A8A095] hover:text-[#F3EFE6]"
                      }`}
                    >
                      {item.label}
                    </Link>
                  );
                })}
              </nav>
            )}
          </div>

          <div className="flex items-center gap-3 sm:gap-4">
            {session ? (
              <>
                <div className="relative">
                  <button
                    type="button"
                    aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : "Notifications"}
                    aria-expanded={notifOpen}
                    onClick={() => setNotifOpen((v) => !v)}
                    className="relative inline-flex h-9 w-9 items-center justify-center rounded-md text-[#A8A095] transition-colors hover:bg-[#1A1713] hover:text-[#F3EFE6]"
                  >
                    <Bell className="h-[17px] w-[17px]" strokeWidth={1.5} />
                    {unreadCount > 0 && (
                      <span
                        aria-hidden="true"
                        className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-[#C9A461]"
                      />
                    )}
                  </button>

                  <AnimatePresence initial={false}>
                    {notifOpen && (
                      <motion.div
                        role="dialog"
                        aria-label="Notifications"
                        initial={{ opacity: 0, y: -6, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -4, scale: 0.98 }}
                        transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
                        className="surface-panel overscroll-contain absolute right-0 mt-2 w-80 max-w-[90vw] origin-top-right rounded-xl p-4"
                      >
                      <div className="flex items-center justify-between border-b border-[rgba(243,239,230,0.10)] pb-2.5">
                        <span className="text-sm font-medium text-[#F3EFE6]">
                          Notifications{unreadCount > 0 ? ` (${unreadCount})` : ""}
                        </span>
                        <div className="flex items-center gap-3">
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
                            className="rounded-md p-1 text-[#A8A095] hover:bg-[#1D1A16] hover:text-[#F3EFE6]"
                          >
                            <X className="h-4 w-4" strokeWidth={1.5} />
                          </button>
                        </div>
                      </div>
                      <div className="overscroll-contain mt-2.5 max-h-80 space-y-2 overflow-y-auto">
                        {notifications.length === 0 ? (
                          <p className="py-5 text-center text-sm text-[#A8A095]">No notifications yet</p>
                        ) : (
                          notifications.map((n) => (
                            <div
                              key={n.id}
                              className={`rounded-lg p-3 text-xs ${
                                n.read_at
                                  ? "bg-[#0D0C0A]/70 text-[#A8A095]"
                                  : "bg-[#1D1A16] text-[#F3EFE6]"
                              }`}
                            >
                              <div className="font-medium text-[#F3EFE6]">{n.title}</div>
                              <div className="mt-1 text-[#A8A095]">{n.body}</div>
                              <div className="mt-2 flex items-center justify-between text-xs text-[#A8A095] tabular-nums">
                                <span>{formatIST(n.created_at)}</span>
                                {n.donation_id && (
                                  <Link
                                    href={`/donations/${n.donation_id}`}
                                    onClick={() => setNotifOpen(false)}
                                    className="font-medium text-[#C9A461] hover:underline"
                                  >
                                    View batch
                                  </Link>
                                )}
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                <div className="hidden sm:flex flex-col items-end border-l border-[rgba(243,239,230,0.10)] pl-4 text-right leading-tight">
                  <span className="text-xs font-medium text-[#F3EFE6]">{session.user.full_name}</span>
                  <span className="text-xs text-[#A8A095]">{session.organization.name}</span>
                </div>

                <button
                  type="button"
                  onClick={async () => {
                    await logout();
                    router.push("/login");
                  }}
                  className="hidden sm:inline-flex h-8 items-center rounded-md border border-[rgba(243,239,230,0.12)] px-3 text-xs font-medium text-[#C8C0B4] transition-colors hover:border-[rgba(243,239,230,0.24)] hover:text-[#F3EFE6]"
                >
                  Sign out
                </button>

                <button
                  type="button"
                  aria-label="Toggle navigation menu"
                  aria-expanded={mobileNavOpen}
                  onClick={() => setMobileNavOpen((v) => !v)}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-[#F3EFE6] hover:bg-[#1D1A16] md:hidden"
                >
                  {mobileNavOpen ? <X className="h-5 w-5" strokeWidth={1.5} /> : <Menu className="h-5 w-5" strokeWidth={1.5} />}
                </button>
              </>
            ) : (
              !loading && (
                <div className="flex items-center gap-5">
                  <Link
                    href="/donate"
                    className="hidden sm:inline-flex text-sm font-medium text-[#A8A095] hover:text-[#F3EFE6]"
                  >
                    Donate food
                  </Link>
                  <Link
                    href="/login"
                    className="inline-flex h-10 items-center rounded-lg bg-[#F3EFE6] px-4 text-sm font-semibold text-[#0D0C0A] hover:bg-[#E5DED2]"
                  >
                    Sign in
                  </Link>
                </div>
              )
            )}
          </div>
        </div>

        <AnimatePresence>
          {mobileNavOpen && session && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
              className="border-b border-[rgba(243,239,230,0.12)] bg-[#151310] px-4 py-4 shadow-2xl md:hidden"
            >
            <div className="mb-3 border-b border-[rgba(243,239,230,0.10)] pb-3 text-sm">
              <div className="font-medium text-[#F3EFE6]">{session.user.full_name}</div>
              <div className="text-xs text-[#A8A095]">{session.organization.name}</div>
            </div>
            <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
              {navLinks.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileNavOpen(false)}
                  className={`flex min-h-11 items-center rounded-lg px-3 text-sm font-medium ${
                    pathname === item.href
                      ? "bg-[#1D1A16] text-[#F3EFE6]"
                      : "text-[#A8A095] hover:bg-[#1D1A16] hover:text-[#F3EFE6]"
                  }`}
                >
                  {item.label}
                </Link>
              ))}
              <button
                type="button"
                onClick={async () => {
                  setMobileNavOpen(false);
                  await logout();
                  router.push("/login");
                }}
                className="flex min-h-11 items-center rounded-lg px-3 text-left text-sm font-medium text-[#FCA5A5] hover:bg-[#1D1A16]"
              >
                Sign out
              </button>
            </nav>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      <main className="mx-auto w-full min-w-0 max-w-6xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
        {session && sseState === "offline" && (
          <div
            role="status"
            className="no-print mb-6 rounded-lg border border-[rgba(243,239,230,0.12)] bg-[#151310] px-4 py-2 text-xs text-[#A8A095]"
          >
            Live stream paused — syncing automatically every 15 seconds.
          </div>
        )}
        {loading && !allowPublic ? (
          <div className="rounded-xl bg-[#151310] p-8 text-sm text-[#A8A095]">
            Loading workspace...
          </div>
        ) : !session && !allowPublic ? (
          <div className="mx-auto max-w-md rounded-xl border border-[rgba(243,239,230,0.10)] bg-[#151310] p-7">
            <h1 className="font-display text-2xl text-[#F3EFE6]">Sign in required</h1>
            <p className="mt-2 text-sm leading-relaxed text-[#A8A095]">
              Sign in with your organization account to create batches, run inspections, and verify handovers.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-4">
              <Link
                href={`/login?next=${encodeURIComponent(pathname)}`}
                className="inline-flex h-11 items-center rounded-lg bg-[#C9A461] px-5 text-sm font-semibold text-[#0D0C0A] hover:bg-[#D6B472]"
              >
                Sign in
              </Link>
              <Link
                href="/"
                className="text-sm text-[#A8A095] hover:text-[#F3EFE6]"
              >
                Return to overview
              </Link>
            </div>
          </div>
        ) : (
          children
        )}
      </main>

      <footer className="no-print border-t border-[rgba(243,239,230,0.09)] bg-[#0D0C0A] px-4 py-6 text-xs text-[#A8A095] sm:px-6">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <BrandLogo size="sm" />
          <span>Visual analysis is advisory only; physical inspection is mandatory before pickup handover.</span>
        </div>
      </footer>
    </div>
  );
}
