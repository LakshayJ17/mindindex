import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import AdminNav from "@/components/admin/AdminNav";
import { LogoMark } from "@/components/Logo";
import ToastProvider from "@/components/Toaster";
import UserMenu from "@/components/UserMenu";
import { isPlatformAdmin } from "@/lib/admin";
import { getSession } from "@/lib/supabase/server";

// Hidden on purpose: signed-out visitors, bots and signed-in non-admins all get
// the site's ordinary 404, so nobody can tell an admin area exists. It isn't in
// robots.txt or the sitemap either, since listing it there would announce it.
// No special headers either, for the same reason: they would set it apart from
// any other 404. Pages are dynamic (no-store) and carry a noindex meta tag. The real lock is in the
// database: every admin function checks private.platform_admins itself.
export const metadata = {
  title: "Admin",
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
};

export default async function AdminLayout({ children }) {
  const { supabase, user } = await getSession();
  if (!user || !(await isPlatformAdmin(supabase))) notFound();

  return (
    <ToastProvider>
      <div className="flex min-h-dvh flex-col">
        <header className="sticky top-0 z-40 h-14 border-b border-line bg-bg/80 backdrop-blur-xl">
          <div className="mx-auto flex h-full max-w-6xl items-center gap-3 px-3 sm:px-6">
            <Link href="/admin" aria-label="Admin overview" className="shrink-0 rounded-md">
              <LogoMark className="size-7" />
            </Link>
            <span className="rounded-md bg-danger/15 px-2 py-0.5 font-mono text-[11px] font-medium uppercase tracking-wide text-danger">
              Admin
            </span>
            <AdminNav />
            <Link
              href="/workspaces"
              className="ml-auto hidden items-center gap-1.5 text-sm text-fg-muted hover:text-fg sm:inline-flex"
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
              Back to app
            </Link>
            <div className="shrink-0 max-sm:ml-auto">
              <UserMenu email={user.email} />
            </div>
          </div>
        </header>
        <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
          {children}
        </main>
      </div>
    </ToastProvider>
  );
}
