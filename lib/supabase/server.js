import { cache } from "react";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { SESSION_COOKIE_OPTIONS, supabaseEnv } from "./config";

export { supabaseEnv };

export async function createClient() {
  const env = supabaseEnv();
  if (!env) {
    throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
  }
  const cookieStore = await cookies();

  return createServerClient(env.url, env.key, {
    cookieOptions: SESSION_COOKIE_OPTIONS,
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Server Components can't set cookies. The proxy refreshes the session instead.
        }
      },
    },
  });
}

/** Returns `{ id, email }` from a verified session JWT, or null. */
export async function getUser(supabase) {
  try {
    const { data, error } = await supabase.auth.getClaims();
    const claims = data?.claims;
    if (error || !claims?.sub) return null;
    return { id: claims.sub, email: claims.email ?? "" };
  } catch {
    return null;
  }
}

/** Whether Google sign-in is turned on in the Supabase project. Rechecked every 5 minutes. */
export async function isGoogleEnabled() {
  const env = supabaseEnv();
  if (!env) return false;
  try {
    const res = await fetch(`${env.url}/auth/v1/settings`, {
      headers: { apikey: env.key },
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return false;
    const settings = await res.json();
    return settings?.external?.google === true;
  } catch {
    return false;
  }
}

// Cached per request, so layouts and pages share one client and one JWT check.
export const getSession = cache(async () => {
  if (!supabaseEnv()) {
    console.error("Supabase is not configured. See .env.example.");
    return { supabase: null, user: null };
  }
  // No try/catch here: cookies() signals dynamic rendering by throwing.
  const supabase = await createClient();
  return { supabase, user: await getUser(supabase) };
});
