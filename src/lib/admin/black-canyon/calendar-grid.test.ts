import { describe, expect, it } from "vitest";
import {
  adjacentMonth,
  firstOfMonth,
  lastOfMonth,
  monthGrid,
  parseYearMonth,
} from "./calendar-grid";

describe("parseYearMonth", () => {
  it("accepts a valid month", () => {
    expect(parseYearMonth("2027", "7")).toEqual({ year: 2027, month: 7 });
  });

  it.each([
    ["2027", "0"],
    ["2027", "13"],
    ["1999", "5"],
    ["2101", "5"],
    ["abc", "5"],
    ["2027", "x"],
    ["2027", "7.5"],
    ["", ""],
  ])("rejects %s/%s", (year, month) => {
    expect(parseYearMonth(year, month)).toBeNull();
  });

  it("accepts the range boundaries", () => {
    expect(parseYearMonth("2000", "1")).not.toBeNull();
    expect(parseYearMonth("2100", "12")).not.toBeNull();
  });
});

describe("adjacentMonth", () => {
  it("moves within a year", () => {
    expect(adjacentMonth({ year: 2027, month: 7 }, 1)).toEqual({
      year: 2027,
      month: 8,
    });
    expect(adjacentMonth({ year: 2027, month: 7 }, -1)).toEqual({
      year: 2027,
      month: 6,
    });
  });

  it("wraps across the year boundary", () => {
    expect(adjacentMonth({ year: 2027, month: 12 }, 1)).toEqual({
      year: 2028,
      month: 1,
    });
    expect(adjacentMonth({ year: 2027, month: 1 }, -1)).toEqual({
      year: 2026,
      month: 12,
    });
  });
});

describe("month bounds", () => {
  it("finds the first and last day", () => {
    expect(firstOfMonth({ year: 2027, month: 2 })).toBe("2027-02-01");
    expect(lastOfMonth({ year: 2027, month: 2 })).toBe("2027-02-28");
    expect(lastOfMonth({ year: 2028, month: 2 })).toBe("2028-02-29");
    expect(lastOfMonth({ year: 2027, month: 12 })).toBe("2027-12-31");
  });
});

describe("monthGrid", () => {
  it("starts weeks on Sunday: July 2027 begins on a Thursday (4 blank cells)", () => {
    const grid = monthGrid({ year: 2027, month: 7 });

    expect(grid.leadingBlanks).toBe(4);
    expect(grid.days).toHaveLength(31);
    expect(grid.days[0]).toBe("2027-07-01");
    expect(grid.days[30]).toBe("2027-07-31");
  });

  it("has no blanks when the month starts on a Sunday", () => {
    // 1 August 2027 is a Sunday.
    expect(monthGrid({ year: 2027, month: 8 }).leadingBlanks).toBe(0);
  });

  it("has six blanks when the month starts on a Saturday", () => {
    // 1 May 2027 is a Saturday.
    expect(monthGrid({ year: 2027, month: 5 }).leadingBlanks).toBe(6);
  });

  it("handles a leap February", () => {
    expect(monthGrid({ year: 2028, month: 2 }).days).toHaveLength(29);
  });
});
