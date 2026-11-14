import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  PARTIAL_REFUND_FEE_PERCENT,
  REGISTRATION_FEE_PERCENT,
} from "@/lib/admin/cancellation";

// The /cancellation-policy page renders this markdown verbatim. If the published percentages drift
// from the constants in computeCancellationCharge, a customer is refunded a different amount than
// the policy promises. This test is the guard that keeps the page copy and the refund math quoting
// the same numbers (pre-launch checklist / DECISIONS #31).
const POLICY = readFileSync(
  join(process.cwd(), "src/content/legal/cancellation-policy.md"),
  "utf8",
);

/** True when `percent` is quoted as "<percent>%", not as a substring of a larger number. */
function quotesPercent(markdown: string, percent: number): boolean {
  return new RegExp(`(?<![0-9])${percent}%`).test(markdown);
}

describe("cancellation-policy page copy matches the percentage constants", () => {
  it("quotes the 10% registration fee (5+ days tier)", () => {
    expect(quotesPercent(POLICY, REGISTRATION_FEE_PERCENT)).toBe(true);
  });

  it("quotes the 50% refund (72h–5 day tier)", () => {
    expect(quotesPercent(POLICY, PARTIAL_REFUND_FEE_PERCENT)).toBe(true);
  });

  it("states no refund under 72 hours", () => {
    expect(POLICY).toContain("72 שעות");
    expect(POLICY).toContain("לא יינתן החזר כספי");
  });
});
