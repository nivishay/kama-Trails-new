import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkContactRateLimit, resolveRedisRest } from "./rate-limit";

describe("resolveRedisRest", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("prefers the explicit UPSTASH_* names when set", () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://explicit.upstash.io");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "explicit-token");
    expect(resolveRedisRest()).toEqual({
      url: "https://explicit.upstash.io",
      token: "explicit-token",
    });
  });

  it("detects the Vercel integration's prefixed KV vars, using the write token not the read-only one", () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
    vi.stubEnv("KAMA_RATE_LIMTER_KV_REST_API_URL", "https://prefixed.upstash.io");
    vi.stubEnv("KAMA_RATE_LIMTER_KV_REST_API_TOKEN", "write-token");
    vi.stubEnv(
      "KAMA_RATE_LIMTER_KV_REST_API_READ_ONLY_TOKEN",
      "read-only-token",
    );
    const { url, token } = resolveRedisRest();
    expect(url).toBe("https://prefixed.upstash.io");
    expect(token).toBe("write-token");
  });
});

// With no Upstash env configured the limiter is null; the behaviour then depends on the deployment:
// allowed in local/preview (so dev isn't blocked) but blocked in production (so a missing config
// surfaces as a visibly broken form rather than a silently-off gate).
describe("checkContactRateLimit (no Upstash configured)", () => {
  beforeEach(() => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("allows the submission in local/preview (limiter disabled)", async () => {
    vi.stubEnv("VERCEL_ENV", "");
    await expect(checkContactRateLimit("1.2.3.4")).resolves.toBe(true);
  });

  it("fails closed (blocks) in production so the misconfiguration is visible", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    await expect(checkContactRateLimit("1.2.3.4")).resolves.toBe(false);
  });
});
