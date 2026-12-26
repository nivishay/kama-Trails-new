import { describe, expect, it } from "vitest";
import { BlackCanyonError, userMessage } from "./errors";

describe("userMessage", () => {
  it("passes through a Hebrew validation message from an RPC", () => {
    expect(
      userMessage(new BlackCanyonError("מספר הטלפון קצר מדי.", "23514")),
    ).toBe("מספר הטלפון קצר מדי.");
  });

  it("explains a duplicate instead of suggesting a retry that cannot succeed", () => {
    const duplicate = new BlackCanyonError(
      'duplicate key value violates unique constraint "bc_absence_reasons_name_key"',
      "23505",
    );

    expect(userMessage(duplicate)).toBe("הערך הזה כבר קיים. בחרו שם אחר.");
  });

  it("hides raw database text behind a generic message", () => {
    expect(
      userMessage(new BlackCanyonError("relation does not exist", "42P01")),
    ).toBe("אירעה שגיאה. נסו שוב.");
  });

  it("hides non-Black-Canyon errors", () => {
    expect(userMessage(new Error("network down"))).toBe(
      "אירעה שגיאה. נסו שוב.",
    );
  });
});
