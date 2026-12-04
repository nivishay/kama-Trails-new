import { describe, expect, it } from "vitest";
import {
  displayIlPhone,
  normalizeIlPhone,
  phoneDigitCount,
  phoneSearchDigits,
} from "./phones";

// Ported from Django test_services.py ("phones" section).

describe("normalizeIlPhone", () => {
  it.each(["050-000-0101", "0500000101", "+972 50 000 0101", "972500000101"])(
    "normalizes %s",
    (raw) => {
      expect(normalizeIlPhone(raw)).toBe("+972500000101");
    },
  );

  it("normalizes a landline", () => {
    expect(normalizeIlPhone("04-123-4567")).toBe("+97241234567");
  });

  it("keeps a foreign number with its plus", () => {
    expect(normalizeIlPhone("+1 415 555 0100")).toBe("+14155550100");
  });

  it("keeps digits only for a non-Israeli number without a plus", () => {
    expect(normalizeIlPhone("415-555-0100")).toBe("4155550100");
  });

  it("returns an empty string for empty input", () => {
    expect(normalizeIlPhone("")).toBe("");
  });
});

describe("displayIlPhone", () => {
  it("formats a mobile number", () => {
    expect(displayIlPhone("+972500000101")).toBe("050-000-0101");
  });

  it("formats a landline", () => {
    expect(displayIlPhone("+97241234567")).toBe("04-123-4567");
  });

  it("returns other formats unchanged", () => {
    expect(displayIlPhone("+14155550100")).toBe("+14155550100");
    expect(displayIlPhone("000")).toBe("000");
  });
});

describe("phoneSearchDigits", () => {
  it("drops the leading zero so 050… matches the stored +97250…", () => {
    expect(phoneSearchDigits("050-000")).toBe("50000");
  });

  it("finds a stored number from its last digits", () => {
    expect("+972500000101".includes(phoneSearchDigits("0101"))).toBe(true);
  });

  it("drops a leading 972", () => {
    expect(phoneSearchDigits("+972 50 000")).toBe("50000");
  });

  it("returns an empty string when there are no digits", () => {
    expect(phoneSearchDigits("דנה")).toBe("");
  });
});

describe("phoneDigitCount", () => {
  it("counts digits only", () => {
    expect(phoneDigitCount("+972500000101")).toBe(12);
  });
});
