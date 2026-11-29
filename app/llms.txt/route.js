import { llmsText } from "@/lib/seo";

// A plain summary for AI assistants (llmstxt.org). Built once at build time.
export const dynamic = "force-static";

export function GET() {
  return new Response(llmsText(), {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
