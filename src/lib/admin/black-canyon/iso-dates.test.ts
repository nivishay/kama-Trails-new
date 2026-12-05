import { describe, expect, it } from "vitest";
import {
  addDays,
  daysBetween,
  formatIsraelDayMonthTime,
  israelDateOfInstant,
  israelHour,
  israelTodayIso,
  parseIsoDate,
} from "./iso-dates";

describe("addDays", () => {
  it("adds and subtracts calendar days", () => {
    expect(addDays("2027-07-08", 7)).toBe("2027-07-15");
    expect(addDays("2027-07-08", -7)).toBe("2027-07-01");
  });

  it("crosses month and year boundaries", () => {
    expect(addDays("2027-12-30", 3)).toBe("2028-01-02");
    expect(addDays("2028-03-01", -1)).toBe("2028-02-29");
  });

  it("is not shifted by a daylight-saving change", () => {
    expect(addDays("2027-03-26", 3)).toBe("2027-03-29");
    expect(addDays("2027-10-29", 3)).toBe("2027-11-01");
  });
});

describe("daysBetween", () => {
  it("counts whole days in either direction", () => {
    expect(daysBetween("2027-07-01", "2027-07-08")).toBe(7);
    expect(daysBetween("2027-07-08", "2027-07-01")).toBe(-7);
  });
});

describe("parseIsoDate", () => {
  it("rejects impossible dates", () => {
    expect(() => parseIsoDate("2027-02-30")).toThrow(/Invalid ISO date/);
    expect(() => parseIsoDate("not-a-date")).toThrow(/Invalid ISO date/);
  });
});

describe("Israel time", () => {
  it("uses Israel's calendar date, not UTC's", () => {
    // 22:30 UTC on 7 July is already 01:30 on 8 July in Israel (UTC+3 in summer).
    const instant = new Date("2027-07-07T22:30:00Z");

    expect(israelTodayIso(instant)).toBe("2027-07-08");
    expect(israelHour(instant)).toBe(1);
  });

  it("uses winter time (UTC+2) in winter", () => {
    const instant = new Date("2027-01-15T22:30:00Z");

    expect(israelTodayIso(instant)).toBe("2027-01-16");
    expect(israelHour(instant)).toBe(0);
  });

  it("formats a log timestamp as d/M HH:mm in Israel time", () => {
    expect(formatIsraelDayMonthTime("2027-07-07T22:05:00Z")).toBe("8/7 01:05");
  });
});

describe("israelDateOfInstant", () => {
  it("gives the Israel date for a UTC instant that is already tomorrow in Israel", () => {
    expect(israelDateOfInstant("2026-12-04T23:19:00+00:00")).toBe("2026-12-05");
  });

  it("handles summer time (UTC+3)", () => {
    expect(israelDateOfInstant("2026-07-04T21:30:00Z")).toBe("2026-07-05");
  });

  it("keeps the same date during the Israeli day", () => {
    expect(israelDateOfInstant("2026-12-04T10:00:00Z")).toBe("2026-12-04");
  });

  it("throws on a malformed timestamp", () => {
    expect(() => israelDateOfInstant("not a time")).toThrow(
      "Invalid timestamp",
    );
  });
});
