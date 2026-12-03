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

const PUBLIC_SECTIONS = [
  { href: "/", label: "Home" },
  { href: "/#testing", label: "Testing" },
  { href: "/#about", label: "About" },
];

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

  useRescueEvents(Boolean(session), handleEvent);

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
  const workspaceLinks = [
    { href: "/donate", label: "Donate food", roles: ["DONOR"] },
    { href: "/dispatch", label: "Dispatch", roles: ["NGO_COORDINATOR", "ADMIN"] },
    { href: "/volunteer", label: "Pickup tasks", roles: ["VOLUNTEER", "ADMIN"] },
    { href: "/review", label: "Review queue", roles: ["ADMIN"] },
    { href: "/reports", label: "Reports", roles: ["NGO_COORDINATOR", "ADMIN", "DEMO_OPERATOR"] },
    { href: "/admin", label: "Admin", roles: ["ADMIN", "DEMO_OPERATOR"] },
  ].filter((item) => !role || item.roles.includes(role));

  if (pathname === "/login") {
    return (
      <div className="relative min-h-screen flex flex-col bg-[#FFFFFF] text-[#0F172A]">
        <DarkroomBackdrop />
        <header className="border-b border-[#E2E8F0] bg-[#FFFFFF]/95 px-4 py-4 backdrop-blur-md sm:px-6">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
            <BrandLogo />
            <nav aria-label="Primary navigation" className="flex items-center gap-5">
              {PUBLIC_SECTIONS.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="text-sm font-medium text-[#475569] hover:text-[#14532D]"
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          </div>
        </header>
        <main className="flex-1">{children}</main>
        <footer className="border-t border-[#E2E8F0] bg-[#F8FAFC] px-6 py-5 text-xs text-[#475569]">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
            <BrandLogo size="sm" />
            <span>Physical inspection is mandatory before every pickup handover.</span>
          </div>
        </footer>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen flex flex-col bg-[#FFFFFF] text-[#0F172A]">
      <DarkroomBackdrop />

      {session?.demo_mode && (
        <div
          role="status"
          className="no-print border-b border-[#FDE68A] bg-[#FFFBEB] px-4 py-2 text-center text-xs font-medium text-[#92400E] tabular-nums"
        >
          Demo mode active (simulated clock offset: {session.clock_offset_minutes} min)
        </div>
      )}

      <header className="no-print sticky top-0 z-30 h-16 border-b border-[#E2E8F0] bg-[#FFFFFF]/95 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <BrandLogo />
            <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-0.5">
              {PUBLIC_SECTIONS.map((item) => {
                const active = item.href === "/" && pathname === "/";
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`whitespace-nowrap rounded-md px-2.5 py-1.5 text-[13px] font-medium transition-colors ${
                      active
                        ? "bg-[#ECFDF5] text-[#14532D]"
                        : "text-[#475569] hover:bg-[#F3F6F4] hover:text-[#0F172A]"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}

              {session && workspaceLinks.length > 0 && (
                <>
                  <span aria-hidden="true" className="mx-1 h-4 w-px bg-[#E2E8F0]" />
                  {workspaceLinks.map((item) => {
                    const active = pathname === item.href;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        aria-current={active ? "page" : undefined}
                        className={`whitespace-nowrap rounded-md px-2.5 py-1.5 text-[13px] font-medium transition-colors ${
                          active
                            ? "bg-[#14532D] text-[#FFFFFF]"
                            : "text-[#475569] hover:bg-[#F3F6F4] hover:text-[#0F172A]"
                        }`}
                      >
                        {item.label}
                      </Link>
                    );
                  })}
                </>
              )}
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-2.5 sm:gap-3">
            {session ? (
              <>
                <div className="relative">
                  <button
                    type="button"
                    aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : "Notifications"}
                    aria-expanded={notifOpen}
                    onClick={() => setNotifOpen((v) => !v)}
                    className="relative inline-flex h-9 w-9 items-center justify-center rounded-md text-[#475569] transition-colors hover:bg-[#F3F6F4] hover:text-[#0F172A]"
                  >
                    <Bell className="h-[17px] w-[17px]" strokeWidth={1.5} />
                    {unreadCount > 0 && (
                      <span
                        aria-hidden="true"
                        className="absolute right-2 top-2 h-2 w-2 rounded-full bg-[#EA580C]"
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
                      <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-2.5">
                        <span className="text-sm font-semibold text-[#0F172A]">
                          Notifications{unreadCount > 0 ? ` (${unreadCount})` : ""}
                        </span>
                        <div className="flex items-center gap-3">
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
                            className="rounded-md p-1 text-[#475569] hover:bg-[#F3F6F4] hover:text-[#0F172A]"
                          >
                            <X className="h-4 w-4" strokeWidth={1.5} />
                          </button>
                        </div>
                      </div>
                      <div className="overscroll-contain mt-2.5 max-h-80 space-y-2 overflow-y-auto">
                        {notifications.length === 0 ? (
                          <p className="py-5 text-center text-sm text-[#475569]">No notifications yet</p>
                        ) : (
                          notifications.map((n) => (
                            <div
                              key={n.id}
                              className={`rounded-lg border p-3 text-xs ${
                                n.read_at
                                  ? "border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]"
                                  : "border-[#BBF7D0] bg-[#ECFDF5] text-[#0F172A]"
                              }`}
                            >
                              <div className="font-semibold text-[#0F172A]">{n.title}</div>
                              <div className="mt-1 text-[#475569]">{n.body}</div>
                              <div className="mt-2 flex items-center justify-between text-xs text-[#475569] tabular-nums">
                                <span>{formatIST(n.created_at)}</span>
                                {n.donation_id && (
                                  <Link
                                    href={`/donations/${n.donation_id}`}
                                    onClick={() => setNotifOpen(false)}
                                    className="font-semibold text-[#14532D] hover:underline"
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

                <div className="hidden lg:flex flex-col items-end border-l border-[#E2E8F0] pl-3 text-right leading-tight whitespace-nowrap">
                  <span className="text-xs font-semibold text-[#0F172A]">{session.user.full_name}</span>
                  <span className="text-xs text-[#475569]">{session.organization.name}</span>
                </div>

                <button
                  type="button"
                  onClick={async () => {
                    await logout();
                    router.push("/login");
                  }}
                  className="hidden sm:inline-flex h-8 shrink-0 whitespace-nowrap items-center rounded-md border border-[#CBD5E1] bg-[#FFFFFF] px-3 text-xs font-medium text-[#334155] transition-colors hover:border-[#94A3B8] hover:bg-[#F8FAFC] hover:text-[#0F172A]"
                >
                  Sign out
                </button>

                <button
                  type="button"
                  aria-label="Toggle navigation menu"
                  aria-expanded={mobileNavOpen}
                  onClick={() => setMobileNavOpen((v) => !v)}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-[#0F172A] hover:bg-[#F3F6F4] md:hidden"
                >
                  {mobileNavOpen ? <X className="h-5 w-5" strokeWidth={1.5} /> : <Menu className="h-5 w-5" strokeWidth={1.5} />}
                </button>
              </>
            ) : (
              !loading && (
                <div className="flex items-center gap-3 sm:gap-4">
                  <Link
                    href="/donate"
                    className="hidden sm:inline-flex text-sm font-medium text-[#475569] hover:text-[#14532D]"
                  >
                    Donate food
                  </Link>
                  <Link
                    href="/login"
                    className="btn-primary inline-flex h-10 items-center rounded-lg px-4 text-sm font-semibold"
                  >
                    Sign in
                  </Link>
                  <button
                    type="button"
                    aria-label="Toggle navigation menu"
                    aria-expanded={mobileNavOpen}
                    onClick={() => setMobileNavOpen((v) => !v)}
                    className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-[#0F172A] hover:bg-[#F3F6F4] md:hidden"
                  >
                    {mobileNavOpen ? <X className="h-5 w-5" strokeWidth={1.5} /> : <Menu className="h-5 w-5" strokeWidth={1.5} />}
                  </button>
                </div>
              )
            )}
          </div>
        </div>

        <AnimatePresence initial={false}>
          {mobileNavOpen && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
              className="overscroll-contain border-b border-[#E2E8F0] bg-[#FFFFFF] px-4 py-4 shadow-xl md:hidden"
            >
            {session && (
              <div className="mb-3 border-b border-[#E2E8F0] pb-3 text-sm">
                <div className="font-semibold text-[#0F172A]">{session.user.full_name}</div>
                <div className="text-xs text-[#475569]">{session.organization.name}</div>
              </div>
            )}
            <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
              {[...PUBLIC_SECTIONS, ...(session ? workspaceLinks : [])].map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileNavOpen(false)}
                  className={`flex min-h-11 items-center rounded-lg px-3 text-sm font-medium ${
                    pathname === item.href
                      ? "bg-[#ECFDF5] text-[#14532D]"
                      : "text-[#334155] hover:bg-[#F3F6F4] hover:text-[#0F172A]"
                  }`}
                >
                  {item.label}
                </Link>
              ))}
              {session && (
                <button
                  type="button"
                  onClick={async () => {
                    setMobileNavOpen(false);
                    await logout();
                    router.push("/login");
                  }}
                  className="flex min-h-11 items-center rounded-lg px-3 text-left text-sm font-medium text-[#DC2626] hover:bg-[#FEF2F2]"
                >
                  Sign out
                </button>
              )}
            </nav>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      <main className="mx-auto w-full min-w-0 max-w-6xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
        {loading && !allowPublic ? (
          <div className="surface-panel rounded-xl p-8 text-sm text-[#475569]">
            Loading workspace...
          </div>
        ) : !session && !allowPublic ? (
          <div className="surface-panel mx-auto max-w-md rounded-xl p-7">
            <h1 className="font-display text-2xl text-[#0F172A]">Sign in required</h1>
            <p className="mt-2 text-sm leading-relaxed text-[#475569]">
              Sign in with your organization account to create batches, run inspections, and verify handovers.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-4">
              <Link
                href={`/login?next=${encodeURIComponent(pathname)}`}
                className="btn-primary inline-flex h-11 items-center rounded-lg px-5 text-sm font-semibold"
              >
                Sign in
              </Link>
              <Link
                href="/"
                className="text-sm font-medium text-[#475569] hover:text-[#14532D]"
              >
                Return to Home
              </Link>
            </div>
          </div>
        ) : (
          children
        )}
      </main>

      <footer className="no-print border-t border-[#E2E8F0] bg-[#F8FAFC] px-4 py-6 text-xs text-[#475569] sm:px-6">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <BrandLogo size="sm" />
          <span>Visual analysis is advisory only; physical inspection is mandatory before pickup handover.</span>
        </div>
      </footer>
    </div>
  );
}
