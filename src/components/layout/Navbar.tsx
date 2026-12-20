"use client";

import { formatUsdAmount, summarizeUsdBudget } from "@/lib/usd-budget";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { useAppStore } from "@/store";
import {
  LayoutDashboard, Compass, CalendarDays, Wallet,
  Sparkles, BarChart2, BookOpen, Settings,
  Menu, X, MapPin, ChevronDown, Star, Target
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ProfileModal } from "@/components/features/profile/ProfileModal";
import { Brand } from "@/components/layout/Brand";
import { DarkModeToggle } from "@/components/ui/DarkModeToggle";
import { readProfileCoordinates } from "@/lib/catalog-location";

const NAV_ITEMS = [
  { href: "/",          icon: LayoutDashboard, label: "Dashboard" },
  { href: "/discover",  icon: Compass,         label: "Discover"  },
  { href: "/saved",     icon: Star,            label: "Saved"     },
  { href: "/planner",   icon: CalendarDays,    label: "My Week"   },
  { href: "/goals",     icon: Target,          label: "Goals"     },
  { href: "/budget",    icon: Wallet,          label: "Budget"    },
  { href: "/ai",        icon: Sparkles,        label: "AI Planner"},
  { href: "/insights",  icon: BarChart2,       label: "Insights"  },
  { href: "/journal",   icon: BookOpen,        label: "Journal"   },
];

export function Navbar() {
  const pathname = usePathname();
  const { user } = useAuth();
  const { userProfile, weeklySavingsGoal, expenses, savedEventIds } = useAppStore();
  const profileCoordinates = user ? readProfileCoordinates(userProfile) : null;
  const visibleNavItems = user ? NAV_ITEMS : NAV_ITEMS.filter(item => item.href === "/discover");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const navigationToggle = useRef<HTMLButtonElement>(null);
  const mainNavigation = useRef<HTMLElement>(null);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const accountToggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (sidebarOpen && navigationToggle.current?.checkVisibility()) {
      const navigation = mainNavigation.current;
      const link = navigation?.querySelector<HTMLAnchorElement>('a[aria-current="page"]')
        ?? navigation?.querySelector<HTMLAnchorElement>("a");
      link?.focus();
    }
  }, [sidebarOpen]);

  const initials = user && userProfile?.name
    ? userProfile.name.split(" ").map(n => n[0]).join("").toUpperCase().slice(0, 2)
    : "?";

  const { totalSpent, remaining: budgetRemaining } = user
    ? summarizeUsdBudget(weeklySavingsGoal, expenses)
    : { totalSpent: 0, remaining: 0 };
  const budgetPct = user && weeklySavingsGoal > 0 ? Math.min((totalSpent / weeklySavingsGoal) * 100, 100) : 0;

  return (
    <>
      {/* ── Top Bar ─────────────────────────────────────── */}
      <header className="app-topbar">
        {/* Hamburger (mobile) */}
        <button
          className="btn-icon mr-1 lg:hidden"
          ref={navigationToggle}
          aria-label="Main navigation"
          aria-expanded={sidebarOpen}
          aria-controls="main-navigation-sidebar"
          onClick={() => setSidebarOpen(!sidebarOpen)}
        >
          {sidebarOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>

        {/* Logo */}
        <Link href="/" className="rounded-lg"><Brand /></Link>

        {/* Spacer */}
        <div className="flex-1" />

        {/* Location pill */}
        {user && profileCoordinates && userProfile?.location && (
          <div className="hidden md:flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-medium text-[var(--color-text-secondary)] mr-1">
            <MapPin className="w-4 h-4" />
            {userProfile.location}
          </div>
        )}

        <DarkModeToggle />

        {/* User avatar */}
        {user ? (
          <div className="relative">
            <button
              ref={accountToggle}
              aria-label="Account menu"
              aria-expanded={userMenuOpen}
              onClick={() => setUserMenuOpen(!userMenuOpen)}
              className="flex items-center gap-2 pl-2 pr-3 py-1.5 rounded-full hover:bg-[var(--color-bg-alt)] transition-colors"
            >
              <div className="w-8 h-8 rounded-full bg-[var(--color-primary)] flex items-center justify-center text-[var(--color-primary-button-text)] text-xs font-semibold">
                {initials}
              </div>
              <ChevronDown className="w-3.5 h-3.5 text-[var(--color-text-secondary)]" />
            </button>

            {userMenuOpen && (
              <div className="absolute right-0 top-full mt-2 w-52 bg-[var(--color-surface)] rounded-2xl shadow-[var(--shadow-lift)] border border-[var(--color-border)] z-50 overflow-hidden">
                <div className="px-4 py-3 border-b border-[var(--color-border-light)]">
                  <p className="text-sm font-semibold text-[var(--color-text-primary)]">
                    {userProfile?.name || "User"}
                  </p>
                  <p className="text-xs text-[var(--color-text-muted)] truncate">{user.email}</p>
                </div>
                <div className="py-1">
                  <button onClick={() => { setUserMenuOpen(false); setProfileOpen(true); }}
                    className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-alt)] transition-colors">
                    <Settings className="w-4 h-4" /> Settings &amp; Profile
                  </button>
                </div>
              </div>
            )}

            {/* Click-away */}
            {userMenuOpen && (
              <div className="fixed inset-0 z-30" onClick={() => setUserMenuOpen(false)} />
            )}
          </div>
        ) : (
          <Link href="/login" className="btn-primary">
            Sign in
          </Link>
        )}
      </header>

      {/* ── Sidebar ─────────────────────────────────────── */}
      <aside
        id="main-navigation-sidebar"
        className="app-sidebar"
        data-open={sidebarOpen}
        onKeyDown={event => {
          if (event.key === "Escape" && sidebarOpen && navigationToggle.current?.checkVisibility()) {
            setSidebarOpen(false);
            navigationToggle.current.focus();
          }
        }}
      >
        <nav ref={mainNavigation} aria-label="Main" className="py-2">
          {visibleNavItems.map((item) => {
            const isActive = pathname === item.href ||
              (item.href !== "/" && pathname.startsWith(item.href + "/"));
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                onClick={() => setSidebarOpen(false)}
                className={cn("nav-item", isActive && "active")}
              >
                <item.icon className="h-5 w-5 flex-shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
                {item.href === "/saved" && savedEventIds.length > 0 && (
                  <span className="ml-auto text-sm tabular-nums">{savedEventIds.length}</span>
                )}
              </Link>
            );
          })}
        </nav>

        {/* Budget widget in sidebar */}
        {user && weeklySavingsGoal > 0 && (
          <Link href="/budget" className="mt-4 block rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] p-3.5">
            <span className="block text-sm font-semibold">Weekly Budget</span>
            <span className="mt-1 block text-sm text-[var(--color-text-secondary)]">
              <strong className="font-display text-lg text-[var(--color-text-primary)]">{formatUsdAmount(budgetRemaining)}</strong> left of {formatUsdAmount(weeklySavingsGoal)}
            </span>
            <span className="meter mt-2 block">
              <span className="block" style={{
                width: `${budgetPct}%`,
                background: budgetPct > 90 ? "var(--color-error)" : budgetPct > 70 ? "var(--color-warning)" : "var(--color-primary)",
              }} />
            </span>
          </Link>
        )}
      </aside>

      {/* Mobile overlay backdrop */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 lg:hidden" onClick={() => setSidebarOpen(false)} />
      )}

      {/* Profile / Settings modal */}
      {profileOpen && <ProfileModal onClose={() => {
        setProfileOpen(false);
        accountToggle.current?.focus();
      }} />}
    </>
  );
}
