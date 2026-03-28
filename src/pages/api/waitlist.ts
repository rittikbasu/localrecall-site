export const prerender = false;

import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

const JSON_HEADERS = { "Content-Type": "application/json" };
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PB_URL = import.meta.env.POCKETBASE_URL?.replace(/\/+$/, "");
const PB_AUTH_TOKEN = import.meta.env.POCKETBASE_AUTH_TOKEN;
const PB_COLLECTION_NAME = import.meta.env.POCKETBASE_COLLECTION;
const RATE_LIMIT_PREFIX = "localrecall:rl";
const WAITLIST_RATE_LIMIT_NAMESPACE = "waitlist_submit";
const WAITLIST_RATE_LIMIT_LIMIT = 2;
const WAITLIST_RATE_LIMIT_WINDOW = "24 h";
const REDIS_URL = import.meta.env.UPSTASH_REDIS_REST_URL;
const REDIS_TOKEN = import.meta.env.UPSTASH_REDIS_REST_TOKEN;

const ratelimit = createRateLimit();

function jsonResponse(body: Record<string, unknown>, status = 200, headers?: HeadersInit) {
  return new Response(JSON.stringify(body), {
    status,
    headers: headers ? { ...JSON_HEADERS, ...headers } : JSON_HEADERS,
  });
}

function createRateLimit() {
  if (!REDIS_URL || !REDIS_TOKEN) {
    return null;
  }

  return new Ratelimit({
    redis: new Redis({
      url: REDIS_URL,
      token: REDIS_TOKEN,
    }),
    limiter: Ratelimit.slidingWindow(WAITLIST_RATE_LIMIT_LIMIT, WAITLIST_RATE_LIMIT_WINDOW),
    ephemeralCache: import.meta.env.DEV ? false : undefined,
    prefix: RATE_LIMIT_PREFIX,
  });
}

function hasPartialRedisConfig() {
  return Boolean(REDIS_URL) !== Boolean(REDIS_TOKEN);
}

function getClientIp(request: Request) {
  const forwardedFor = request.headers.get("x-forwarded-for");
  if (forwardedFor) {
    return forwardedFor.split(",")[0]?.trim();
  }

  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

async function getEmailHash(email: string) {
  const encoded = new TextEncoder().encode(email);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", encoded);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function getIpRateLimitIdentifier(request: Request) {
  return `${WAITLIST_RATE_LIMIT_NAMESPACE}:ip:${getClientIp(request)}`;
}

async function getEmailRateLimitIdentifier(email: string) {
  return `${WAITLIST_RATE_LIMIT_NAMESPACE}:email:${await getEmailHash(email)}`;
}

function getRateLimitHeaders(remaining: number, reset: number) {
  const retryAfter = Math.max(1, Math.ceil((reset - Date.now()) / 1000));

  return {
    "Retry-After": String(retryAfter),
    "X-RateLimit-Limit": String(WAITLIST_RATE_LIMIT_LIMIT),
    "X-RateLimit-Remaining": String(Math.max(0, remaining)),
    "X-RateLimit-Reset": String(reset),
  };
}

function isDuplicateRecordError(status: number, data: unknown) {
  if (status !== 400 || !data) {
    return false;
  }

  const fieldCode =
    typeof data === "object" &&
    data !== null &&
    "data" in data &&
    typeof data.data === "object" &&
    data.data !== null &&
    "email" in data.data &&
    typeof data.data.email === "object" &&
    data.data.email !== null &&
    "code" in data.data.email &&
    typeof data.data.email.code === "string"
      ? data.data.email.code
      : null;

  if (fieldCode === "validation_not_unique") {
    return true;
  }

  const serialized = JSON.stringify(data).toLowerCase();
  return serialized.includes("validation_not_unique");
}

function getRateLimitFailure(response: { remaining: number; reset: number; success: boolean }) {
  if (response.success) {
    return null;
  }

  return {
    remaining: response.remaining,
    reset: response.reset,
  };
}

export async function POST({ request }: { request: Request }) {
  try {
    const body = await request.json().catch(() => null);
    const rawEmail = typeof body?.email === "string" ? body.email : "";
    const email = rawEmail.trim().toLowerCase();

    if (!email || !EMAIL_REGEX.test(email)) {
      return jsonResponse({ error: "Invalid email" }, 400);
    }

    if (hasPartialRedisConfig()) {
      return jsonResponse({ error: "Server misconfigured" }, 500);
    }

    if (!PB_URL || !PB_COLLECTION_NAME) {
      return jsonResponse({ error: "Server misconfigured" }, 500);
    }

    if (ratelimit) {
      const ipLimit = await ratelimit.limit(getIpRateLimitIdentifier(request));
      const ipFailure = getRateLimitFailure(ipLimit);

      if (ipFailure) {
        return jsonResponse(
          { error: "Too many requests" },
          429,
          getRateLimitHeaders(ipFailure.remaining, ipFailure.reset),
        );
      }

      const emailLimit = await ratelimit.limit(await getEmailRateLimitIdentifier(email));
      const emailFailure = getRateLimitFailure(emailLimit);

      if (emailFailure) {
        return jsonResponse(
          { error: "Too many requests" },
          429,
          getRateLimitHeaders(emailFailure.remaining, emailFailure.reset),
        );
      }
    }

    const headers: HeadersInit = { "Content-Type": "application/json" };
    if (PB_AUTH_TOKEN) {
      headers.Authorization = PB_AUTH_TOKEN;
    }

    const pbResponse = await fetch(`${PB_URL}/api/collections/${PB_COLLECTION_NAME}/records`, {
      method: "POST",
      headers,
      body: JSON.stringify({ email }),
      signal: AbortSignal.timeout(5_000),
    });

    if (!pbResponse.ok) {
      const pbData = await pbResponse.json().catch(() => ({}));

      if (isDuplicateRecordError(pbResponse.status, pbData)) {
        return jsonResponse({ ok: true }, 200);
      }

      console.error("PocketBase waitlist write failed", {
        status: pbResponse.status,
        body: pbData,
      });

      return jsonResponse({ error: "Failed to save email" }, 502);
    }

    return jsonResponse({ ok: true }, 200);
  } catch (err) {
    console.error("Waitlist request failed", err);
    return jsonResponse({ error: "Internal server error" }, 500);
  }
}
