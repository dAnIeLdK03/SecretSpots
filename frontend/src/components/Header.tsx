"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { useAuthStore } from "@/store/useAuthStore";
import { LocaleSwitcher } from "@/components/LocaleSwitcher";
import { NotificationBell } from "@/components/NotificationBell";
import { AccountMenu } from "@/components/AccountMenu";

export function Header() {
  const t = useTranslations("Layout");
  const tHome = useTranslations("Home");
  const tAuth = useTranslations("Auth");
  const pathname = usePathname();
  const router = useRouter();
  const status = useAuthStore((state) => state.status);
  const user = useAuthStore((state) => state.user);

  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isMenuOpen) return;

    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsMenuOpen(false);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isMenuOpen]);

  function closeMenu() {
    setIsMenuOpen(false);
  }

  // An installed PWA has no browser back button; with no history (a deep link opened directly)
  // fall back to the landing page instead of doing nothing.
  function goBack() {
    if (window.history.length > 1) router.back();
    else router.push("/");
  }

  const navItems = [
    { href: "/", label: tHome("exploreNav") },
    { href: "/map", label: tHome("mapNav") },
    { href: "/saved", label: tHome("collectionsNav") },
    { href: "/about", label: tHome("aboutNav") },
  ];

  // The landing page renders its own hero header (LandingHero), and the auth
  // pages render a full-height split screen with no room for a navbar.
  if (
    pathname === "/" ||
    pathname === "/login" ||
    pathname === "/register" ||
    pathname === "/forgot-password" ||
    pathname === "/reset-password"
  ) {
    return null;
  }

  return (
    <header className="flex items-center justify-between border-b border-contour px-6 py-4">
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={goBack}
          aria-label={t("backLabel")}
          className="-ml-2 rounded-full p-2 text-dim hover:bg-black/5 sm:hidden dark:hover:bg-white/5"
        >
          <ChevronLeft size={22} aria-hidden="true" />
        </button>
        <Link href="/" className="text-lg font-semibold">
          {t("appName")}
        </Link>
      </div>

      <nav className="hidden items-center gap-6 text-sm sm:flex">
        {navItems.map(({ href, label }) => (
          <Link
            key={href}
            href={href}
            className={pathname === href ? "border-b-2 border-trail pb-1" : "opacity-70 hover:opacity-100"}
          >
            {label}
          </Link>
        ))}
      </nav>

      <div className="flex items-center gap-2">
        {status === "authenticated" && user ? (
          <>
            <NotificationBell />
            <AccountMenu displayName={user.displayName} mobileNavItems={navItems} />
          </>
        ) : (
          <>
            <LocaleSwitcher />

            <nav className="hidden items-center gap-4 text-sm sm:flex">
              <Link href="/login">{tAuth("loginTitle")}</Link>
              <Link href="/register">{tAuth("registerTitle")}</Link>
            </nav>

            <div ref={menuRef} className="relative sm:hidden">
              <button
                onClick={() => setIsMenuOpen((open) => !open)}
                aria-label={t("menuLabel")}
                className="rounded-full p-2 text-dim hover:bg-black/5 dark:hover:bg-white/5"
              >
                ☰
              </button>
              {isMenuOpen && (
                <div className="absolute top-full right-0 z-10 mt-2 w-48 rounded-md border border-contour bg-paper-light p-3 shadow-lg">
                  <nav className="flex flex-col gap-3 text-sm">
                    <Link href="/login" onClick={closeMenu}>
                      {tAuth("loginTitle")}
                    </Link>
                    <Link href="/register" onClick={closeMenu}>
                      {tAuth("registerTitle")}
                    </Link>
                  </nav>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </header>
  );
}
