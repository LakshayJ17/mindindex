import { NextResponse } from "next/server";
import { safeRedirectPath } from "@/lib/constants";
import { createClient } from "@/lib/supabase/server";

// Google sign-in and links in confirmation and password reset emails land here
// with a PKCE `code`. The code only works in the browser that started the
// flow, so someone can't send you a link that signs you into their account.
export async function GET(request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const next = safeRedirectPath(url.searchParams.get("next"));
  const failure = url.searchParams.get("via") === "google" ? "google" : "link";

  let error = new Error("Missing auth code");
  if (code) {
    const supabase = await createClient();
    ({ error } = await supabase.auth.exchangeCodeForSession(code));
  }

  if (error) {
    return NextResponse.redirect(new URL(`/login?error=${failure}`, url.origin));
  }
  return NextResponse.redirect(new URL(next, url.origin));
}
