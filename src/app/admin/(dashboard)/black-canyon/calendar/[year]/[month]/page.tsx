import type { Route } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BLACK_CANYON_ROOT, newReservationPath } from "../../../paths";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  StatusPill,
  TONE_BORDER_CLASSES,
} from "@/components/admin/black-canyon/status-pill";
import { cn } from "@/lib/utils";
import {
  statusLabel,
  summarizeDay,
  type DaySummary,
} from "@/lib/admin/black-canyon/attention";
import {
  adjacentMonth,
  firstOfMonth,
  lastOfMonth,
  monthGrid,
  parseYearMonth,
  type YearMonth,
} from "@/lib/admin/black-canyon/calendar-grid";
import {
  HEBREW_WEEKDAYS,
  hebrewMonthName,
  hebrewShortDate,
} from "@/lib/admin/black-canyon/hebrew-dates";
import { israelTodayIso } from "@/lib/admin/black-canyon/iso-dates";
import {
  fetchBusinessRules,
  fetchTourDays,
} from "@/lib/admin/black-canyon/queries";

// Month calendar of tour days. Read-only. On a phone it is a list of the month's tour days (a
// seven-column grid is unreadable at 390px); from `md` up it is the full grid.

const ATTENTION_FILTER = "attention";
const TOUR_NAME = "הנקיק השחור";

function monthHref({ year, month }: YearMonth, filter?: string): Route {
  const query =
    filter === ATTENTION_FILTER ? `?filter=${ATTENTION_FILTER}` : "";
  return `/admin/black-canyon/calendar/${year}/${month}${query}` as Route;
}

function dayHref(date: string): Route {
  return `/admin/black-canyon/day/${date}` as Route;
}

function CountsLine({ summary }: { summary: DaySummary }) {
  return (
    <span className="text-xs text-muted-foreground">
      {summary.approved} אושרו · {summary.committed} שמורים
    </span>
  );
}

function GridCell({
  date,
  summary,
  today,
  dimmed,
}: {
  date: string;
  summary: DaySummary | undefined;
  today: string;
  dimmed: boolean;
}) {
  const dayNumber = Number(date.slice(8));
  const label = summary ? statusLabel(summary, today) : null;
  const classes = cn(
    "flex min-h-28 flex-col gap-1 rounded-lg border border-border bg-background p-2",
    date === today && "ring-2 ring-primary",
    summary && label?.tone && "border-s-4 " + TONE_BORDER_CLASSES[label.tone],
    summary && !label?.tone && "border-s-4 border-s-border",
    dimmed && "opacity-40",
  );
  const body = (
    <>
      <span className="text-sm font-bold text-ink">{dayNumber}</span>
      {summary && label ? (
        <>
          <span className="text-xs font-medium text-ink">{TOUR_NAME}</span>
          <CountsLine summary={summary} />
          <StatusPill label={label} className="self-start" />
        </>
      ) : null}
    </>
  );
  const canAddReservation = !summary && date >= today;
  return summary ? (
    <Link
      href={dayHref(date)}
      className={cn(classes, "transition-colors hover:bg-muted/50")}
    >
      {body}
    </Link>
  ) : (
    <div className={classes}>
      {body}
      {canAddReservation ? (
        <Link
          href={newReservationPath(date) as Route}
          className="mt-auto text-xs font-medium text-primary hover:underline"
        >
          + תיאום
        </Link>
      ) : null}
    </div>
  );
}

function Legend() {
  const items = [
    { color: "bg-emerald-500", text: "מלא / הכול מאושר" },
    { color: "bg-amber-400", text: "מועד ביטול קרוב" },
    { color: "bg-red-500", text: "פער במקומות או ביטול הרשות" },
  ];
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
      {items.map((item) => (
        <li key={item.text} className="flex items-center gap-1.5">
          <span
            className={cn("size-2.5 rounded-full", item.color)}
            aria-hidden
          />
          {item.text}
        </li>
      ))}
    </ul>
  );
}

function MobileList({
  summaries,
  today,
  attentionOnly,
}: {
  summaries: DaySummary[];
  today: string;
  attentionOnly: boolean;
}) {
  const visible = attentionOnly
    ? summaries.filter((summary) => summary.needsAttention)
    : summaries;
  if (visible.length === 0) {
    return (
      <p className="rounded-xl border border-border bg-background p-5 text-sm text-muted-foreground md:hidden">
        אין טיולים בחודש הזה.
      </p>
    );
  }
  return (
    <ul className="space-y-2 md:hidden">
      {visible.map((summary) => {
        const label = statusLabel(summary, today);
        return (
          <li key={summary.date}>
            <Link
              href={dayHref(summary.date)}
              className={cn(
                "flex items-center gap-3 rounded-lg border border-border border-s-4 bg-background p-3",
                label.tone
                  ? TONE_BORDER_CLASSES[label.tone]
                  : "border-s-border",
                summary.date === today && "ring-2 ring-primary",
              )}
            >
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-ink">
                  {hebrewShortDate(summary.date)}
                </span>
                <CountsLine summary={summary} />
              </span>
              <StatusPill label={label} />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export default async function CalendarMonthPage({
  params,
  searchParams,
}: {
  params: Promise<{ year: string; month: string }>;
  searchParams: Promise<{ filter?: string }>;
}) {
  const { year: yearParam, month: monthParam } = await params;
  const { filter } = await searchParams;
  const today = israelTodayIso();

  const target = parseYearMonth(yearParam, monthParam);
  if (!target) {
    const [todayYear, todayMonth] = today.split("-").map(Number);
    redirect(monthHref({ year: todayYear, month: todayMonth }));
  }

  const client = await createSupabaseServerClient();
  const [rules, days] = await Promise.all([
    fetchBusinessRules(client),
    fetchTourDays(client, {
      from: firstOfMonth(target),
      to: lastOfMonth(target),
    }),
  ]);
  const summaries = days.map((day) => summarizeDay(day, today, rules));
  const byDate = new Map(summaries.map((summary) => [summary.date, summary]));
  const attentionOnly = filter === ATTENTION_FILTER;
  const grid = monthGrid(target);
  const [todayYear, todayMonth] = today.split("-").map(Number);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Link
            href={monthHref(adjacentMonth(target, -1), filter)}
            aria-label="החודש הקודם"
            className="flex size-10 items-center justify-center rounded-full bg-background hover:bg-muted"
          >
            <ChevronRight className="size-5" />
          </Link>
          <h1 className="min-w-36 text-center text-xl font-bold text-ink">
            {hebrewMonthName(target.month)} {target.year}
          </h1>
          <Link
            href={monthHref(adjacentMonth(target, 1), filter)}
            aria-label="החודש הבא"
            className="flex size-10 items-center justify-center rounded-full bg-background hover:bg-muted"
          >
            <ChevronLeft className="size-5" />
          </Link>
          <Link
            href={monthHref({ year: todayYear, month: todayMonth }, filter)}
            className="rounded-full bg-background px-4 py-2 text-sm font-medium hover:bg-muted"
          >
            היום
          </Link>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-sm">
          <Button asChild size="sm">
            <Link href={`${BLACK_CANYON_ROOT}/day/new` as Route}>
              תיאום חדש ברשות +
            </Link>
          </Button>
          <Link
            href={monthHref(target)}
            className={cn(
              "rounded-full px-4 py-2 font-medium",
              attentionOnly
                ? "bg-background hover:bg-muted"
                : "bg-ink text-ink-foreground",
            )}
          >
            כל התאריכים
          </Link>
          <Link
            href={monthHref(target, ATTENTION_FILTER)}
            className={cn(
              "rounded-full px-4 py-2 font-medium",
              attentionOnly
                ? "bg-ink text-ink-foreground"
                : "bg-background hover:bg-muted",
            )}
          >
            דורש בדיקה
          </Link>
        </div>
      </div>

      <MobileList
        summaries={summaries}
        today={today}
        attentionOnly={attentionOnly}
      />

      <div className="hidden md:block">
        <div className="grid grid-cols-7 gap-2">
          {HEBREW_WEEKDAYS.map((weekday) => (
            <div
              key={weekday}
              className="py-1 text-center text-xs font-semibold text-muted-foreground"
            >
              {weekday}
            </div>
          ))}
          {Array.from({ length: grid.leadingBlanks }, (_, index) => (
            <div key={`blank-${index}`} aria-hidden />
          ))}
          {grid.days.map((date) => {
            const summary = byDate.get(date);
            return (
              <GridCell
                key={date}
                date={date}
                summary={summary}
                today={today}
                dimmed={attentionOnly && !summary?.needsAttention}
              />
            );
          })}
        </div>
      </div>

      <Legend />
    </div>
  );
}
