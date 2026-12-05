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

describe("describeAuditRow — bookings", () => {
  it("describes a new booking", () => {
    const row = auditRow({ op: "I", new_row: BOOKING });

    expect(describeAuditRow(row)?.text).toBe("נוספה הזמנה: דנה, 4 משתתפים");
  });

  it("describes a full cancellation", () => {
    const row = auditRow({
      old_row: BOOKING,
      new_row: { ...BOOKING, seat_status: "cancelled" },
    });

    expect(describeAuditRow(row)?.text).toBe("דנה: ביטול מלא (4 מקומות)");
  });

  it("describes a partial cancellation", () => {
    const row = auditRow({
      old_row: { ...BOOKING, participants: 5 },
      new_row: BOOKING,
    });

    expect(describeAuditRow(row)?.text).toBe("דנה: ביטול חלקי 5 ← 4");
  });

  it("describes recorded attendance", () => {
    const row = auditRow({
      old_row: BOOKING,
      new_row: { ...BOOKING, attended_count: 3 },
    });

    expect(describeAuditRow(row)?.text).toBe("דנה: הגיעו 3 מתוך 4");
  });

  it("does not narrate clearing attendance as attendance", () => {
    const row = auditRow({
      old_row: { ...BOOKING, attended_count: 3 },
      new_row: { ...BOOKING, attended_count: null },
    });

    expect(describeAuditRow(row)?.text).toBe("דנה: עודכנו פרטי ההזמנה");
  });

  it("falls back to a generic update", () => {
    const row = auditRow({
      old_row: BOOKING,
      new_row: { ...BOOKING, notes: "חדש" },
    });

    expect(describeAuditRow(row)?.text).toBe("דנה: עודכנו פרטי ההזמנה");
  });

  it("does not call an already-cancelled booking a new cancellation", () => {
    const cancelled = { ...BOOKING, seat_status: "cancelled" };
    const row = auditRow({
      old_row: cancelled,
      new_row: { ...cancelled, notes: "x" },
    });

    expect(describeAuditRow(row)?.text).toBe("דנה: עודכנו פרטי ההזמנה");
  });
});

describe("describeAuditRow — reservations", () => {
  const RESERVATION = {
    reference: "A-17",
    kind: "original",
    status: "submitted",
    seats_requested: 20,
  };

  it("describes a new reservation", () => {
    const row = auditRow({
      table_name: "bc_authority_reservations",
      op: "I",
      new_row: RESERVATION,
    });

    expect(describeAuditRow(row)?.text).toBe(
      "נוסף תיאום A-17 (מקורי, 20 מקומות)",
    );
  });

  it("falls back to a generic label when there is no reference", () => {
    const row = auditRow({
      table_name: "bc_authority_reservations",
      op: "I",
      new_row: { ...RESERVATION, reference: "", kind: "supplement" },
    });

    expect(describeAuditRow(row)?.text).toBe(
      "נוסף תיאום תיאום (תוספת, 20 מקומות)",
    );
  });

  it("describes a status change", () => {
    const row = auditRow({
      table_name: "bc_authority_reservations",
      old_row: RESERVATION,
      new_row: { ...RESERVATION, status: "confirmed" },
    });

    expect(describeAuditRow(row)?.text).toBe("תיאום A-17: אושר");
  });

  it("describes any other reservation edit", () => {
    const row = auditRow({
      table_name: "bc_authority_reservations",
      old_row: RESERVATION,
      new_row: { ...RESERVATION, seats_requested: 22 },
    });

    expect(describeAuditRow(row)?.text).toBe("תיאום A-17: עודכנו פרטים");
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
