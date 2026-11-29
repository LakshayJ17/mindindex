import Link from "next/link";
import AuthShell from "@/components/auth/AuthShell";
import ResetPasswordForm from "@/components/auth/ResetPasswordForm";
import { buttonClass } from "@/components/ui";
import { getSession } from "@/lib/supabase/server";

export const metadata = { title: "Reset password", robots: { index: false, follow: false } };

export default async function ResetPasswordPage() {
  const { user } = await getSession();

  return (
    <AuthShell>
      {user ? (
        <ResetPasswordForm email={user.email} />
      ) : (
        <div className="w-full max-w-sm animate-reveal">
          <h1 className="font-serif text-4xl tracking-[-0.015em]">This link has expired</h1>
          <p className="mt-3 text-[15px] text-fg-muted">
            Password reset links work once and only for a short time. Request a new one and use it right away.
          </p>
          <Link href="/login?mode=reset" className={buttonClass({ className: "mt-8" })}>
            Request a new link
          </Link>
        </div>
      )}
    </AuthShell>
  );
}
