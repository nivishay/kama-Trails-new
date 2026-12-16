import {
  RESERVATION_KIND_LABEL,
  RESERVATION_STATUS_LABEL,
  SEAT_STATUS,
  type AuditLogRow,
  type ReservationKind,
  type ReservationStatus,
} from "./types";

// Turns an audit-log row (old_row/new_row snapshots) into the Hebrew sentence shown under
// "עדכונים אחרונים" on the day page. Only bookings and authority reservations are narrated.

const SYSTEM_USER_LABEL = "מערכת";
const FALLBACK_RESERVATION_LABEL = "תיאום";

export interface ChangeLogEntry {
  text: string;
  user: string;
  changedAt: string;
}

type Snapshot = Record<string, unknown>;

function bookingText(previous: Snapshot | null, current: Snapshot): string {
  const name = String(current.contact_name);
  const participants = Number(current.participants);
  if (previous === null) return `נוספה הזמנה: ${name}, ${participants} משתתפים`;

  if (
    current.seat_status === SEAT_STATUS.CANCELLED &&
    previous.seat_status !== SEAT_STATUS.CANCELLED
  ) {
    return `${name}: ביטול מלא (${participants} מקומות)`;
  }
  if (participants < Number(previous.participants)) {
    return `${name}: ביטול חלקי ${Number(previous.participants)} ← ${participants}`;
  }
  if (
    current.attended_count !== previous.attended_count &&
    current.attended_count !== null
  ) {
    return `${name}: הגיעו ${Number(current.attended_count)} מתוך ${participants}`;
  }
  return `${name}: עודכנו פרטי ההזמנה`;
}

function reservationText(previous: Snapshot | null, current: Snapshot): string {
  const label = String(current.reference || FALLBACK_RESERVATION_LABEL);
  if (previous === null) {
    const kind = RESERVATION_KIND_LABEL[current.kind as ReservationKind];
    return `נוסף תיאום ${label} (${kind}, ${Number(current.seats_requested)} מקומות)`;
  }
  if (current.status !== previous.status) {
    return `תיאום ${label}: ${RESERVATION_STATUS_LABEL[current.status as ReservationStatus]}`;
  }
  return `תיאום ${label}: עודכנו פרטים`;
}

/** The sentence for one audit row, or null for tables the day page does not narrate. */
export function describeAuditRow(row: AuditLogRow): ChangeLogEntry | null {
  let text: string;
  if (row.table_name === "bc_bookings")
    text = bookingText(row.old_row, row.new_row);
  else if (row.table_name === "bc_authority_reservations") {
    text = reservationText(row.old_row, row.new_row);
  } else return null;

  return {
    text,
    user: row.changed_by_label || SYSTEM_USER_LABEL,
    changedAt: row.changed_at,
  };
}
