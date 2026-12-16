import type { Route } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type StatTone = "default" | "amber" | "red";

const TONE_CLASSES: Record<StatTone, string> = {
  default: "border-border bg-background",
  amber: "border-amber-200 bg-amber-50",
  red: "border-red-200 bg-red-50",
};

interface StatCardProps {
  label: string;
  value: ReactNode;
  /** Small line under the number. */
  hint?: ReactNode;
  tone?: StatTone;
  href?: Route;
}

export function StatCard({
  label,
  value,
  hint,
  tone = "default",
  href,
}: StatCardProps) {
  const body = (
    <div
      className={cn("h-full min-w-0 rounded-xl border p-4", TONE_CLASSES[tone])}
    >
      <div className="text-sm text-muted-foreground">{label}</div>
      <div className="mt-2 text-2xl font-bold break-words text-ink tabular-nums sm:text-3xl">
        {value}
      </div>
      {hint ? (
        <div className="mt-1 text-xs text-muted-foreground">{hint}</div>
      ) : null}
    </div>
  );
  return href ? (
    <Link
      href={href}
      className="block h-full transition-opacity hover:opacity-90"
    >
      {body}
    </Link>
  ) : (
    body
  );
}
