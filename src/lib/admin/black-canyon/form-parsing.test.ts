import { describe, expect, it } from "vitest";
import {
  parseAttendanceForm,
  parseCancelForm,
  parseConfirmForm,
  parseDateField,
  parseEditBookingForm,
  parseNewBookingForm,
  parseReservationForm,
  validIsoDate,
  type FormFields,
} from "./form-parsing";

function fields(values: Record<string, string>): FormFields {
  return { get: (name) => values[name] ?? null };
}

const VALID_BOOKING = {
  day: "2027-07-20",
  contact_name: "דנה",
  phone: "050-000-0101",
  participants: "4",
  seat_status: "held",
  payment_status: "unpaid",
  price_total: "",
  amount_paid: "",
  source: "phone",
  notes: "",
};

describe("validIsoDate", () => {
  it("accepts a real date and rejects an impossible or malformed one", () => {
    expect(validIsoDate("2027-02-28")).toBe("2027-02-28");
    expect(validIsoDate("2027-02-30")).toBeNull();
    expect(validIsoDate("28/02/2027")).toBeNull();
  });
});

describe("parseDateField", () => {
  it("reports a missing date in Hebrew", () => {
    expect(parseDateField(fields({}))).toEqual({
      ok: false,
      error: "יש לבחור תאריך תקין.",
    });
  });
});

describe("parseReservationForm", () => {
  it("defaults to confirmed and leaves a blank amount to the database default", () => {
    const result = parseReservationForm(fields({ seats: "4", amount_due: "" }));
    expect(result).toEqual({
      ok: true,
      value: {
        seats: 4,
        status: "confirmed",
        reference: "",
        amountDue: undefined,
      },
    });
  });

  it("keeps an explicit zero amount (zero is not 'not set')", () => {
    const result = parseReservationForm(
      fields({ seats: "4", amount_due: "0" }),
    );
    expect(result.ok && result.value.amountDue).toBe(0);
  });

  it.each(["0", "-2", "abc", "2.5", ""])("rejects seats %j", (seats) => {
    expect(parseReservationForm(fields({ seats })).ok).toBe(false);
  });

  it("rejects a status the form does not offer", () => {
    const result = parseReservationForm(
      fields({ seats: "4", status: "cancelled_by_authority" }),
    );
    expect(result.ok).toBe(false);
  });

  it("rejects an over-long reference and a malformed amount", () => {
    expect(
      parseReservationForm(fields({ seats: "4", reference: "x".repeat(61) }))
        .ok,
    ).toBe(false);
    expect(
      parseReservationForm(fields({ seats: "4", amount_due: "12.345" })).ok,
    ).toBe(false);
  });
});

describe("parseConfirmForm", () => {
  it("accepts zero approved seats and rejects negatives or text", () => {
    expect(parseConfirmForm(fields({ seats_approved: "0" }))).toEqual({
      ok: true,
      value: 0,
    });
    expect(parseConfirmForm(fields({ seats_approved: "-1" })).ok).toBe(false);
    expect(parseConfirmForm(fields({ seats_approved: "x" })).ok).toBe(false);
  });
});

describe("parseNewBookingForm", () => {
  it("normalizes the phone and applies defaults for blank money fields", () => {
    const result = parseNewBookingForm(fields(VALID_BOOKING));
    expect(result).toMatchObject({
      ok: true,
      value: {
        phone: "+972500000101",
        participants: 4,
        priceTotal: undefined,
        amountPaid: 0,
      },
    });
  });

  it("refuses to create an already-cancelled booking", () => {
    const result = parseNewBookingForm(
      fields({ ...VALID_BOOKING, seat_status: "cancelled" }),
    );
    expect(result.ok).toBe(false);
  });

  it.each([
    ["contact_name", ""],
    ["phone", "123"],
    ["participants", "0"],
    ["day", "2027-13-01"],
    ["payment_status", "bogus"],
    ["source", "bogus"],
    ["price_total", "-5"],
  ])("rejects an invalid %s (%j)", (name, value) => {
    expect(
      parseNewBookingForm(fields({ ...VALID_BOOKING, [name]: value })).ok,
    ).toBe(false);
  });
});

describe("parseEditBookingForm", () => {
  it("allows selecting cancelled and treats a blank price as 'no price'", () => {
    const result = parseEditBookingForm(
      fields({ ...VALID_BOOKING, seat_status: "cancelled" }),
    );
    expect(result).toMatchObject({
      ok: true,
      value: { seatStatus: "cancelled", priceTotal: null },
    });
  });

  it("does not expose participants", () => {
    const result = parseEditBookingForm(fields(VALID_BOOKING));
    expect(result.ok && "participants" in result.value).toBe(false);
  });
});

describe("booking phone length", () => {
  const withPhone = (phone: string) =>
    parseEditBookingForm(fields({ ...VALID_BOOKING, phone }));

  it("rejects fewer than nine digits", () => {
    expect(withPhone("12345678")).toEqual({
      ok: false,
      error: "מספר הטלפון קצר מדי.",
    });
  });

  it("accepts a nine-digit landline", () => {
    expect(withPhone("04-123-4567").ok).toBe(true);
  });
});

describe("parseCancelForm", () => {
  it("accepts a full cancellation", () => {
    expect(parseCancelForm(fields({ cancel_kind: "full" }), 4)).toEqual({
      ok: true,
      value: { kind: "full" },
    });
  });

  it("accepts a partial cancellation inside 1..n-1", () => {
    const result = parseCancelForm(
      fields({ cancel_kind: "partial", new_participants: "3" }),
      4,
    );
    expect(result).toEqual({
      ok: true,
      value: { kind: "partial", newParticipants: 3 },
    });
  });

  it.each(["0", "4", "5", "x", ""])(
    "rejects a partial new count of %j for 4 participants",
    (newParticipants) => {
      const result = parseCancelForm(
        fields({ cancel_kind: "partial", new_participants: newParticipants }),
        4,
      );
      expect(result).toMatchObject({
        ok: false,
        error: "הכמות החדשה צריכה להיות בין 1 ל־3.",
      });
    },
  );

  it("offers no valid partial cancellation for a single participant", () => {
    const form = fields({ cancel_kind: "partial", new_participants: "1" });
    expect(parseCancelForm(form, 1).ok).toBe(false);
  });

  it("requires choosing a kind", () => {
    expect(parseCancelForm(fields({}), 4).ok).toBe(false);
  });
});

describe("parseAttendanceForm", () => {
  it("clears a recorded attendance when blank", () => {
    expect(parseAttendanceForm(fields({ attended: "" }), 5)).toEqual({
      ok: true,
      value: { attended: null, absenceReasonId: null, absenceNote: "" },
    });
  });

  it("records the count, reason and note", () => {
    const result = parseAttendanceForm(
      fields({ attended: "3", absence_reason_id: "abc", absence_note: "חולה" }),
      5,
    );
    expect(result).toEqual({
      ok: true,
      value: { attended: 3, absenceReasonId: "abc", absenceNote: "חולה" },
    });
  });

  it.each(["-1", "6", "x"])("rejects attended %j of 5", (attended) => {
    expect(parseAttendanceForm(fields({ attended }), 5)).toEqual({
      ok: false,
      error: "מספר המגיעים צריך להיות בין 0 ל־5.",
    });
  });

  it.each(["0", "5"])("accepts attended %j of 5", (attended) => {
    expect(parseAttendanceForm(fields({ attended }), 5).ok).toBe(true);
  });

  it("rejects an over-long note", () => {
    const result = parseAttendanceForm(
      fields({ attended: "2", absence_note: "x".repeat(201) }),
      5,
    );
    expect(result.ok).toBe(false);
  });
});
