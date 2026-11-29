import { SITE_URL } from "@/lib/seo";

// Signed-in pages, invite links and the API stay out of search. The sign-in
// page stays crawlable so crawlers can see its noindex tag.
const PRIVATE = ["/api/", "/auth/", "/w/", "/chat", "/upload", "/workspaces", "/join", "/reset-password"];

// AI search and assistant crawlers are welcome: listing them by name makes
// that explicit for sites and tools that check.
const AI_CRAWLERS = [
  "GPTBot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "ClaudeBot",
  "Claude-SearchBot",
  "Claude-User",
  "PerplexityBot",
  "Perplexity-User",
  "Google-Extended",
  "Applebot-Extended",
  "Bingbot",
  "DuckAssistBot",
  "MistralAI-User",
  "meta-externalagent",
  "CCBot",
];

export default function robots() {
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow: PRIVATE },
      { userAgent: AI_CRAWLERS, allow: "/", disallow: PRIVATE },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
