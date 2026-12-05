import type { Route } from "next";
import { redirect } from "next/navigation";
import { israelTodayIso } from "@/lib/admin/black-canyon/iso-dates";

// /admin/black-canyon/calendar → the current month, by Israel's calendar.
export default function CalendarIndexPage() {
  const [year, month] = israelTodayIso().split("-").map(Number);
  redirect(`/admin/black-canyon/calendar/${year}/${month}` as Route);
}
