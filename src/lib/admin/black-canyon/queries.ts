import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";
import { describeAuditRow, type ChangeLogEntry } from "./change-log";
import { unwrapQuery } from "./rpc";
import { phoneSearchDigits } from "./phones";
import { COMMITTED_SEAT_STATUSES } from "./types";
import type { BookingMoney } from "./debts";
import type {
  AuditLogRow,
  BookingRow,
  BusinessRulesRow,
  ReservationWithChildren,
  ReservationWithDate,
  SeatStatus,
  TourDayData,
} from "./types";

// Reads for the Black Canyon screens. The Supabase client is injected (a signed-in admin client in
// the app); RLS lets only admins read. Each function returns the plain shapes the pure logic takes.

const CHANGE_COLUMNS =
  "id, reservation_id, kind, seats_delta, status, requested_at, decided_at, reference";
const PAYMENT_COLUMNS =
  "id, reservation_id, kind, amount, paid_on, method, reference, note";
const RESERVATION_COLUMNS =
  "id, tour_day_id, kind, status, seats_requested, seats_approved, reference, amount_due, requested_at, confirmed_at, cancelled_at, created_at";
const BOOKING_COLUMNS =
  "id, tour_id, contact_name, phone, participants, original_participants, seat_status, " +
  "payment_status, price_total, amount_paid, source, notes, attended_count, absence_reason_id, " +
  "absence_note";

const RESERVATION_WITH_CHILDREN = `${RESERVATION_COLUMNS}, changes:bc_authority_changes(${CHANGE_COLUMNS}), payments:bc_authority_payments(${PAYMENT_COLUMNS})`;
const TOUR_DAY_SELECT = `id, date, reservations:bc_authority_reservations(${RESERVATION_WITH_CHILDREN}), tours:bc_tours(id, bookings:bc_bookings(${BOOKING_COLUMNS}))`;
const BUSINESS_RULES_COLUMNS =
  "cancellation_days_before, cancellation_cutoff_time, deadline_warning_days, " +
  "default_price_per_seat, customer_price_per_person, booking_retention_months";

const DEFAULT_RECENT_CHANGES = 6;
// Audit rows can include entries the day page does not narrate, so over-fetch before filtering.
const AUDIT_OVERFETCH_FACTOR = 3;

export interface AbsenceReason {
  id: string;
  name: string;
  sort_order: number;
  /** Hidden reasons stay on the bookings that used them but are not offered for new ones. */
  is_active: boolean;
}

// PostgREST caps every response (max_rows, 1,000 by default), so a single request would silently
// drop rows, and understate debts, once the business outgrows it.
const MAX_ROWS_PER_REQUEST = 1000;

/** Every row of a query, page by page. The query must have a stable order. */
async function fetchAllPages<Row>(
  fetchPage: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: unknown; error: PostgrestError | null }>,
  failure: string,
  pageSize = MAX_ROWS_PER_REQUEST,
): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; ; from += pageSize) {
    const result = await fetchPage(from, from + pageSize - 1);
    const page = unwrapQuery(result, failure) as Row[];
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
}

/** Tour days in [from, to] (inclusive, "YYYY-MM-DD"), oldest first, with everything summaries need. */
export async function fetchTourDays(
  client: SupabaseClient,
  range: { from: string; to: string },
): Promise<TourDayData[]> {
  const result = await client
    .from("bc_tour_days")
    .select(TOUR_DAY_SELECT)
    .gte("date", range.from)
    .lte("date", range.to)
    .order("date");
  return unwrapQuery(
    result,
    "Failed to load tour days",
  ) as unknown as TourDayData[];
}

/** One tour day by date, or null when no tour runs that day. */
export async function fetchTourDay(
  client: SupabaseClient,
  date: string,
): Promise<TourDayData | null> {
  const result = await client
    .from("bc_tour_days")
    .select(TOUR_DAY_SELECT)
    .eq("date", date)
    .maybeSingle();
  return unwrapQuery(
    result,
    "Failed to load tour day",
  ) as unknown as TourDayData | null;
}

export async function fetchBusinessRules(
  client: SupabaseClient,
): Promise<BusinessRulesRow> {
  const result = await client
    .from("bc_business_rules")
    .select(BUSINESS_RULES_COLUMNS)
    .eq("id", 1)
    .single();
  return unwrapQuery(
    result,
    "Failed to load business rules",
  ) as unknown as BusinessRulesRow;
}

export async function fetchAbsenceReasons(
  client: SupabaseClient,
): Promise<AbsenceReason[]> {
  const result = await client
    .from("bc_absence_reasons")
    .select("id, name, sort_order, is_active")
    .order("sort_order")
    .order("name");
  return unwrapQuery(result, "Failed to load absence reasons") ?? [];
}

/** The money on every active (held or confirmed) booking — the input to the customer-debt card. */
export async function fetchActiveBookings(
  client: SupabaseClient,
): Promise<(BookingMoney & { id: string })[]> {
  return fetchAllPages(
    (from, to) =>
      client
        .from("bc_bookings")
        .select("id, seat_status, price_total, amount_paid")
        .in("seat_status", [...COMMITTED_SEAT_STATUSES])
        .order("id")
        .range(from, to),
    "Failed to load bookings",
  );
}

const RESERVATION_WITH_DATE = `${RESERVATION_WITH_CHILDREN}, day:bc_tour_days(date)`;

type ReservationWithDayJoin = ReservationWithChildren & {
  day: { date: string };
};

function flattenReservationDate(
  row: ReservationWithDayJoin,
): ReservationWithDate {
  const { day, ...reservation } = row;
  return { ...reservation, tour_date: day.date };
}

/** Every reservation with its payments and its tour date — the input to the authority debts. */
export async function fetchDebtReservations(
  client: SupabaseClient,
): Promise<ReservationWithDate[]> {
  const rows = await fetchAllPages<ReservationWithDayJoin>(
    (from, to) =>
      client
        .from("bc_authority_reservations")
        .select(RESERVATION_WITH_DATE)
        .order("id")
        .range(from, to),
    "Failed to load reservations",
  );
  return rows.map(flattenReservationDate);
}

/** The latest narrated changes to a day's bookings and reservations, newest first. */
export async function fetchRecentDayChanges(
  client: SupabaseClient,
  day: TourDayData,
  limit: number = DEFAULT_RECENT_CHANGES,
): Promise<ChangeLogEntry[]> {
  const rowIds = [
    ...day.reservations.map((reservation) => reservation.id),
    ...day.tours.flatMap((tour) => tour.bookings.map((booking) => booking.id)),
  ];
  if (rowIds.length === 0) return [];

  const result = await client
    .from("bc_audit_log")
    .select(
      "id, table_name, row_id, op, old_row, new_row, changed_by_label, changed_at",
    )
    .in("row_id", rowIds)
    .order("changed_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(limit * AUDIT_OVERFETCH_FACTOR);
  const rows = unwrapQuery(
    result,
    "Failed to load change history",
  ) as unknown as AuditLogRow[];

  return rows
    .map(describeAuditRow)
    .filter((entry): entry is ChangeLogEntry => entry !== null)
    .slice(0, limit);
}

// --- Bookings list / single booking / single reservation -------------------------------------

const BOOKING_WITH_DATE = `${BOOKING_COLUMNS}, tour:bc_tours!inner(day:bc_tour_days!inner(date))`;
const MIN_PHONE_SEARCH_DIGITS = 3;
// Characters with meaning inside a PostgREST filter value; stripped from free-text search.
const POSTGREST_RESERVED_CHARS = /[,()*%\\"':.]/g;

export interface BookingWithDate extends BookingRow {
  /** "YYYY-MM-DD" of the tour day the booking belongs to. */
  tour_date: string;
}

export interface BookingFilters {
  /** Free text: matches the contact name, or the phone once it has 3+ digits. */
  search?: string;
  seatStatus?: SeatStatus;
  /** Only bookings on or after this "YYYY-MM-DD". */
  fromDate?: string;
}

type BookingWithTourJoin = BookingRow & {
  tour: { day: { date: string } };
};

function flattenTourDate(row: BookingWithTourJoin): BookingWithDate {
  const { tour, ...booking } = row;
  return { ...booking, tour_date: tour.day.date };
}

function searchClause(search: string): string | null {
  const name = search.replace(POSTGREST_RESERVED_CHARS, " ").trim();
  const digits = phoneSearchDigits(search);
  const clauses: string[] = [];
  if (name) clauses.push(`contact_name.ilike.%${name}%`);
  if (digits.length >= MIN_PHONE_SEARCH_DIGITS) {
    clauses.push(`phone.ilike.%${digits}%`);
  }
  return clauses.length > 0 ? clauses.join(",") : null;
}

/** Bookings matching the filters, soonest tour first (sorted here: PostgREST can't order by a nested date). */
export async function fetchBookings(
  client: SupabaseClient,
  filters: BookingFilters = {},
  pageSize = MAX_ROWS_PER_REQUEST,
): Promise<BookingWithDate[]> {
  const clause = filters.search ? searchClause(filters.search) : null;
  const rows = await fetchAllPages<BookingWithTourJoin>(
    (from, to) => {
      let query = client.from("bc_bookings").select(BOOKING_WITH_DATE);
      if (filters.seatStatus)
        query = query.eq("seat_status", filters.seatStatus);
      if (filters.fromDate)
        query = query.gte("tour.day.date", filters.fromDate);
      if (clause) query = query.or(clause);
      return query.order("id").range(from, to);
    },
    "Failed to load bookings",
    pageSize,
  );
  return rows.map(flattenTourDate).sort(byTourDateThenName);
}

function byTourDateThenName(a: BookingWithDate, b: BookingWithDate): number {
  return (
    a.tour_date.localeCompare(b.tour_date) ||
    a.contact_name.localeCompare(b.contact_name, "he")
  );
}

/** One booking with its tour date, or null if it does not exist. */
export async function fetchBooking(
  client: SupabaseClient,
  bookingId: string,
): Promise<BookingWithDate | null> {
  const result = await client
    .from("bc_bookings")
    .select(BOOKING_WITH_DATE)
    .eq("id", bookingId)
    .maybeSingle();
  const row = unwrapQuery(
    result,
    "Failed to load booking",
  ) as unknown as BookingWithTourJoin | null;
  return row ? flattenTourDate(row) : null;
}

/** One reservation with its changes, payments and tour date, or null if it does not exist. */
export async function fetchReservation(
  client: SupabaseClient,
  reservationId: string,
): Promise<ReservationWithDate | null> {
  const result = await client
    .from("bc_authority_reservations")
    .select(RESERVATION_WITH_DATE)
    .eq("id", reservationId)
    .maybeSingle();
  const row = unwrapQuery(
    result,
    "Failed to load reservation",
  ) as unknown as ReservationWithDayJoin | null;
  return row ? flattenReservationDate(row) : null;
}
