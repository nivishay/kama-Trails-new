import { describe, expect, it } from "vitest";
import { fromAgorot, ils, sumShekels, toAgorot } from "./money";

describe("agorot", () => {
  it("converts to and from integer agorot", () => {
    expect(toAgorot(12.34)).toBe(1234);
    expect(fromAgorot(1234)).toBe(12.34);
  });

  it("rounds away floating-point noise", () => {
    expect(toAgorot(0.1 + 0.2)).toBe(30);
    expect(toAgorot(1.005 * 100)).toBe(10050);
  });
});

describe("sumShekels", () => {
  it("adds exactly", () => {
    expect(sumShekels([0.1, 0.2])).toBe(0.3);
  });

  it("is zero for an empty list", () => {
    expect(sumShekels([])).toBe(0);
  });
});

describe("ils", () => {
  it("shows whole shekels without decimals", () => {
    expect(ils(1500)).toBe("₪1,500");
    expect(ils(0)).toBe("₪0");
  });

  it("shows agorot when there are any", () => {
    expect(ils(1234.5)).toBe("₪1,234.50");
  });
});
