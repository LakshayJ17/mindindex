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

// Removes control characters (except tab and newline) and lone UTF-16
// surrogates, which Postgres text columns and JSON bodies can't carry.
export function cleanText(value) {
  return String(value ?? "")
    .toWellFormed()
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
}

// Zero-width and direction-changing characters, which can make one name look
// like another ("invoice\u202Efdp.exe"). Stripped from names and filenames.
const INVISIBLE = /[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g;

export function stripInvisible(value) {
  return String(value ?? "").replace(INVISIBLE, "");
}

// Same-site paths only. Browsers drop tabs and newlines from URLs and treat a
// backslash as a slash, so "/\t/evil.com" or "/\evil.com" would become
// "//evil.com". Reject those characters, then check the parsed result.
const REDIRECT_BASE = "https://mindindex.invalid";

export function safeRedirectPath(value, fallback = "/chat") {
  if (typeof value !== "string" || value.length > 2000 || !value.startsWith("/")) return fallback;
  if (/[\u0000-\u001F\u007F\\]/.test(value)) return fallback;
  try {
    const url = new URL(value, REDIRECT_BASE);
    if (url.origin !== REDIRECT_BASE) return fallback;
    const path = `${url.pathname}${url.search}${url.hash}`;
    return path.startsWith("//") ? fallback : path;
  } catch {
    return fallback;
  }
}

// Workspaces

export const WORKSPACE_COOKIE = "mindindex_workspace";
export const WORKSPACE_NAME_MAX = 60;

export const ROLE_LABELS = { owner: "Owner", admin: "Admin", member: "Member", viewer: "Viewer" };
export const ROLE_DESCRIPTIONS = {
  owner: "Everything, including deleting the workspace",
  admin: "Invite, approve and manage people, delete any document",
  member: "Upload documents and ask questions",
  viewer: "Ask questions about the workspace's documents",
};
const ROLE_RANK = { owner: 4, admin: 3, member: 2, viewer: 1 };

/** Mirrors private.role_rank in the database, which is what actually enforces it. */
export function roleAtLeast(role, minimum) {
  return (ROLE_RANK[role] ?? 0) >= ROLE_RANK[minimum];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value) {
  return typeof value === "string" && UUID.test(value);
}

export const INVITE_TOKEN = /^[0-9a-f]{64}$/;
// Holds an invite token while someone signs in, so it never travels in a URL.
export const INVITE_COOKIE = "mindindex_invite";
export const INVITE_DAYS = [1, 7, 30];
export const INVITE_USES = [1, 5, 25, 100];

// Joining with a company email. The database decides who can join; these only
// shape what the settings page offers. Keep the list in step with
// private.is_public_email_domain in the company_domain_join migration.
const PUBLIC_EMAIL_DOMAINS = new Set([
  "gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com", "msn.com",
  "yahoo.com", "ymail.com", "rocketmail.com", "aol.com", "aim.com", "icloud.com", "me.com", "mac.com",
  "proton.me", "protonmail.com", "protonmail.ch", "pm.me", "tutanota.com", "tutanota.de", "tuta.io",
  "tuta.com", "gmx.com", "gmx.net", "gmx.de", "web.de", "mail.com", "email.com", "zoho.com",
  "zohomail.com", "zohomail.in", "yandex.com", "yandex.ru", "ya.ru", "mail.ru", "inbox.ru", "list.ru",
  "bk.ru", "qq.com", "163.com", "126.com", "yeah.net", "sina.com", "rediffmail.com", "hey.com",
  "fastmail.com", "fastmail.fm", "hushmail.com", "mailfence.com", "duck.com", "mozmail.com",
  "simplelogin.com", "passmail.net", "privaterelay.appleid.com", "comcast.net", "verizon.net", "att.net",
  "sbcglobal.net", "btinternet.com", "orange.fr", "free.fr", "laposte.net", "libero.it", "t-online.de",
  "naver.com", "daum.net", "hanmail.net",
]);
const PUBLIC_EMAIL_PATTERN = /^(yahoo|hotmail|outlook|live|aol|gmx|yandex|rediffmail|windowslive)\.(com?\.)?[a-z]{2,3}$/;

export function emailDomain(email) {
  const match = /@([^@]+)$/.exec(typeof email === "string" ? email : "");
  return match ? match[1].toLowerCase() : "";
}

export function isPublicEmailDomain(domain) {
  return PUBLIC_EMAIL_DOMAINS.has(domain) || PUBLIC_EMAIL_PATTERN.test(domain);
}
