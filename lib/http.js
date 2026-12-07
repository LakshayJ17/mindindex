import { NextResponse } from "next/server";
import { createClient, getUser } from "@/lib/supabase/server";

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

// A refusal with a message written for people. Route steps throw it, and the
// route's one catch turns it into a response with errorResponse.
export class Refused extends Error {
  constructor(message, status, headers) {
    super(message);
    this.status = status;
    this.headers = headers;
  }
}

// Database functions raise P0001 with a message meant for people.
export function refusedOr(error, status) {
  return error.code === "P0001" ? new Refused(error.message, status) : error;
}

export function errorResponse(err, label, message) {
  if (err instanceof Refused) return jsonError(err.message, err.status, err.headers);
  console.error(label, err);
  return jsonError(message, 500);
}

// The start of every API route: same site, signed in, and within the rate limit.
export async function caller(req, { action, signIn = "Please sign in.", limit, windowMs = 60_000 }) {
  if (!isSameOrigin(req)) throw new Refused("Cross-site requests are not allowed.", 403);
  const supabase = await createClient();
  const user = await getUser(supabase);
  if (!user) throw new Refused(signIn, 401);
  const allowed = rateLimit(`${action}:${user.id}`, { limit, windowMs });
  if (!allowed.ok) {
    throw new Refused("You're going a little fast. Please wait a moment and try again.", 429, {
      "Retry-After": String(allowed.retryAfter),
    });
  }
  return { supabase, user };
}
