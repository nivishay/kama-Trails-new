import { describe, expect, it } from "vitest";
import {
  parseChangeForm,
  parsePaymentForm,
  parseReservationEditForm,
} from "./form-parsing-authority";
import {
  parseBusinessRulesForm,
  parseReasonName,
} from "./form-parsing-settings";
import {
  MAX_AMOUNT_SHEKELS,
  amountField,
  type FormFields,
} from "./form-fields";
import { moveReason, nextReasonOrder, selectableReasons } from "./settings";

function fields(values: Record<string, string>): FormFields {
  return { get: (name) => values[name] ?? null };
}

describe("parseReservationEditForm", () => {
  it("clears the amount when blank and keeps an explicit zero", () => {
    const blank = parseReservationEditForm(
      fields({ seats_requested: "5", amount_due: "" }),
    );
    const zero = parseReservationEditForm(
      fields({ seats_requested: "5", amount_due: "0" }),
    );
    expect(blank.ok && blank.value.amountDue).toBeNull();
    expect(zero.ok && zero.value.amountDue).toBe(0);
  });

  it.each(["0", "-1", "x", ""])("rejects seats %j", (seats) => {
    expect(
      parseReservationEditForm(fields({ seats_requested: seats })).ok,
    ).toBe(false);
  });

  it("rejects an over-long reference and a malformed amount", () => {
    expect(
      parseReservationEditForm(
        fields({ seats_requested: "5", reference: "x".repeat(61) }),
      ).ok,
    ).toBe(false);
    expect(
      parseReservationEditForm(
        fields({ seats_requested: "5", amount_due: "1e3" }),
      ).ok,
    ).toBe(false);
  });
});

describe("parseChangeForm", () => {
  it("makes a reduction negative and an increase positive whatever sign was typed", () => {
    const reduce = parseChangeForm(
      fields({ kind: "reduce", seats_delta: "3" }),
    );
    const reduceTyped = parseChangeForm(
      fields({ kind: "reduce", seats_delta: "-3" }),
    );
    const increase = parseChangeForm(
      fields({ kind: "increase", seats_delta: "-4" }),
    );
    expect(reduce.ok && reduce.value.seatsDelta).toBe(-3);
    expect(reduceTyped.ok && reduceTyped.value.seatsDelta).toBe(-3);
    expect(increase.ok && increase.value.seatsDelta).toBe(4);
  });

  it("ignores the count for a cancellation", () => {
    const result = parseChangeForm(fields({ kind: "cancel", seats_delta: "" }));
    expect(result).toEqual({
      ok: true,
      value: { kind: "cancel", seatsDelta: 0, reference: "" },
    });
  });

  it.each([
    [{ kind: "reduce", seats_delta: "0" }],
    [{ kind: "reduce", seats_delta: "" }],
    [{ kind: "reduce", seats_delta: "99999" }],
    [{ kind: "bogus", seats_delta: "1" }],
    [{ seats_delta: "1" }],
  ])("rejects %j", (values) => {
    expect(parseChangeForm(fields(values)).ok).toBe(false);
  });
});

describe("parsePaymentForm", () => {
  const valid = {
    amount: "1500",
    paid_on: "2027-07-08",
    kind: "payment",
    note: "",
  };

  it("accepts a payment and defaults the kind", () => {
    const result = parsePaymentForm(
      fields({
        amount: valid.amount,
        paid_on: valid.paid_on,
        note: valid.note,
      }),
    );
    expect(result).toEqual({
      ok: true,
      value: { amount: 1500, paidOn: "2027-07-08", kind: "payment", note: "" },
    });
  });

  it.each(["", "0", "0.5", "-5", "abc", "1000001", "12.345"])(
    "rejects amount %j",
    (amount) => {
      expect(parsePaymentForm(fields({ ...valid, amount })).ok).toBe(false);
    },
  );

  it("rejects a bad date, kind or note", () => {
    expect(
      parsePaymentForm(fields({ ...valid, paid_on: "2027-02-30" })).ok,
    ).toBe(false);
    expect(parsePaymentForm(fields({ ...valid, kind: "gift" })).ok).toBe(false);
    expect(
      parsePaymentForm(fields({ ...valid, note: "x".repeat(201) })).ok,
    ).toBe(false);
  });
});

describe("parseBusinessRulesForm", () => {
  const valid = {
    cancellation_days_before: "7",
    cancellation_cutoff_time: "",
    deadline_warning_days: "2",
    default_price_per_seat: "",
    customer_price_per_person: "",
    booking_retention_months: "",
  };

  it("maps blanks to null ('not set' / never anonymize)", () => {
    expect(parseBusinessRulesForm(fields(valid))).toEqual({
      ok: true,
      value: {
        cancellationDaysBefore: 7,
        cancellationCutoffTime: null,
        deadlineWarningDays: 2,
        defaultPricePerSeat: null,
        customerPricePerPerson: null,
        bookingRetentionMonths: null,
      },
    });
  });

  it("accepts a cutoff time, prices and a retention period", () => {
    const result = parseBusinessRulesForm(
      fields({
        ...valid,
        cancellation_cutoff_time: "14:30",
        default_price_per_seat: "100.50",
        customer_price_per_person: "250",
        booking_retention_months: "24",
      }),
    );
    expect(result).toMatchObject({
      ok: true,
      value: {
        cancellationCutoffTime: "14:30",
        defaultPricePerSeat: 100.5,
        customerPricePerPerson: 250,
        bookingRetentionMonths: 24,
      },
    });
  });

  it.each([
    ["cancellation_days_before", "-1"],
    ["cancellation_days_before", "366"],
    ["cancellation_days_before", ""],
    ["deadline_warning_days", "x"],
    ["cancellation_cutoff_time", "24:00"],
    ["cancellation_cutoff_time", "9:5"],
    ["default_price_per_seat", "-3"],
    ["default_price_per_seat", "100001"],
    ["customer_price_per_person", "1,5"],
    ["booking_retention_months", "0"],
    ["booking_retention_months", "121"],
    ["booking_retention_months", "1.5"],
  ])("rejects %s = %j", (name, value) => {
    expect(parseBusinessRulesForm(fields({ ...valid, [name]: value })).ok).toBe(
      false,
    );
  });
});

describe("parseReasonName", () => {
  it("trims, and rejects empty or over-long names", () => {
    expect(parseReasonName(fields({ name: "  מחלה  " }))).toEqual({
      ok: true,
      value: "מחלה",
    });
    expect(parseReasonName(fields({ name: "   " })).ok).toBe(false);
    expect(parseReasonName(fields({ name: "x".repeat(61) })).ok).toBe(false);
  });
});

const reasons = [
  { id: "a", name: "א", sort_order: 10, is_active: true },
  { id: "b", name: "ב", sort_order: 20, is_active: true },
  { id: "c", name: "ג", sort_order: 30, is_active: false },
];

describe("moveReason", () => {
  it("swaps with the neighbour and renumbers only what changed", () => {
    expect(moveReason(reasons, "b", "up")).toEqual([
      { id: "b", sort_order: 10 },
      { id: "a", sort_order: 20 },
    ]);
  });

  it("returns nothing at the ends or for an unknown id", () => {
    expect(moveReason(reasons, "a", "up")).toEqual([]);
    expect(moveReason(reasons, "c", "down")).toEqual([]);
    expect(moveReason(reasons, "zzz", "down")).toEqual([]);
  });

  it("untangles reasons that share the same sort order", () => {
    const tied = [
      { id: "a", name: "א", sort_order: 0, is_active: true },
      { id: "b", name: "ב", sort_order: 0, is_active: true },
    ];
    expect(moveReason(tied, "b", "up")).toEqual([
      { id: "b", sort_order: 10 },
      { id: "a", sort_order: 20 },
    ]);
  });
});

describe("nextReasonOrder / selectableReasons", () => {
  it("places a new reason after the last, even in an empty list", () => {
    expect(nextReasonOrder(reasons)).toBe(40);
    expect(nextReasonOrder([])).toBe(10);
  });

  it("offers active reasons plus the one already chosen, even if hidden", () => {
    expect(selectableReasons(reasons, null).map((r) => r.id)).toEqual([
      "a",
      "b",
    ]);
    expect(selectableReasons(reasons, "c").map((r) => r.id)).toEqual([
      "a",
      "b",
      "c",
    ]);
  });
});

describe("amountField upper bound", () => {
  it("rejects an amount above the maximum instead of failing in the database", () => {
    expect(amountField(fields({ amount_due: "100000000" }), "amount_due")).toBe(
      "invalid",
    );
  });

  it("accepts the maximum itself", () => {
    expect(
      amountField(
        fields({ amount_due: String(MAX_AMOUNT_SHEKELS) }),
        "amount_due",
      ),
    ).toBe(MAX_AMOUNT_SHEKELS);
  });
});
