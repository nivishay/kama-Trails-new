import { describe, expect, it } from "vitest";
import {
  validateAttendedCount,
  validatePartialCancelCount,
  validatePhone,
} from "./validation";

// Ported from Django test_services.py (partial cancel / attendance validation tests).

describe("validatePartialCancelCount", () => {
  it("rejects a count equal to the current participants", () => {
    expect(validatePartialCancelCount(3, 3)).toBe(
      "הכמות החדשה צריכה להיות בין 1 ל־2.",
    );
  });

  it("rejects zero and negative counts", () => {
    expect(validatePartialCancelCount(3, 0)).not.toBeNull();
    expect(validatePartialCancelCount(3, -1)).not.toBeNull();
  });

  it("rejects fractions and NaN", () => {
    expect(validatePartialCancelCount(5, 2.5)).not.toBeNull();
    expect(validatePartialCancelCount(5, Number.NaN)).not.toBeNull();
  });

  it("accepts any count from 1 up to one less than the current", () => {
    expect(validatePartialCancelCount(3, 1)).toBeNull();
    expect(validatePartialCancelCount(3, 2)).toBeNull();
  });

  it("offers no valid partial cancellation for a single participant", () => {
    expect(validatePartialCancelCount(1, 1)).not.toBeNull();
  });
});

describe("validateAttendedCount", () => {
  it("rejects more attendees than participants", () => {
    expect(validateAttendedCount(3, 4)).toBe(
      "מספר המגיעים צריך להיות בין 0 ל־3.",
    );
  });

  it("rejects a negative count", () => {
    expect(validateAttendedCount(3, -1)).not.toBeNull();
  });

  it("accepts zero, and everyone", () => {
    expect(validateAttendedCount(3, 0)).toBeNull();
    expect(validateAttendedCount(3, 3)).toBeNull();
  });
});

describe("validatePhone", () => {
  it("rejects a number with fewer than 9 digits", () => {
    expect(validatePhone("12345678")).toBe("מספר הטלפון קצר מדי.");
    expect(validatePhone("")).toBe("מספר הטלפון קצר מדי.");
  });

  it("accepts a normalized Israeli number", () => {
    expect(validatePhone("+972500000101")).toBeNull();
  });

  it("accepts a nine-digit landline", () => {
    expect(validatePhone("+97241234567")).toBeNull();
  });
});
