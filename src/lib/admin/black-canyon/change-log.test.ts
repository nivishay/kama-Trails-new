import { describe, expect, it } from "vitest";
import { describeAuditRow } from "./change-log";
import type { AuditLogRow } from "./types";

// Ported from Django history.py (_booking_text / _reservation_text).

function auditRow(overrides: Partial<AuditLogRow>): AuditLogRow {
  return {
    id: 1,
    table_name: "bc_bookings",
    row_id: "row-1",
    op: "U",
    old_row: null,
    new_row: {},
    changed_by_label: "stav@example.com",
    changed_at: "2027-07-08T10:00:00Z",
    ...overrides,
  };
}

const BOOKING = {
  contact_name: "דנה",
  participants: 4,
  seat_status: "confirmed",
  attended_count: null,
};

const CANCELLED = { ...BOOKING, seat_status: "cancelled" };
const RESERVATION = {
  reference: "A-17",
  kind: "original",
  status: "submitted",
  seats_requested: 20,
};

type Snapshot = Record<string, unknown>;
type Case = [
  name: string,
  before: Snapshot | null,
  after: Snapshot,
  text: string,
];

function narrate(table: string, before: Snapshot | null, after: Snapshot) {
  const row = auditRow({
    table_name: table,
    op: before ? "U" : "I",
    old_row: before,
    new_row: after,
  });
  return describeAuditRow(row)?.text;
}

describe("describeAuditRow — bookings", () => {
  it.each<Case>([
    ["a new booking", null, BOOKING, "נוספה הזמנה: דנה, 4 משתתפים"],
    ["a full cancellation", BOOKING, CANCELLED, "דנה: ביטול מלא (4 מקומות)"],
    [
      "a partial cancellation",
      { ...BOOKING, participants: 5 },
      BOOKING,
      "דנה: ביטול חלקי 5 ← 4",
    ],
    [
      "recorded attendance",
      BOOKING,
      { ...BOOKING, attended_count: 3 },
      "דנה: הגיעו 3 מתוך 4",
    ],
    [
      "cleared attendance as a plain edit",
      { ...BOOKING, attended_count: 3 },
      BOOKING,
      "דנה: עודכנו פרטי ההזמנה",
    ],
    [
      "any other edit",
      BOOKING,
      { ...BOOKING, notes: "חדש" },
      "דנה: עודכנו פרטי ההזמנה",
    ],
    [
      "an edit of an already-cancelled booking, not a new cancellation",
      CANCELLED,
      { ...CANCELLED, notes: "x" },
      "דנה: עודכנו פרטי ההזמנה",
    ],
  ])("describes %s", (_name, before, after, text) => {
    expect(narrate("bc_bookings", before, after)).toBe(text);
  });
});

describe("describeAuditRow — reservations", () => {
  it.each<Case>([
    [
      "a new reservation",
      null,
      RESERVATION,
      "נוסף תיאום A-17 (מקורי, 20 מקומות)",
    ],
    [
      "a reservation without a reference",
      null,
      { ...RESERVATION, reference: "", kind: "supplement" },
      "נוסף תיאום תיאום (תוספת, 20 מקומות)",
    ],
    [
      "a status change",
      RESERVATION,
      { ...RESERVATION, status: "confirmed" },
      "תיאום A-17: אושר",
    ],
    [
      "any other edit",
      RESERVATION,
      { ...RESERVATION, seats_requested: 22 },
      "תיאום A-17: עודכנו פרטים",
    ],
  ])("describes %s", (_name, before, after, text) => {
    expect(narrate("bc_authority_reservations", before, after)).toBe(text);
  });
});

describe("describeAuditRow — attribution", () => {
  it("names the acting user", () => {
    expect(
      describeAuditRow(auditRow({ op: "I", new_row: BOOKING }))?.user,
    ).toBe("stav@example.com");
  });

  it("attributes a system write to 'מערכת'", () => {
    const row = auditRow({ op: "I", new_row: BOOKING, changed_by_label: "" });

    expect(describeAuditRow(row)?.user).toBe("מערכת");
  });

  it("returns null for tables the day page does not narrate", () => {
    expect(
      describeAuditRow(auditRow({ table_name: "bc_business_rules" })),
    ).toBeNull();
  });
});
