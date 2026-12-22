"use client";

import type { Route } from "next";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  CalendarDays,
  ClipboardList,
  ExternalLink,
  Inbox,
  LayoutDashboard,
  LogOut,
  Map as MapIcon,
  Menu,
  Mountain,
  Sparkles,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { signOut } from "./actions";

interface NavItem {
  href: Route;
  label: string;
  icon: LucideIcon;
  exact?: boolean;
  disabled?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { href: "/admin", label: "לוח בקרה", icon: LayoutDashboard, exact: true },
  { href: "/admin/departures", label: "יציאות", icon: CalendarDays },
  { href: "/admin/bookings", label: "הזמנות", icon: ClipboardList },
  { href: "/admin/customers", label: "לקוחות", icon: Users },
  { href: "/admin/private-trips/new", label: "טיול פרטי", icon: Sparkles },
  { href: "/admin/trails", label: "מסלולים", icon: MapIcon },
  { href: "/admin/leads", label: "פניות", icon: Inbox },
  { href: "/admin/black-canyon", label: "הנקיק השחור", icon: Mountain },
];

function isActive(pathname: string, item: NavItem): boolean {
  if (item.disabled) return false;
  return item.exact ? pathname === item.href : pathname.startsWith(item.href);
}

interface NavLinksProps {
  pathname: string;
  className?: string;
  onNavigate?: () => void;
}

function NavLinks({ pathname, className, onNavigate }: NavLinksProps) {
  return (
    <nav aria-label="ניהול" className={cn("gap-1", className)}>
      {NAV_ITEMS.map((item, index) => {
        const active = isActive(pathname, item);
        const content = (
          <>
            <item.icon className="size-5 shrink-0" />
            <span>{item.label}</span>
            {item.disabled && (
              <span className="ms-auto hidden rounded-full bg-muted px-2 py-0.5 text-[10px] text-muted-foreground md:inline">
                בקרוב
              </span>
            )}
          </>
        );
        const base =
          "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors";

        if (item.disabled) {
          return (
            <span
              key={`${item.label}-${index}`}
              className={cn(base, "cursor-default text-muted-foreground/60")}
            >
              {content}
            </span>
          );
        }
        return (
          <Link
            key={`${item.label}-${index}`}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              base,
              active
                ? "bg-primary/15 text-primary"
                : "text-ink/80 hover:bg-muted",
            )}
          >
            {content}
          </Link>
        );
      })}
    </nav>
  );
}

function Brand() {
  return (
    <div className="flex items-center gap-2 whitespace-nowrap font-bold text-ink">
      <Image
        src="/logo-mark.png"
        alt=""
        width={80}
        height={82}
        className="h-7 w-auto"
      />
      <span>ניהול · שבילי קמה</span>
    </div>
  );
}

/** Link back to the public site (opens in a new tab so the admin keeps the panel). */
function BackToSite() {
  return (
    <Link
      href="/"
      target="_blank"
      rel="noopener noreferrer"
      className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-ink/80 transition-colors hover:bg-muted"
    >
      <ExternalLink className="size-4 shrink-0" />
      <span>חזרה לאתר</span>
    </Link>
  );
}

function SignOut({ email }: { email: string }) {
  return (
    <form action={signOut} className="flex items-center justify-between gap-2">
      <span className="truncate text-xs text-muted-foreground" title={email}>
        {email}
      </span>
      <button
        type="submit"
        className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium text-ink/80 hover:bg-muted"
      >
        <LogOut className="size-4" />
        יציאה
      </button>
    </form>
  );
}

/** One slim row; everything else opens under the menu button, so nothing competes for width. */
function MobileHeader({
  email,
  pathname,
}: {
  email: string;
  pathname: string;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const close = () => setIsOpen(false);
  const MenuIcon = isOpen ? X : Menu;

  return (
    <header
      className="sticky top-0 z-40 border-b border-border bg-background md:hidden"
      onKeyDown={(event) => event.key === "Escape" && close()}
    >
      <div className="flex items-center justify-between px-4 py-2">
        <Brand />
        <button
          type="button"
          aria-expanded={isOpen}
          aria-controls="admin-mobile-menu"
          onClick={() => setIsOpen(!isOpen)}
          className="flex h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium text-ink hover:bg-muted"
        >
          <MenuIcon className="size-5" />
          תפריט
        </button>
      </div>
      <div
        id="admin-mobile-menu"
        hidden={!isOpen}
        className="max-h-[calc(100dvh-4rem)] overflow-y-auto border-t border-border px-2 py-2"
      >
        <NavLinks
          pathname={pathname}
          onNavigate={close}
          className="grid grid-cols-2"
        />
        <div className="mt-2 space-y-1 border-t border-border pt-2">
          <BackToSite />
          <div className="px-3">
            <SignOut email={email} />
          </div>
        </div>
      </div>
    </header>
  );
}

export function AdminSidebar({ email }: { email: string }) {
  const pathname = usePathname();

  return (
    <>
      {/* Desktop sidebar (right side in RTL) */}
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-s border-border bg-background p-4 md:flex">
        <Brand />
        <div className="mt-6 flex-1">
          <NavLinks pathname={pathname} className="flex flex-col" />
        </div>
        <div className="space-y-1 border-t border-border pt-3">
          <BackToSite />
          <SignOut email={email} />
        </div>
      </aside>

      <MobileHeader email={email} pathname={pathname} />
    </>
  );
}
