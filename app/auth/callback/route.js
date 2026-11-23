import { NextResponse } from "next/server";
import { safeRedirectPath } from "@/lib/constants";
import { createClient } from "@/lib/supabase/server";

const OTP_TYPES = new Set(["signup", "invite", "magiclink", "recovery", "email_change", "email"]);

// Google sign-in and links in confirmation and password reset emails land
// here, using either the PKCE `code` flow or a `token_hash`.
export async function GET(request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type");
  const next = safeRedirectPath(url.searchParams.get("next"));
  const failure = url.searchParams.get("via") === "google" ? "google" : "link";

  const supabase = await createClient();
  let error = new Error("Missing auth parameters");

  if (code) {
    ({ error } = await supabase.auth.exchangeCodeForSession(code));
  } else if (tokenHash && OTP_TYPES.has(type)) {
    ({ error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash }));
  }

  if (error) {
    return NextResponse.redirect(new URL(`/login?error=${failure}`, url.origin));
  }
  return NextResponse.redirect(new URL(next, url.origin));
}
