import { israelTodayIso } from "@/lib/admin/black-canyon/iso-dates";
import CalendarMonthPage from "./[year]/[month]/page";

// The current month, by Israel's calendar. Rendered here rather than by a redirect, which would
// cost every click on the calendar tab a second request.
export default function CalendarIndexPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string }>;
}) {
  const [year, month] = israelTodayIso().split("-");
  return (
    <CalendarMonthPage
      params={Promise.resolve({ year, month })}
      searchParams={searchParams}
    />
  );
}
