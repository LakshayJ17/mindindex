import { SITE_URL } from "@/lib/seo";

// Only public pages belong here; everything else needs an account.
export default function sitemap() {
  return [
    { url: `${SITE_URL}/`, changeFrequency: "monthly", priority: 1 },
  ];
}
