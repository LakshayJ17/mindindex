"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { MIN_PASSWORD_LENGTH, safeRedirectPath } from "@/lib/constants";
import { clientIp, rateLimit } from "@/lib/http";
import { siteUrl } from "@/lib/site";
import { createClient } from "@/lib/supabase/server";

const MAX_PASSWORD_LENGTH = 72;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RATE_LIMITED = "Too many attempts. Please wait a few minutes and try again.";
const CAPTCHA_FAILED = "Please complete the verification check and try again.";

const MINUTE = 60_000;
const LIMITS = {
  signin: { limit: 20, windowMs: 15 * MINUTE },
  signinEmail: { limit: 10, windowMs: 15 * MINUTE },
  signup: { limit: 5, windowMs: 60 * MINUTE },
  reset: { limit: 5, windowMs: 60 * MINUTE },
  resetEmail: { limit: 3, windowMs: 60 * MINUTE },
  google: { limit: 20, windowMs: 10 * MINUTE },
};

// Supabase applies its own limits too, but it sees the server's address rather
// than the visitor's, so these per-visitor limits run first.
async function allowed(action, email) {
  const ip = clientIp(await headers());
  if (!rateLimit(`${action}:ip:${ip}`, LIMITS[action]).ok) return false;
  const perEmail = LIMITS[`${action}Email`];
  return !email || !perEmail || rateLimit(`${action}:email:${email}`, perEmail).ok;
}

// Set by the Turnstile widget when NEXT_PUBLIC_TURNSTILE_SITE_KEY is configured.
// Supabase verifies it when captcha protection is on in the project.
function readCaptcha(formData) {
  const token = formData.get("captchaToken");
  return typeof token === "string" && token ? token : undefined;
}

function readEmail(formData) {
  return String(formData.get("email") ?? "").trim().toLowerCase().slice(0, 254);
}

function passwordProblem(password) {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Use at least ${MIN_PASSWORD_LENGTH} characters for your password.`;
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return `Passwords can be at most ${MAX_PASSWORD_LENGTH} characters.`;
  }
  return null;
}

async function signIn(formData) {
  const email = readEmail(formData);
  const password = String(formData.get("password") ?? "");
  if (!EMAIL.test(email) || !password) return { error: "Enter your email and password.", email };
  if (!(await allowed("signin", email))) return { error: RATE_LIMITED, email };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email,
    password,
    options: { captchaToken: readCaptcha(formData) },
  });
  if (error) {
    if (error.code === "captcha_failed") return { error: CAPTCHA_FAILED, email };
    if (error.code === "email_not_confirmed") {
      return { error: "Confirm your email first. The link is in your inbox.", email };
    }
    if (error.status === 429) return { error: RATE_LIMITED, email };
    return { error: "That email and password don't match.", email };
  }
  redirect(safeRedirectPath(formData.get("next")));
}

async function signUp(formData) {
  const email = readEmail(formData);
  const password = String(formData.get("password") ?? "");
  if (!EMAIL.test(email)) return { error: "Enter a valid email address.", email };
  const problem = passwordProblem(password);
  if (problem) return { error: problem, email };

  if (!(await allowed("signup"))) return { error: RATE_LIMITED, email };

  const next = safeRedirectPath(formData.get("next"));
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${await siteUrl()}/auth/callback?next=${encodeURIComponent(next)}`,
      captchaToken: readCaptcha(formData),
    },
  });
  if (error) {
    if (error.code === "captcha_failed") return { error: CAPTCHA_FAILED, email };
    if (error.code === "weak_password") return { error: error.message, email };
    if (error.status === 429) return { error: RATE_LIMITED, email };
    console.error("SIGN UP ERROR:", error);
    return { error: "We couldn't create your account. Please try again.", email };
  }
  if (data.session) redirect(next);
  return { message: `We sent a confirmation link to ${email}. Open it to finish signing up.`, email };
}

async function requestPasswordReset(formData) {
  const email = readEmail(formData);
  if (!EMAIL.test(email)) return { error: "Enter a valid email address.", email };
  if (!(await allowed("reset", email))) return { error: RATE_LIMITED, email };

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${await siteUrl()}/auth/callback?next=/reset-password`,
    captchaToken: readCaptcha(formData),
  });
  if (error?.code === "captcha_failed") return { error: CAPTCHA_FAILED, email };
  if (error?.status === 429) return { error: RATE_LIMITED, email };
  if (error) console.error("PASSWORD RESET ERROR:", error);
  // Same answer either way, so the form can't be used to discover accounts.
  return { message: `If there's an account for ${email}, we've sent it a password reset link.`, email };
}

export async function authenticate(_state, formData) {
  switch (formData.get("mode")) {
    case "signup":
      return signUp(formData);
    case "reset":
      return requestPasswordReset(formData);
    default:
      return signIn(formData);
  }
}

export async function signInWithGoogle(formData) {
  if (!(await allowed("google"))) redirect("/login?error=busy");
  const next = safeRedirectPath(formData.get("next"));
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: `${await siteUrl()}/auth/callback?via=google&next=${encodeURIComponent(next)}`,
    },
  });
  if (error || !data?.url) {
    console.error("GOOGLE SIGN IN ERROR:", error);
    redirect("/login?error=google");
  }
  redirect(data.url);
}

// A reset-link session records "recovery" (PKCE) or "otp" in the token's amr
// claim. Requiring one, recently, stops anyone with a borrowed signed-in
// browser from changing the password without the owner's email.
const RESET_METHODS = new Set(["recovery", "otp", "magiclink"]);
const RESET_WINDOW_SECONDS = 60 * 60;

async function cameFromResetLink(supabase) {
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (error || !claims?.sub) return { signedIn: false, recent: false };
  const now = Date.now() / 1000;
  const amr = Array.isArray(claims.amr) ? claims.amr : [];
  const recent = amr.some(
    (entry) => RESET_METHODS.has(entry?.method) && now - Number(entry?.timestamp) < RESET_WINDOW_SECONDS
  );
  if (!recent) console.warn("PASSWORD CHANGE REFUSED: no recent reset sign-in", amr.map((e) => e?.method));
  return { signedIn: true, recent };
}

export async function updatePassword(_state, formData) {
  const password = String(formData.get("password") ?? "");
  const problem = passwordProblem(password);
  if (problem) return { error: problem };
  if (password !== formData.get("confirm")) return { error: "The passwords don't match." };

  const supabase = await createClient();
  const session = await cameFromResetLink(supabase);
  if (!session.signedIn || !session.recent) {
    return {
      error: "Open the link from a new password reset email first. Links work for an hour.",
    };
  }
  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    if (error.code === "same_password") return { error: "Choose a different password from your current one." };
    if (error.code === "weak_password") return { error: error.message };
    console.error("UPDATE PASSWORD ERROR:", error);
    return { error: "We couldn't update your password. Please try again." };
  }
  redirect("/chat");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}
