import { describe, expect, it } from "vitest";
import {
  authorityDebts,
  customerDebt,
  customerOpenAmount,
  paidToAuthority,
} from "./debts";
import { TODAY, makeBooking, makePayment, makeReservation } from "./testing";
import {
  PAYMENT_KIND,
  RESERVATION_STATUS,
  type ReservationWithChildren,
} from "./types";

// Ported from Django test_services.py ("debts" section).

function debtReservation(overrides: Partial<ReservationWithChildren> = {}) {
  return { ...makeReservation(overrides), tour_date: TODAY };
}

describe("authorityDebts", () => {
  it("computes open debt from payments and refunds", () => {
    const reservation = debtReservation({
      amount_due: 2000,
      payments: [
        makePayment({ amount: 1500 }),
        makePayment({ amount: 500 }),
        makePayment({ amount: 300, kind: PAYMENT_KIND.REFUND }),
      ],
    });

    const debts = authorityDebts([reservation]);

    expect(debts.totalDue).toBe(2000);
    expect(debts.totalPaid).toBe(1700);
    expect(debts.totalOpen).toBe(300);
    expect(debts.rows[0].state).toEqual({ text: "שולם חלקית", tone: "amber" });
  });

  it("does not treat a reservation without an amount as zero debt", () => {
    const debts = authorityDebts([debtReservation({ amount_due: null })]);

    expect(debts.totalOpen).toBe(0);
    expect(debts.amountMissingCount).toBe(1);
    expect(debts.rows[0].state.text).toBe("סכום לא הוזן");
    expect(debts.rows[0].open).toBeNull();
  });

  it("lists a cancelled reservation with a payment for a refund check", () => {
    const reservation = debtReservation({
      status: RESERVATION_STATUS.CANCELLED_BY_AUTHORITY,
      payments: [makePayment({ amount: 400 })],
    });

    const debts = authorityDebts([reservation]);

    expect(debts.rows).toEqual([]);
    expect(debts.checkRefund).toHaveLength(1);
  });

  it("does not list a cancelled reservation nothing was paid on", () => {
    const debts = authorityDebts([
      debtReservation({ status: RESERVATION_STATUS.CANCELLED_BY_AUTHORITY }),
    ]);

    expect(debts.checkRefund).toEqual([]);
  });

  it("only lists confirmed reservations as debt rows", () => {
    const debts = authorityDebts([
      debtReservation({
        status: RESERVATION_STATUS.SUBMITTED,
        amount_due: 500,
      }),
      debtReservation({ status: RESERVATION_STATUS.REJECTED, amount_due: 500 }),
    ]);

    expect(debts.rows).toEqual([]);
  });

  it("marks a fully paid reservation as paid and an unpaid one as open", () => {
    const debts = authorityDebts([
      debtReservation({
        amount_due: 100,
        payments: [makePayment({ amount: 100 })],
      }),
      debtReservation({ amount_due: 100 }),
    ]);

    expect(debts.rows.map((row) => row.state)).toEqual([
      { text: "שולם", tone: "ok" },
      { text: "פתוח", tone: "red" },
    ]);
  });

  it("does not let an overpaid reservation offset another's debt", () => {
    const debts = authorityDebts([
      debtReservation({
        amount_due: 100,
        payments: [makePayment({ amount: 150 })],
      }),
      debtReservation({ amount_due: 200 }),
    ]);

    expect(debts.totalOpen).toBe(200);
  });

  it("excludes reservations without an amount from the due and paid totals", () => {
    const debts = authorityDebts([
      debtReservation({
        amount_due: 100,
        payments: [makePayment({ amount: 40 })],
      }),
      debtReservation({
        amount_due: null,
        payments: [makePayment({ amount: 999 })],
      }),
    ]);

    expect(debts.totalDue).toBe(100);
    expect(debts.totalPaid).toBe(40);
  });

  it("sorts rows by tour date", () => {
    const later = {
      ...debtReservation({ amount_due: 1 }),
      tour_date: "2027-08-01",
    };
    const earlier = {
      ...debtReservation({ amount_due: 2 }),
      tour_date: "2027-07-01",
    };

    const debts = authorityDebts([later, earlier]);

    expect(debts.rows.map((row) => row.reservation.tour_date)).toEqual([
      "2027-07-01",
      "2027-08-01",
    ]);
  });

  it("adds cents without floating-point drift", () => {
    const debts = authorityDebts([
      debtReservation({ amount_due: 0.1, payments: [] }),
      debtReservation({ amount_due: 0.2, payments: [] }),
    ]);

    expect(debts.totalDue).toBe(0.3);
  });
});

describe("paidToAuthority", () => {
  it("is zero with no payments", () => {
    expect(paidToAuthority([])).toBe(0);
  });
});

describe("customerOpenAmount", () => {
  it("is null when no price was recorded", () => {
    expect(
      customerOpenAmount({ price_total: null, amount_paid: 100 }),
    ).toBeNull();
  });

  it("is the price minus what was paid", () => {
    expect(customerOpenAmount({ price_total: 1000, amount_paid: 400 })).toBe(
      600,
    );
  });

  it("is never negative when overpaid", () => {
    expect(customerOpenAmount({ price_total: 500, amount_paid: 800 })).toBe(0);
  });
});

describe("customerDebt", () => {
  it("counts only active bookings", () => {
    const bookings = [
      makeBooking(4, "confirmed", { price_total: 1000, amount_paid: 400 }),
      makeBooking(2, "confirmed", { price_total: 500, amount_paid: 500 }),
      makeBooking(3, "inquiry", { price_total: 750 }),
      makeBooking(2, "cancelled", { price_total: 500 }),
      makeBooking(2, "confirmed"), // no price recorded
    ];

    expect(customerDebt(bookings)).toEqual({
      totalOpen: 600,
      openCount: 1,
      priceMissingCount: 1,
    });
  });

  it("is empty for no bookings", () => {
    expect(customerDebt([])).toEqual({
      totalOpen: 0,
      openCount: 0,
      priceMissingCount: 0,
    });
  });
});
