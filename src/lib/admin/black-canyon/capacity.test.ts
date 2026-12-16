import { describe, expect, it } from "vitest";
import { approvedSeats, seatCounts, totalSeatCounts } from "./capacity";
import { makeBooking, makeChange, makeDay, makeReservation } from "./testing";
import {
  CHANGE_KIND,
  CHANGE_STATUS,
  PAYMENT_STATUS,
  RESERVATION_STATUS,
  SEAT_STATUS,
} from "./types";

// Ported from Django test_services.py ("capacity" section).

describe("seatCounts", () => {
  it("held unpaid booking counts as committed", () => {
    const day = makeDay({
      bookings: [
        makeBooking(6, SEAT_STATUS.HELD, {
          payment_status: PAYMENT_STATUS.UNPAID,
        }),
      ],
    });

    const counts = seatCounts(day);

    expect(counts.committed).toBe(6);
    expect(counts.committedUnpaid).toBe(6);
  });

  it("inquiry does not count as committed", () => {
    const day = makeDay({ bookings: [makeBooking(5, SEAT_STATUS.INQUIRY)] });

    expect(seatCounts(day).committed).toBe(0);
  });

  it("cancelled booking does not count as committed", () => {
    const day = makeDay({ bookings: [makeBooking(5, SEAT_STATUS.CANCELLED)] });

    expect(seatCounts(day).committed).toBe(0);
  });

  it("paid bookings are committed but not unpaid", () => {
    const day = makeDay({
      bookings: [
        makeBooking(3, SEAT_STATUS.CONFIRMED, {
          payment_status: PAYMENT_STATUS.PAID,
        }),
      ],
    });

    expect(seatCounts(day)).toMatchObject({ committed: 3, committedUnpaid: 0 });
  });

  it("multiple tours are counted against the day's reservations", () => {
    const day = makeDay({ seats: 20, bookings: [makeBooking(8)] });
    day.tours.push({ id: "tour-2", bookings: [makeBooking(5)] });

    const counts = seatCounts(day);

    expect(counts.committed).toBe(13);
    expect(counts.balance).toBe(7);
  });

  it("a supplement adds to the day total", () => {
    const day = makeDay({ seats: 20 });
    day.reservations.push(
      makeReservation({
        kind: "supplement",
        seats_requested: 6,
        seats_approved: 6,
      }),
    );

    expect(seatCounts(day).approved).toBe(26);
  });

  it("has a negative balance when committed exceeds approved", () => {
    const day = makeDay({ seats: 10, bookings: [makeBooking(12)] });

    expect(seatCounts(day).balance).toBe(-2);
  });

  it("has no seats at all on a day without reservations", () => {
    expect(seatCounts(makeDay({ seats: 0 }))).toEqual({
      approved: 0,
      committed: 0,
      committedUnpaid: 0,
      balance: 0,
    });
  });
});

describe("approvedSeats", () => {
  it("submitted reservation adds no seats", () => {
    const reservation = makeReservation({
      status: RESERVATION_STATUS.SUBMITTED,
      seats_approved: null,
    });

    expect(approvedSeats(reservation)).toBe(0);
  });

  it("requested cancel change keeps seats", () => {
    const reservation = makeReservation({
      changes: [
        makeChange({
          kind: CHANGE_KIND.CANCEL,
          status: CHANGE_STATUS.REQUESTED,
        }),
      ],
    });

    expect(approvedSeats(reservation)).toBe(20);
  });

  it("approved reduce change lowers seats", () => {
    const reservation = makeReservation({
      changes: [
        makeChange({
          kind: CHANGE_KIND.REDUCE,
          seats_delta: -4,
          status: CHANGE_STATUS.APPROVED,
        }),
      ],
    });

    expect(approvedSeats(reservation)).toBe(16);
  });

  it("approved increase change raises seats", () => {
    const reservation = makeReservation({
      changes: [
        makeChange({
          kind: CHANGE_KIND.INCREASE,
          seats_delta: 3,
          status: CHANGE_STATUS.APPROVED,
        }),
      ],
    });

    expect(approvedSeats(reservation)).toBe(23);
  });

  it("approved cancel change zeroes the reservation", () => {
    const reservation = makeReservation({
      changes: [
        makeChange({
          kind: CHANGE_KIND.CANCEL,
          status: CHANGE_STATUS.APPROVED,
        }),
      ],
    });

    expect(approvedSeats(reservation)).toBe(0);
  });

  it("ignores rejected changes", () => {
    const reservation = makeReservation({
      changes: [
        makeChange({
          kind: CHANGE_KIND.REDUCE,
          seats_delta: -10,
          status: CHANGE_STATUS.REJECTED,
        }),
      ],
    });

    expect(approvedSeats(reservation)).toBe(20);
  });

  it("never goes below zero", () => {
    const reservation = makeReservation({
      changes: [
        makeChange({
          kind: CHANGE_KIND.REDUCE,
          seats_delta: -99,
          status: CHANGE_STATUS.APPROVED,
        }),
      ],
    });

    expect(approvedSeats(reservation)).toBe(0);
  });

  it("is zero for an authority-cancelled reservation", () => {
    const reservation = makeReservation({
      status: RESERVATION_STATUS.CANCELLED_BY_AUTHORITY,
    });

    expect(approvedSeats(reservation)).toBe(0);
  });
});

describe("totalSeatCounts", () => {
  it("adds several days together", () => {
    const first = seatCounts(
      makeDay({ seats: 10, bookings: [makeBooking(4)] }),
    );
    const second = seatCounts(
      makeDay({ seats: 6, bookings: [makeBooking(8)] }),
    );

    expect(totalSeatCounts([first, second])).toMatchObject({
      approved: 16,
      committed: 12,
      balance: 4,
    });
  });

  it("is all zeros for no days", () => {
    expect(totalSeatCounts([])).toEqual({
      approved: 0,
      committed: 0,
      committedUnpaid: 0,
      balance: 0,
    });
  });
});
