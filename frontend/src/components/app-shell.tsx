"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, Bell, ChevronDown, LogOut, Menu, X } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { AuthMeDto, useAuth } from "@/lib/auth-context";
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

const DESKTOP_NAV = [
  { href: "/", label: "Home" },
  { href: "/donate", label: "Donate Food" },
  { href: "/dispatch", label: "Live Dispatch" },
  { href: "/volunteer", label: "Volunteer" },
  { href: "/reports", label: "Reports" },
];

const QUICK_ROLES = [
  { email: "donor@saffron.local", role: "Donor", org: "Saffron Hearth Bakery" },
  { email: "ngo@asha.local", role: "NGO Coordinator", org: "Asha Community Kitchen" },
  { email: "volunteer@asha.local", role: "Volunteer", org: "Vikram Singh" },
  { email: "admin@rescuebyte.local", role: "Admin", org: "Ananya Iyer" },
];

const LOCAL_ACCESS_CODE = "RescueByteDemo!2026";

export function AppShell({
  children,
  onLiveRefresh,
  allowPublic = true,
  fullBleed = false,
}: {
  children: React.ReactNode;
  onLiveRefresh?: () => void;
  allowPublic?: boolean;
  fullBleed?: boolean;
}) {
  const { session, demoMode, loading, logout, applySession } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [notifOpen, setNotifOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [switchingRole, setSwitchingRole] = useState(false);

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
        setAccountOpen(false);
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

  const quickEnterRole = async (email: string) => {
    setSwitchingRole(true);
    try {
      const endpoint = session?.demo_mode ? "/api/v1/auth/demo-switch" : "/api/v1/auth/login";
      const payload = session?.demo_mode
        ? { email }
        : { email, password: LOCAL_ACCESS_CODE };
      const updated = await apiFetch<AuthMeDto>(endpoint, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      applySession(updated);
      setAccountOpen(false);
      router.refresh();
    } catch {
      router.push(`/login?next=${encodeURIComponent(pathname)}`);
    } finally {
      setSwitchingRole(false);
    }
  };

  if (pathname === "/login") {
    return (
      <div className="relative min-h-screen flex flex-col bg-[#F4F5F4] text-[#141917]">
        <DarkroomBackdrop />
        <header className="sticky top-0 z-30 h-16 border-b border-[#DCE0DD] bg-[#FFFFFF]/95 backdrop-blur-md">
          <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-4 px-6 lg:px-8">
            <BrandLogo />
            <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-6">
              {DESKTOP_NAV.slice(0, 3).map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="text-sm font-medium text-[#48504B] hover:text-[#141917]"
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          </div>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 px-6 py-10 lg:px-8">{children}</main>
        <footer className="border-t border-[#262C28] bg-[#121714] text-[#FFFFFF]">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-6 text-xs text-[#C2D1C8] lg:px-8">
            <BrandLogo size="sm" tone="light" />
            <span>Advisory visual screening only; mandatory physical inspection precedes pickup handover.</span>
          </div>
        </footer>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen flex flex-col bg-[#F4F5F4] text-[#141917]">
      <DarkroomBackdrop />

      {session?.demo_mode && (
        <div role="status" className="no-print h-8 bg-[#121714] text-xs text-[#D8E2DC]">
          <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-4 px-6 lg:px-8">
            <span className="truncate font-medium">DEMO ENVIRONMENT — Seeded test records</span>
            <span className="hidden sm:inline font-num text-xs text-[#B8C7BE] tabular-nums">
              Offset {session.clock_offset_minutes}m
            </span>
          </div>
        </div>
      )}

      <header className="no-print sticky top-0 z-30 h-[72px] border-b border-[#DCE0DD] bg-[#FFFFFF]/95 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-4 px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-5 xl:gap-7">
            <BrandLogo />
            <nav aria-label="Primary navigation" className="hidden lg:flex h-[72px] items-stretch gap-1 xl:gap-2">
              {DESKTOP_NAV.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`inline-flex items-center whitespace-nowrap border-b-2 px-2.5 text-[13px] font-medium transition-colors lg:px-3 lg:text-sm ${
                      active
                        ? "border-[#134E32] text-[#141917]"
                        : "border-transparent text-[#4A554E] hover:text-[#141917]"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-2.5 sm:gap-3">
            {session ? (
              <>
                <Link
                  href="/donate"
                  className="inline-flex h-9 items-center rounded-lg bg-[#134E32] px-3 text-xs font-semibold text-white hover:bg-[#0D3824] lg:hidden"
                >
                  Donate Food
                </Link>
                <span
                  className={`hidden xl:inline-flex items-center rounded-md border px-2 py-0.5 font-num text-xs font-medium ${
                    sseState === "connected"
                      ? "border-[#BBF7D0] bg-[#ECFDF3] text-[#14532D]"
                      : "border-[#DCE0DD] bg-[#F4F5F4] text-[#4A554E]"
                  }`}
                  title="Event stream status"
                >
                  {sseState === "connected" ? "Live stream" : "Syncing"}
                </span>

                <div className="relative">
                  <button
                    type="button"
                    aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : "Notifications"}
                    aria-expanded={notifOpen}
                    onClick={() => {
                      setNotifOpen((v) => !v);
                      setAccountOpen(false);
                    }}
                    className="relative inline-flex h-9 items-center gap-1 rounded-lg px-2 text-[#4A554E] hover:bg-[#EFF1EF] hover:text-[#141917]"
                  >
                    <Bell className="h-[17px] w-[17px]" strokeWidth={1.75} />
                    {unreadCount > 0 && (
                      <span className="font-num text-xs font-semibold text-[#134E32] tabular-nums">
                        {unreadCount}
                      </span>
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
                        className="overscroll-contain absolute right-0 mt-2 w-80 max-w-[90vw] origin-top-right rounded-xl border border-[#DCE0DD] bg-[#FFFFFF] p-4 shadow-xl"
                      >
                        <div className="flex items-center justify-between border-b border-[#DCE0DD] pb-2.5">
                          <span className="text-sm font-semibold text-[#141917]">
                            Notifications{unreadCount > 0 ? ` (${unreadCount})` : ""}
                          </span>
                          <div className="flex items-center gap-3">
                            {unreadCount > 0 && (
                              <button
                                type="button"
                                onClick={markAllRead}
                                className="text-xs font-medium text-[#134E32] hover:underline"
                              >
                                Mark all read
                              </button>
                            )}
                            <button
                              type="button"
                              aria-label="Close notifications"
                              onClick={() => setNotifOpen(false)}
                              className="rounded-md p-1 text-[#48504B] hover:bg-[#EAECEB] hover:text-[#141917]"
                            >
                              <X className="h-4 w-4" strokeWidth={1.75} />
                            </button>
                          </div>
                        </div>
                        <div className="overscroll-contain mt-2.5 max-h-80 space-y-2 overflow-y-auto">
                          {notifications.length === 0 ? (
                            <p className="py-5 text-center text-sm text-[#48504B]">No notifications yet</p>
                          ) : (
                            notifications.map((n) => (
                              <div
                                key={n.id}
                                className={`rounded-lg border p-3 text-xs ${
                                  n.read_at
                                    ? "border-[#DCE0DD] bg-[#F4F5F4] text-[#48504B]"
                                    : "border-[#A7F3D0] bg-[#ECFDF3] text-[#141917]"
                                }`}
                              >
                                <div className="font-semibold text-[#141917]">{n.title}</div>
                                <div className="mt-1 text-[#4A554E]">{n.body}</div>
                                <div className="mt-2 flex items-center justify-between text-xs text-[#6E7872] font-num tabular-nums">
                                  <span>{formatIST(n.created_at)}</span>
                                  {n.donation_id && (
                                    <Link
                                      href={`/donations/${n.donation_id}`}
                                      onClick={() => setNotifOpen(false)}
                                      className="font-semibold text-[#134E32] hover:underline"
                                    >
                                      Inspect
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

                <div className="relative hidden sm:block">
                  <button
                    type="button"
                    aria-expanded={accountOpen}
                    onClick={() => {
                      setAccountOpen((v) => !v);
                      setNotifOpen(false);
                    }}
                    className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-sm font-medium text-[#141917] hover:bg-[#EFF1EF]"
                  >
                    <span>{session.user.full_name}</span>
                    <ChevronDown className="h-3.5 w-3.5 text-[#4A554E]" strokeWidth={1.75} />
                  </button>

                  {accountOpen && (
                    <div className="absolute right-0 mt-2 w-64 rounded-xl border border-[#DCE0DD] bg-[#FFFFFF] p-2 shadow-xl">
                      <div className="border-b border-[#DCE0DD] px-3 py-2 text-xs">
                        <div className="font-semibold text-[#141917]">{session.user.full_name}</div>
                        <div className="text-[#48504B]">{session.organization.name}</div>
                        <div className="mt-0.5 font-num text-xs text-[#6A726D]">{session.user.email}</div>
                      </div>

                      {demoMode && (
                        <div className="border-b border-[#DCE0DD] py-1">
                          {QUICK_ROLES.map((item) => (
                            <button
                              key={item.email}
                              type="button"
                              disabled={switchingRole}
                              onClick={() => void quickEnterRole(item.email)}
                              className="flex w-full items-center justify-between rounded-md px-3 py-1.5 text-left text-xs text-[#48504B] hover:bg-[#EAECEB] hover:text-[#141917]"
                            >
                              <span>Switch to {item.role}</span>
                            </button>
                          ))}
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={async () => {
                          setAccountOpen(false);
                          await logout();
                          router.push("/login");
                        }}
                        className="mt-1 flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-xs font-medium text-[#991B1B] hover:bg-[#FEF2F2]"
                      >
                        <LogOut className="h-3.5 w-3.5" strokeWidth={1.75} />
                        Sign out
                      </button>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  aria-label="Toggle navigation menu"
                  aria-expanded={mobileNavOpen}
                  onClick={() => setMobileNavOpen((v) => !v)}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-[#141917] hover:bg-[#EFF1EF] lg:hidden"
                >
                  {mobileNavOpen ? <X className="h-5 w-5" strokeWidth={1.75} /> : <Menu className="h-5 w-5" strokeWidth={1.75} />}
                </button>
              </>
            ) : (
              !loading && (
                <div className="flex items-center gap-2">
                  <Link
                    href="/donate"
                    className="hidden sm:inline-flex h-9 items-center rounded-lg bg-[#134E32] px-3.5 text-xs font-semibold text-white hover:bg-[#0D3824] sm:text-sm"
                  >
                    Donate Food
                  </Link>
                  <Link
                    href="/login"
                    className="inline-flex h-9 items-center rounded-lg border border-[#C4C9C5] bg-[#FFFFFF] px-3.5 text-xs font-medium text-[#141917] hover:border-[#134E32] hover:text-[#134E32] sm:text-sm"
                  >
                    Sign in
                  </Link>
                  <button
                    type="button"
                    aria-label="Toggle navigation menu"
                    aria-expanded={mobileNavOpen}
                    onClick={() => setMobileNavOpen((v) => !v)}
                    className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-[#141917] hover:bg-[#EAECEB] lg:hidden"
                  >
                    {mobileNavOpen ? <X className="h-5 w-5" strokeWidth={1.75} /> : <Menu className="h-5 w-5" strokeWidth={1.75} />}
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
              className="overscroll-contain border-b border-[#DCE0DD] bg-[#FFFFFF] px-6 py-4 shadow-xl lg:hidden"
            >
              {session && (
                <div className="mb-3 border-b border-[#DCE0DD] pb-3 text-sm">
                  <div className="font-semibold text-[#141917]">{session.user.full_name}</div>
                  <div className="text-xs text-[#48504B]">{session.organization.name}</div>
                </div>
              )}
              <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
                {DESKTOP_NAV.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileNavOpen(false)}
                    className={`flex min-h-11 items-center rounded-lg px-3 text-sm font-medium ${
                      pathname === item.href
                        ? "bg-[#ECFDF3] text-[#134E32]"
                        : "text-[#48504B] hover:bg-[#EAECEB] hover:text-[#141917]"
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
                    className="flex min-h-11 items-center rounded-lg px-3 text-left text-sm font-medium text-[#991B1B] hover:bg-[#FEF2F2]"
                  >
                    Sign out
                  </button>
                )}
              </nav>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      <main
        className={
          fullBleed
            ? "w-full min-w-0 flex-1"
            : "mx-auto w-full min-w-0 max-w-7xl flex-1 px-6 py-8 lg:px-8"
        }
      >
        {loading && !allowPublic ? (
          <div className="mx-auto max-w-7xl px-6 py-8 lg:px-8">
            <div className="rounded-xl border border-[#DCE0DD] bg-white p-8 text-sm text-[#48504B]">
              Loading workspace...
            </div>
          </div>
        ) : !session && !allowPublic ? (
          <div className="mx-auto max-w-2xl space-y-6 rounded-2xl border border-[#DCE0DD] bg-white p-8 shadow-sm">
            {demoMode ? (
              <>
                <div className="space-y-2">
                  <h1 className="font-display text-2xl font-medium text-[#141715]">Choose an operator workspace</h1>
                  <p className="text-sm text-[#48504B]">
                    Demo mode active—pick a profile below or sign in with your own credentials.
                  </p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {QUICK_ROLES.map((item) => (
                    <button
                      key={item.email}
                      type="button"
                      disabled={switchingRole}
                      onClick={() => void quickEnterRole(item.email)}
                      className="flex items-center justify-between rounded-lg border border-[#DCE0DD] bg-[#F4F5F4] px-4 py-3 text-left hover:border-[#134E32] hover:bg-white"
                    >
                      <div>
                        <div className="text-sm font-medium text-[#141715]">{item.role}</div>
                        <div className="text-xs text-[#48504B]">{item.org}</div>
                      </div>
                      <ArrowRight className="h-4 w-4 text-[#134E32]" strokeWidth={1.75} />
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <>
                <div className="space-y-2">
                  <p className="font-num text-xs font-medium text-[#9A4316]">Verified access required</p>
                  <h1 className="font-display text-2xl font-medium text-[#141715]">
                    Sign in or register to open this workspace
                  </h1>
                  <p className="text-sm text-[#48504B]">
                    Public AI photo scans work openly on the home page. Submitting surplus batches, claiming 5 km pickups, or exporting reports requires an active verified account.
                  </p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Link
                    href={`/login?next=${encodeURIComponent(pathname)}`}
                    className="flex items-center justify-between rounded-xl bg-[#134E32] px-4 py-3.5 text-white hover:bg-[#0D3824]"
                  >
                    <div>
                      <div className="text-sm font-medium">Sign in</div>
                      <div className="text-xs text-[#BCE0CA]">Existing donor, NGO, or volunteer</div>
                    </div>
                    <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
                  </Link>
                  <Link
                    href="/login?tab=donor"
                    className="flex items-center justify-between rounded-xl border border-[#DCE0DD] bg-[#F4F5F4] px-4 py-3.5 text-[#141715] hover:border-[#134E32] hover:bg-white"
                  >
                    <div>
                      <div className="text-sm font-medium">Verify shop / kitchen</div>
                      <div className="text-xs text-[#48504B]">List real surplus food batches</div>
                    </div>
                    <ArrowRight className="h-4 w-4 text-[#134E32]" strokeWidth={1.75} />
                  </Link>
                  <Link
                    href="/login?tab=volunteer"
                    className="flex items-center justify-between rounded-xl border border-[#DCE0DD] bg-[#F4F5F4] px-4 py-3.5 text-[#141715] hover:border-[#134E32] hover:bg-white"
                  >
                    <div>
                      <div className="text-sm font-medium">Register as volunteer</div>
                      <div className="text-xs text-[#48504B]">Join 5 km pickup & inspection desk</div>
                    </div>
                    <ArrowRight className="h-4 w-4 text-[#134E32]" strokeWidth={1.75} />
                  </Link>
                  <Link
                    href="/login?tab=ngo"
                    className="flex items-center justify-between rounded-xl border border-[#DCE0DD] bg-[#F4F5F4] px-4 py-3.5 text-[#141715] hover:border-[#134E32] hover:bg-white"
                  >
                    <div>
                      <div className="text-sm font-medium">Partner NGO onboarding</div>
                      <div className="text-xs text-[#48504B]">Claim nearby verified trays</div>
                    </div>
                    <ArrowRight className="h-4 w-4 text-[#134E32]" strokeWidth={1.75} />
                  </Link>
                </div>
              </>
            )}
            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#DCE0DD] pt-4 text-xs">
              <div className="flex items-center gap-4">
                <Link
                  href={`/login?next=${encodeURIComponent(pathname)}`}
                  className="font-medium text-[#134E32] hover:underline"
                >
                  Open full access page
                </Link>
                <Link href="/" className="text-[#48504B] hover:text-[#141715]">
                  Return Home
                </Link>
              </div>
              <a href="mailto:ks19782008@gmail.com" className="font-medium text-[#16462F] hover:underline">
                Owner support: ks19782008@gmail.com
              </a>
            </div>
          </div>
        ) : (
          children
        )}
      </main>

      <footer className="no-print border-t border-white/10 bg-[#121714] text-[#F4F5F4]">
        <div className="mx-auto flex max-w-7xl flex-col gap-6 px-6 py-8 lg:flex-row lg:items-center lg:justify-between lg:px-8">
          <div className="space-y-2">
            <BrandLogo size="sm" tone="light" />
            <p className="max-w-md text-xs text-[#B8C7BE]">
              Surplus food dispatch connecting verified kitchens, NGOs, and volunteers within 5 km.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-xs text-[#D8E2DC]">
            <Link href="/" className="hover:text-white">Home</Link>
            <Link href="/donate" className="hover:text-white">Donate Food</Link>
            <Link href="/dispatch" className="hover:text-white">Live Dispatch</Link>
            <Link href="/volunteer" className="hover:text-white">Volunteer</Link>
            <Link href="/reports" className="hover:text-white">Reports</Link>
            <a href="mailto:ks19782008@gmail.com" className="text-[#86EFAC] hover:text-white">
              ks19782008@gmail.com
            </a>
          </div>
          <p className="text-xs text-[#B8C7BE]">
            Visual screening is advisory only; mandatory 5-check physical inspection precedes handover.
          </p>
        </div>
      </footer>
    </div>
  );
}
