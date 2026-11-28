import { headers } from "next/headers";

// Used for links in emails and invites. Set NEXT_PUBLIC_SITE_URL in production;
// otherwise the request's host is used. Supabase only redirects to URLs on the
// project's allow list, so a spoofed Host header can't send auth links elsewhere.
export async function siteUrl() {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL.replace(/\/+$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? (host?.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}
