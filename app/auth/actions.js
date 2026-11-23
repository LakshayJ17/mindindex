"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { MIN_PASSWORD_LENGTH, safeRedirectPath } from "@/lib/constants";
import { createClient, getUser } from "@/lib/supabase/server";

const MAX_PASSWORD_LENGTH = 72;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RATE_LIMITED = "Too many attempts. Please wait a few minutes and try again.";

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

// Supabase only redirects to URLs on the project's allow list, so a spoofed
// Host header can't send auth links to another site.
async function siteUrl() {
  if (process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL.replace(/\/+$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? (host?.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

async function signIn(formData) {
  const email = readEmail(formData);
  const password = String(formData.get("password") ?? "");
  if (!EMAIL.test(email) || !password) return { error: "Enter your email and password.", email };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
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

  const next = safeRedirectPath(formData.get("next"));
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: `${await siteUrl()}/auth/callback?next=${encodeURIComponent(next)}` },
  });
  if (error) {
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

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${await siteUrl()}/auth/callback?next=/reset-password`,
  });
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

export async function updatePassword(_state, formData) {
  const password = String(formData.get("password") ?? "");
  const problem = passwordProblem(password);
  if (problem) return { error: problem };
  if (password !== formData.get("confirm")) return { error: "The passwords don't match." };

  const supabase = await createClient();
  if (!(await getUser(supabase))) {
    return { error: "This reset link has expired. Request a new one from the sign-in page." };
  }
  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    if (error.code === "same_password") return { error: "Choose a different password from your current one." };
    if (error.code === "weak_password") return { error: error.message };
    console.error("UPDATE PASSWORD ERROR:", error);
    return { error: "We couldn't update your password. Please try again." };
  }
  redirect("/upload");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}
