"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

interface Tab {
  href: string;
  label: string;
  /** Match only this exact path (the section home), not its children. */
  exact?: boolean;
}

const SECTION = "/admin/black-canyon";

const TABS: Tab[] = [
  { href: SECTION, label: "מבט כללי", exact: true },
  { href: `${SECTION}/calendar`, label: "לוח שנה" },
  { href: `${SECTION}/bookings`, label: "הזמנות" },
  { href: `${SECTION}/inpa-emails`, label: "מיילים מהרשות" },
  { href: `${SECTION}/debts`, label: "חובות" },
  { href: `${SECTION}/settings`, label: "הגדרות" },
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
  "block whitespace-nowrap rounded-full px-2.5 py-2 text-[13px] font-medium transition-colors sm:px-4 sm:text-sm";

export function SectionTabs() {
  const pathname = usePathname();
  return (
    // Fits one row on most phones; a narrower one wraps, so the active tab never sits off-screen.
    <nav aria-label="הנקיק השחור">
      <ul className="flex flex-wrap gap-1 sm:gap-1.5">
        {TABS.map((tab) => (
          <li key={tab.label}>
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
          </li>
        ))}
      </ul>
    </nav>
  );
}
