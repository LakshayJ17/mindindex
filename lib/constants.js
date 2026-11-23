// Imported by client components: no server-only imports.

// Vercel rejects request bodies over 4.5 MB before they reach the route.
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

export const ACCEPTED_EXTENSIONS = [".pdf", ".docx", ".pptx", ".txt", ".md", ".mdx"];
export const ACCEPT_ATTRIBUTE = ACCEPTED_EXTENSIONS.join(",");
export const FORMAT_LABELS = ["PDF", "DOCX", "PPTX", "TXT", "MD"];

export const MAX_QUERY_CHARS = 2000;

export const DEFAULT_PROJECT = "default";
export const PROJECT_MAX_LENGTH = 40;
export const PROJECT_COOKIE = "mindindex_project";
const PROJECT_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const MIN_PASSWORD_LENGTH = 8;

/** "Marketing Q1" -> "marketing-q1" */
export function normalizeProject(value) {
  if (typeof value !== "string") return "";
  return value
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, PROJECT_MAX_LENGTH)
    .replace(/-+$/g, "");
}

export function isValidProject(value) {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= PROJECT_MAX_LENGTH &&
    PROJECT_PATTERN.test(value)
  );
}

export function getExtension(filename) {
  const match = /\.([a-z0-9]+)$/i.exec(String(filename ?? ""));
  return match ? `.${match[1].toLowerCase()}` : "";
}

// Relative paths only, so `next` can't redirect to `//evil.com` or `/\evil.com`.
export function safeRedirectPath(value, fallback = "/upload") {
  if (typeof value !== "string" || !value.startsWith("/")) return fallback;
  if (value.startsWith("//") || value.startsWith("/\\")) return fallback;
  return value;
}
