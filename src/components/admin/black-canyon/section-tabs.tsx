"use client";

import type { Route } from "next";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

interface Tab {
  href: Route;
  label: string;
  /** Match only this exact path (the section home), not its children. */
  exact?: boolean;
  /** Not built yet — shown, but not clickable. */
  comingSoon?: boolean;
}

const SECTION = "/admin/black-canyon";

const TABS: Tab[] = [
  { href: SECTION as Route, label: "מבט כללי", exact: true },
  { href: `${SECTION}/calendar` as Route, label: "לוח שנה" },
  { href: `${SECTION}/bookings` as Route, label: "הזמנות" },
  { href: `${SECTION}/debts` as Route, label: "חובות" },
  { href: `${SECTION}/settings` as Route, label: "הגדרות" },
];

// The day page belongs to the calendar tab even though its path is /day/….
function isActive(pathname: string, tab: Tab): boolean {
  if (tab.exact) return pathname === tab.href;
  if (tab.href === `${SECTION}/calendar`) {
    return (
      pathname.startsWith(tab.href) || pathname.startsWith(`${SECTION}/day`)
    );
  }
  return pathname.startsWith(tab.href);
}

const BASE =
  "whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium transition-colors";

export function SectionTabs() {
  const pathname = usePathname();
  return (
    // Wraps instead of scrolling sideways: five tabs fit in two rows on a phone, and the active
    // one can never sit hidden off-screen.
    <nav aria-label="הנקיק השחור">
      <ul className="flex flex-wrap gap-1.5">
        {TABS.map((tab) => (
          <li key={tab.label}>
            {tab.comingSoon ? (
              <span
                className={cn(
                  BASE,
                  "inline-flex cursor-default items-center gap-1.5 text-muted-foreground/60",
                )}
              >
                {tab.label}
                <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px]">
                  בקרוב
                </span>
              </span>
            ) : (
              <Link
                href={tab.href}
                aria-current={isActive(pathname, tab) ? "page" : undefined}
                className={cn(
                  BASE,
                  isActive(pathname, tab)
                    ? "bg-ink text-ink-foreground"
                    : "bg-background text-ink/80 hover:bg-muted",
                )}
              >
                {tab.label}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}
