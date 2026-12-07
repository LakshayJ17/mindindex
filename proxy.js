import { NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { INVITE_COOKIE, WORKSPACE_COOKIE } from "@/lib/constants";
import { SESSION_COOKIE_OPTIONS, supabaseEnv } from "@/lib/supabase/config";

const PROTECTED_PATHS = ["/chat", "/upload", "/w", "/workspaces", "/join"];
const INVITE_PATH = /^\/join\/([0-9a-f]{64})$/;
const WORKSPACE_PATH = /^\/w\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(\/|$)/i;

function isProtected(pathname) {
  return PROTECTED_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

export async function proxy(request) {
  let response = NextResponse.next({ request });

  const env = supabaseEnv();
  if (!env) return response;

  const supabase = createServerClient(env.url, env.key, {
    cookieOptions: SESSION_COOKIE_OPTIONS,
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
        for (const [header, value] of Object.entries(headers ?? {})) {
          response.headers.set(header, value);
        }
      },
    },
  });

  // Verifies the JWT and refreshes an expiring session. Keep this before any
  // early return so refreshed cookies always reach the browser.
  const userId = await supabase.auth.getClaims().then(
    ({ data }) => data?.claims?.sub ?? null,
    () => null
  );

  const { pathname } = request.nextUrl;

  // The admin area answers everyone else exactly like a page that doesn't
  // exist: the same 404 page, headers and markup, and no sign-in redirect.
  // "/_404" matches no route, so it renders the ordinary not-found page.
  const adminArea = pathname === "/admin" || pathname.startsWith("/admin/");
  if (adminArea && !(await isAdmin(supabase, userId))) {
    return NextResponse.rewrite(new URL("/_404", request.url));
  }
  if (!userId && isProtected(pathname)) return signInRedirect(request);
  if (userId && pathname === "/login") return NextResponse.redirect(new URL("/chat", request.url));

  if (userId) rememberWorkspace(request, response);
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon.svg|robots.txt|sitemap.xml|llms.txt|manifest.webmanifest|opengraph-image|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};

async function isAdmin(supabase, userId) {
  if (!userId) return false;
  const { data, error } = await supabase.rpc("is_platform_admin");
  return !error && data === true;
}

function privateCookie(maxAge) {
  return { path: "/", httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge };
}

function signInRedirect(request) {
  const { pathname, search } = request.nextUrl;
  const login = new URL("/login", request.url);
  const invite = INVITE_PATH.exec(pathname)?.[1];
  // Keep invite tokens out of the sign-in URL and the links in confirmation
  // emails: park the token in a short-lived cookie that /join reads after sign-in.
  login.searchParams.set("next", invite ? "/join" : `${pathname}${search}`);
  const redirect = NextResponse.redirect(login);
  if (invite) redirect.cookies.set(INVITE_COOKIE, invite, privateCookie(60 * 60));
  return redirect;
}

// Remember the last workspace opened, but only for navigation within the site:
// a link from another site mustn't decide where your next upload goes. Pages
// still check membership before using it.
function rememberWorkspace(request, response) {
  const site = request.headers.get("sec-fetch-site");
  if (site !== "same-origin" && site !== "none") return;
  const workspace = WORKSPACE_PATH.exec(request.nextUrl.pathname)?.[1];
  if (workspace && request.cookies.get(WORKSPACE_COOKIE)?.value !== workspace) {
    response.cookies.set(WORKSPACE_COOKIE, workspace.toLowerCase(), privateCookie(60 * 60 * 24 * 365));
  }
}
