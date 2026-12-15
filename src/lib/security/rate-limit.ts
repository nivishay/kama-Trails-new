import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { isProductionDeployment } from "@/lib/env/deployment";

// Serverless has no shared memory, so a naive in-process counter can't rate-limit across lambdas
// (DECISIONS #51). Upstash gives a shared sliding window. When it isn't configured the limiter is
// disabled in local/preview so dev isn't blocked — but on a production deployment a missing config
// means the gate is silently off, so we fail CLOSED (see checkContactRateLimit). Production MUST set
// the Upstash env.

const CONTACT_MAX_PER_WINDOW = 5;
const CONTACT_WINDOW = "1 h";

let cachedLimiter: Ratelimit | null | undefined;

/** First non-empty value among the given env vars, or undefined. */
function readEnv(...names: string[]): string | undefined {
  for (const name of names) {
    const value = process.env[name];
    if (value) return value;
  }
  return undefined;
}

const KV_URL_SUFFIX = "KV_REST_API_URL";

/**
 * Resolve the Upstash REST credentials. Accepts, in order:
 *  1. the explicit `UPSTASH_REDIS_REST_URL` / `_TOKEN` names (manual setup);
 *  2. the vars the Vercel Upstash integration injects — `<PREFIX>KV_REST_API_URL` +
 *     `<PREFIX>KV_REST_API_TOKEN`, where PREFIX is the connection name (possibly empty).
 * Prefix-agnostic so a reconnect under a different connection name keeps working. Uses the
 * write token (`…_TOKEN`), never the read-only one — the limiter increments counters.
 * Exported for unit testing.
 */
export function resolveRedisRest(): { url?: string; token?: string } {
  const explicitUrl = readEnv("UPSTASH_REDIS_REST_URL");
  const explicitToken = readEnv("UPSTASH_REDIS_REST_TOKEN");
  if (explicitUrl && explicitToken) return { url: explicitUrl, token: explicitToken };

  const urlKey = Object.keys(process.env).find(
    (key) => key.endsWith(KV_URL_SUFFIX) && process.env[key],
  );
  if (!urlKey) return {};
  const prefix = urlKey.slice(0, urlKey.length - KV_URL_SUFFIX.length);
  return { url: process.env[urlKey], token: readEnv(`${prefix}KV_REST_API_TOKEN`) };
}

function getContactLimiter(): Ratelimit | null {
  if (cachedLimiter !== undefined) return cachedLimiter;

  const { url, token } = resolveRedisRest();
  if (!url || !token) {
    console.warn(
      "[rate-limit] Upstash not configured — contact rate limiting disabled (dev only).",
    );
    cachedLimiter = null;
    return null;
  }

  cachedLimiter = new Ratelimit({
    redis: new Redis({ url, token }),
    limiter: Ratelimit.slidingWindow(CONTACT_MAX_PER_WINDOW, CONTACT_WINDOW),
    prefix: "ratelimit:contact",
  });
  return cachedLimiter;
}

/**
 * True if the contact submission is allowed, false if rate-limited. Two failure modes, handled
 * differently on purpose: a *missing config* on a production deployment means the gate is entirely
 * off, so we fail CLOSED (block) to surface the misconfiguration; a transient *runtime* Upstash
 * error fails OPEN so an outage never blocks a genuine lead (capture-always, #50). In local/preview
 * a missing config simply disables the limiter so dev isn't blocked.
 */
export async function checkContactRateLimit(
  identifier: string,
): Promise<boolean> {
  const limiter = getContactLimiter();
  if (!limiter) return !isProductionDeployment();

  try {
    const { success } = await limiter.limit(identifier);
    return success;
  } catch (error) {
    console.error("[rate-limit] check failed, allowing:", error);
    return true;
  }
}
