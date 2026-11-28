const isDev = process.env.NODE_ENV !== "production";

// The browser only talks to this app; Supabase and the AI providers are called
// from the server. The one outside origin is Cloudflare Turnstile, used when
// NEXT_PUBLIC_TURNSTILE_SITE_KEY is set. Next.js needs inline scripts and
// styles without nonces, and eval only in development for fast refresh.
const TURNSTILE = "https://challenges.cloudflare.com";

// Forms post to this site. Google sign-in redirects through Supabase to Google,
// which form-action also covers when JavaScript is off.
function originOf(url) {
  try {
    return new URL(url).origin;
  } catch {
    return "";
  }
}
const SUPABASE = originOf(process.env.NEXT_PUBLIC_SUPABASE_URL);
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' ${TURNSTILE}${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src 'self' ${TURNSTILE}`,
  `frame-src ${TURNSTILE}`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "object-src 'none'",
  `form-action 'self' ${SUPABASE} https://accounts.google.com`.trim(),
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), browsing-topics=()",
  },
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  // Load the PDF parser from node_modules at runtime instead of bundling it.
  serverExternalPackages: ["unpdf"],
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
