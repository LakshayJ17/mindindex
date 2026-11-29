import AuthForm from "@/components/auth/AuthForm";
import AuthShell from "@/components/auth/AuthShell";
import { safeRedirectPath } from "@/lib/constants";
import { isGoogleEnabled } from "@/lib/supabase/server";

// Crawlable but not indexed: the home page is the one to find in search.
export const metadata = { title: "Sign in", robots: { index: false, follow: true } };

const MODES = new Set(["signin", "signup", "reset"]);
const ERRORS = new Set(["link", "google", "busy"]);

export default async function LoginPage({ searchParams }) {
  const [{ next, mode, error }, google] = await Promise.all([searchParams, isGoogleEnabled()]);
  return (
    <AuthShell>
      <AuthForm
        initialMode={MODES.has(mode) ? mode : "signin"}
        next={safeRedirectPath(typeof next === "string" ? next : undefined)}
        error={ERRORS.has(error) ? error : null}
        google={google}
        captchaSiteKey={process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || null}
      />
    </AuthShell>
  );
}
