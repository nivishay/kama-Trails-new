import { describe, expect, it } from "vitest";
import {
  greetingForHour,
  hebrewDateInContext,
  hebrewLongDate,
  hebrewMonthName,
  hebrewShortDate,
  hebrewWeekday,
} from "./hebrew-dates";

describe("hebrew dates", () => {
  it("formats a short date", () => {
    expect(hebrewShortDate("2027-07-15")).toBe("15 ביולי");
  });

  it("formats a long date", () => {
    expect(hebrewLongDate("2027-07-15")).toBe("15 ביולי 2027");
  });

  it("does not pad the day", () => {
    expect(hebrewShortDate("2027-03-05")).toBe("5 במרץ");
  });

  it("names the weekday, Sunday first", () => {
    expect(hebrewWeekday("2027-07-15")).toBe("חמישי");
    expect(hebrewWeekday("2027-07-18")).toBe("ראשון");
    expect(hebrewWeekday("2027-07-17")).toBe("שבת");
  });

  it("names the months", () => {
    expect(hebrewMonthName(1)).toBe("ינואר");
    expect(hebrewMonthName(12)).toBe("דצמבר");
  });

  it("rejects an invalid month", () => {
    expect(() => hebrewMonthName(13)).toThrow();
  });

  it("rejects a malformed date", () => {
    expect(() => hebrewShortDate("15/07/2027")).toThrow();
    expect(() => hebrewShortDate("2027-02-31")).toThrow();
  });
});

describe("greetingForHour", () => {
  it.each([
    [0, "בוקר טוב"],
    [11, "בוקר טוב"],
    [12, "צהריים טובים"],
    [17, "צהריים טובים"],
    [18, "ערב טוב"],
    [23, "ערב טוב"],
  ])("hour %i → %s", (hour, greeting) => {
    expect(greetingForHour(hour)).toBe(greeting);
  });
});

describe("hebrewDateInContext", () => {
  it("omits the year for the current year", () => {
    expect(hebrewDateInContext("2026-07-15", 2026)).toBe("15 ביולי");
  });

  it("adds the year for any other year", () => {
    expect(hebrewDateInContext("2027-02-23", 2026)).toBe("23 בפברואר 2027");
  });
});
