import { describe, expect, it } from "vitest";
import { FLAG, attentionItem, statusLabel, summarizeDay } from "./attention";
import {
  DEFAULT_RULES,
  TODAY,
  makeBooking,
  makeChange,
  makeDay,
} from "./testing";
import { addDays } from "./iso-dates";
import { CHANGE_KIND, CHANGE_STATUS, RESERVATION_STATUS } from "./types";

// Ported from Django test_services.py ("deadlines and flags" / "attendance" / shortfall tests).

describe("shortfall", () => {
  it("flags a shortfall when committed exceeds approved", () => {
    const day = makeDay({ offset: 20, seats: 10, bookings: [makeBooking(12)] });

    const summary = summarizeDay(day, TODAY, DEFAULT_RULES);

    expect(summary.balance).toBe(-2);
    expect(summary.flags).toContain(FLAG.SHORTFALL);
    expect(statusLabel(summary, TODAY)).toEqual({
      text: "חסרים 2",
      tone: "red",
    });
    expect(attentionItem(summary, TODAY).title).toBe("חסרים 2 מקומות ברשות");
  });
});

describe("authority cancellation", () => {
  it("zeroes seats and raises the cancelled-by-authority flag", () => {
    const day = makeDay({
      offset: 20,
      seats: 24,
      status: RESERVATION_STATUS.CANCELLED_BY_AUTHORITY,
      bookings: [makeBooking(5)],
    });

    const summary = summarizeDay(day, TODAY, DEFAULT_RULES);

    expect(summary.approved).toBe(0);
    expect(summary.balance).toBe(-5);
    expect(summary.flags).toContain(FLAG.CANCELLED_BY_AUTHORITY);
    expect(attentionItem(summary, TODAY).title).toBe("הרשות ביטלה את התיאום");
    expect(statusLabel(summary, TODAY)).toEqual({
      text: "בוטל ברשות",
      tone: "red",
    });
  });
});

describe("cancellation deadline", () => {
  it("flags deadline-near only while there are free seats", () => {
    const day = makeDay({ offset: 7, seats: 20, bookings: [makeBooking(10)] }); // deadline = today

    const summary = summarizeDay(day, TODAY, DEFAULT_RULES);

    expect(summary.cancellationDeadline).toBe(TODAY);
    expect(summary.flags).toContain(FLAG.DEADLINE_NEAR);
    expect(statusLabel(summary, TODAY)).toEqual({
      text: "ביטול עד היום",
      tone: "amber",
    });
    expect(attentionItem(summary, TODAY)).toMatchObject({
      title: "10 מקומות פנויים אצלך",
      badge: { text: "מועד הביטול: היום", tone: "amber" },
    });
  });

  it("does not flag deadline-near when the day is full", () => {
    const fullDay = makeDay({
      offset: 8,
      seats: 10,
      bookings: [makeBooking(10)],
    });

    const summary = summarizeDay(fullDay, TODAY, DEFAULT_RULES);

    expect(summary.flags).not.toContain(FLAG.DEADLINE_NEAR);
    expect(statusLabel(summary, TODAY)).toEqual({ text: "מלא", tone: "ok" });
  });

  it("shows a short Hebrew date when the deadline is not today", () => {
    const day = makeDay({ offset: 8, seats: 20, bookings: [makeBooking(10)] }); // deadline tomorrow

    const summary = summarizeDay(day, TODAY, DEFAULT_RULES);

    expect(statusLabel(summary, TODAY)).toEqual({
      text: "ביטול עד 9 ביולי",
      tone: "amber",
    });
    expect(attentionItem(summary, TODAY).badge.text).toBe(
      "מועד הביטול: 9 ביולי",
    );
  });

  it("is not near when the deadline is further out than the warning window", () => {
    const day = makeDay({ offset: 12, seats: 20, bookings: [makeBooking(10)] });

    expect(summarizeDay(day, TODAY, DEFAULT_RULES).flags).not.toContain(
      FLAG.DEADLINE_NEAR,
    );
  });

  it("is not near once the deadline has passed", () => {
    const day = makeDay({ offset: 5, seats: 20, bookings: [makeBooking(10)] }); // deadline 2 days ago

    expect(summarizeDay(day, TODAY, DEFAULT_RULES).flags).not.toContain(
      FLAG.DEADLINE_NEAR,
    );
  });

  it("takes the number of cancellation days from the business rules", () => {
    const rules = { ...DEFAULT_RULES, cancellation_days_before: 3 };
    const day = makeDay({ offset: 10 });

    expect(summarizeDay(day, TODAY, rules).cancellationDeadline).toBe(
      addDays(TODAY, 7),
    );
  });
});

describe("awaiting confirmation", () => {
  it("is shown but does not need attention", () => {
    const day = makeDay({ offset: 20, status: RESERVATION_STATUS.SUBMITTED });

    const summary = summarizeDay(day, TODAY, DEFAULT_RULES);

    expect(summary.flags).toContain(FLAG.AWAITING_CONFIRMATION);
    expect(summary.needsAttention).toBe(false);
    expect(statusLabel(summary, TODAY)).toEqual({
      text: "ממתין לאישור",
      tone: "grey",
    });
  });
});

describe("attendance", () => {
  it("flags missing attendance on a past day until every active booking has it", () => {
    const attended = makeBooking(5, "confirmed", { attended_count: 5 });
    const missing = makeBooking(4);
    const day = makeDay({
      offset: -3,
      seats: 20,
      bookings: [attended, missing],
    });

    const before = summarizeDay(day, TODAY, DEFAULT_RULES);
    expect(before.flags).toContain(FLAG.ATTENDANCE_MISSING);
    expect(before.isPast).toBe(true);
    expect(statusLabel(before, TODAY)).toEqual({
      text: "חסרה נוכחות",
      tone: "grey",
    });
    expect(attentionItem(before, TODAY).title).toBe("לא נרשמה נוכחות");

    missing.attended_count = 2;
    const after = summarizeDay(day, TODAY, DEFAULT_RULES);
    expect(after.flags).not.toContain(FLAG.ATTENDANCE_MISSING);
    expect(statusLabel(after, TODAY)).toEqual({ text: "הסתיים", tone: "grey" });
  });

  it("ignores cancelled and inquiry bookings when checking attendance", () => {
    const day = makeDay({
      offset: -3,
      bookings: [makeBooking(2, "cancelled"), makeBooking(2, "inquiry")],
    });

    expect(summarizeDay(day, TODAY, DEFAULT_RULES).flags).not.toContain(
      FLAG.ATTENDANCE_MISSING,
    );
  });

  it("raises no future-looking flags on a past day", () => {
    const day = makeDay({
      offset: -3,
      seats: 10,
      bookings: [makeBooking(12, "confirmed", { attended_count: 12 })],
    });

    expect(summarizeDay(day, TODAY, DEFAULT_RULES).flags).toEqual([]);
  });
});

describe("today is not past", () => {
  it("treats a tour today as upcoming", () => {
    const summary = summarizeDay(makeDay({ offset: 0 }), TODAY, DEFAULT_RULES);

    expect(summary.isPast).toBe(false);
  });
});

describe("fillPercent", () => {
  it("is the committed share of approved seats", () => {
    const summary = summarizeDay(
      makeDay({ seats: 20, bookings: [makeBooking(5)] }),
      TODAY,
      DEFAULT_RULES,
    );

    expect(summary.fillPercent).toBe(25);
  });

  it("is 0 when nothing is approved", () => {
    const summary = summarizeDay(
      makeDay({ seats: 0, bookings: [makeBooking(5)] }),
      TODAY,
      DEFAULT_RULES,
    );

    expect(summary.fillPercent).toBe(0);
  });

  it("is capped at 100 on a shortfall", () => {
    const summary = summarizeDay(
      makeDay({ seats: 10, bookings: [makeBooking(30)] }),
      TODAY,
      DEFAULT_RULES,
    );

    expect(summary.fillPercent).toBe(100);
  });
});

describe("statusLabel", () => {
  it("shows no pill for a day with free seats and nothing to check", () => {
    const day = makeDay({ offset: 30, seats: 20, bookings: [makeBooking(5)] });

    expect(statusLabel(summarizeDay(day, TODAY, DEFAULT_RULES), TODAY)).toEqual(
      {
        text: "",
        tone: "",
      },
    );
  });

  it("lets an approved authority change bring a shortfall", () => {
    const day = makeDay({ offset: 30, seats: 10, bookings: [makeBooking(10)] });
    day.reservations[0].changes.push(
      makeChange({
        kind: CHANGE_KIND.REDUCE,
        seats_delta: -3,
        status: CHANGE_STATUS.APPROVED,
      }),
    );

    expect(
      statusLabel(summarizeDay(day, TODAY, DEFAULT_RULES), TODAY).text,
    ).toBe("חסרים 3");
  });
});
