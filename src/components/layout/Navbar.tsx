"use client";

import React, { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bot,
  Store,
  Package,
  Users,
  Brain,
  User,
  Sun,
  Moon,
  LogOut,
  Menu,
  X,
  RefreshCw,
} from "lucide-react";
import { useTheme } from "@/components/layout/ThemeProvider";
import { useAppState } from "@/components/layout/AppStateProvider";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils/cn";
import { dietLabel } from "@/lib/format/labels";

const NAV_LINKS = [
  { href: "/genie", label: "Genie AI", icon: Bot },
  { href: "/", label: "Restaurants", icon: Store },
  { href: "/orders", label: "Orders", icon: Package },
  { href: "/group", label: "Group Order", icon: Users },
  { href: "/preferences", label: "Memory", icon: Brain },
  { href: "/profile", label: "Profile", icon: User },
];

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();
  const { profile, authLoading, authError, refreshState, logout } = useAppState();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await logout();
      setMobileOpen(false);
      router.push("/login");
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--card)]/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-3">
          <Image
            src="/logo.png"
            alt=""
            width={1254}
            height={1254}
            className="h-10 w-auto rounded-xl"
          />
          <div>
            <span className="text-base font-semibold">Twiggy</span>
            <span className="ml-1 text-base font-medium text-[var(--muted-foreground)]">
              Genie
            </span>
          </div>
        </Link>

        <nav className="hidden items-center gap-1 md:flex">
          {NAV_LINKS.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition-colors",
                  active
                    ? "bg-[var(--muted)]/60 text-[var(--foreground)] border-l-2 border-l-[var(--accent)] pl-2"
                    : "text-[var(--muted-foreground)] hover:bg-[var(--muted)] hover:text-[var(--foreground)]"
                )}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="icon"
            onClick={toggleTheme}
            aria-label="Toggle theme"
          >
            {theme === "dark" ? (
              <Sun className="h-4 w-4" />
            ) : (
              <Moon className="h-4 w-4" />
            )}
          </Button>

          {authLoading ? (
            <div className="hidden h-8 w-24 animate-pulse rounded-lg bg-[var(--muted)] sm:block" />
          ) : authError ? (
            <div className="hidden items-center gap-2 sm:flex">
              <Button
                variant="outline"
                size="sm"
                onClick={() => void refreshState()}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry
              </Button>
            </div>
          ) : profile ? (
            <div className="hidden items-center gap-2 sm:flex">
              <span className="rounded-lg bg-[var(--muted)] px-3 py-1 text-xs font-medium">
                {profile.city} · {dietLabel(profile.diet)}
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={handleLogout}
                disabled={loggingOut}
              >
                <LogOut className="h-3.5 w-3.5" />
                {loggingOut ? "Logging out..." : "Logout"}
              </Button>
            </div>
          ) : (
            <div className="hidden items-center gap-2 sm:flex">
              <Link href="/login">
                <Button variant="ghost" size="sm">
                  Login
                </Button>
              </Link>
              <Link href="/signup">
                <Button size="sm">Sign up</Button>
              </Link>
            </div>
          )}

          <Button
            variant="ghost"
            size="icon"
            className="md:hidden"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label="Toggle menu"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </Button>
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t border-[var(--border)] bg-[var(--card)] px-4 py-3 md:hidden">
          <div className="mb-2 flex items-center gap-2 border-b border-[var(--border)] pb-2">
            <Image
              src="/logo.png"
              alt=""
              width={1254}
              height={1254}
              className="h-9 w-auto rounded-lg"
            />
            <span className="text-sm font-semibold">Twiggy Genie</span>
          </div>
          <div className="flex flex-col gap-1">
            {NAV_LINKS.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium hover:bg-[var(--muted)]"
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                </Link>
              );
            })}
            <div className="mt-2 flex items-center gap-2 border-t border-[var(--border)] pt-2">
              {authLoading ? (
                <div className="h-8 w-full animate-pulse rounded-lg bg-[var(--muted)]" />
              ) : authError ? (
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full"
                  onClick={() => void refreshState()}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Retry account load
                </Button>
              ) : profile ? (
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full"
                  onClick={handleLogout}
                  disabled={loggingOut}
                >
                  {loggingOut ? "Logging out..." : `Logout (${profile.name})`}
                </Button>
              ) : (
                <>
                  <Link href="/login" className="flex-1" onClick={() => setMobileOpen(false)}>
                    <Button variant="outline" size="sm" className="w-full">
                      Login
                    </Button>
                  </Link>
                  <Link href="/signup" className="flex-1" onClick={() => setMobileOpen(false)}>
                    <Button size="sm" className="w-full">
                      Sign up
                    </Button>
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
