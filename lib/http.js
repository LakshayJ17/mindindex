import { NextResponse } from "next/server";

export function jsonError(message, status, headers) {
  return NextResponse.json({ success: false, message }, { status, headers });
}

// Browsers always send Origin on cross-origin POST/DELETE. Requests without
// one come from non-browser clients, which still need a valid session.
export function isSameOrigin(req) {
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return false;
  const origin = req.headers.get("origin");
  if (!origin) return true;
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

// In-memory fixed window, so limits are per instance on serverless hosting.
// Back this with Redis if they need to be exact.
const buckets = new Map();

export function rateLimit(key, { limit, windowMs }) {
  const now = Date.now();

  if (buckets.size > 10_000) {
    for (const [k, bucket] of buckets) if (bucket.reset <= now) buckets.delete(k);
  }

  const bucket = buckets.get(key);
  if (!bucket || bucket.reset <= now) {
    buckets.set(key, { count: 1, reset: now + windowMs });
    return { ok: true };
  }
  if (bucket.count >= limit) {
    return { ok: false, retryAfter: Math.ceil((bucket.reset - now) / 1000) };
  }
  bucket.count += 1;
  return { ok: true };
}

// Vercel sets x-forwarded-for itself, so the first entry is the real client.
export function clientIp(headers) {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || headers.get("x-real-ip") || "unknown";
}

export function tooManyRequests(retryAfter) {
  return jsonError(
    "You're going a little fast. Please wait a moment and try again.",
    429,
    { "Retry-After": String(retryAfter) }
  );
}
