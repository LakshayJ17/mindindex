import { redirect } from "next/navigation";
import AppHeader from "@/components/AppHeader";
import ToastProvider from "@/components/Toaster";
import { isPlatformAdmin } from "@/lib/admin";
import { roleAtLeast } from "@/lib/constants";
import { getSession } from "@/lib/supabase/server";
import { getMyWorkspaces, getPendingCounts } from "@/lib/workspaces";

// Everything here needs an account; keep it out of search results.
export const metadata = { robots: { index: false, follow: false } };

export default async function AppLayout({ children }) {
  const { supabase, user } = await getSession();
  if (!user) redirect("/login");

  let workspaces = [];
  // Never throws: false for everyone but MindIndex admins.
  const adminCheck = isPlatformAdmin(supabase);
  try {
    // Both at once: each is a round trip to the database.
    const [mine, pending] = await Promise.all([
      getMyWorkspaces(supabase, user.id),
      getPendingCounts(supabase, user.id),
    ]);
    workspaces = mine.map((w) => ({
      ...w,
      pending: roleAtLeast(w.role, "admin") ? (pending[w.id] ?? 0) : 0,
    }));
  } catch (err) {
    console.error("WORKSPACE LIST ERROR:", err);
  }

  return (
    <ToastProvider>
      <div className="flex min-h-dvh flex-col">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-50 focus:rounded-md focus:bg-accent focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-accent-fg"
        >
          Skip to content
        </a>
        <AppHeader email={user.email} workspaces={workspaces} isAdmin={await adminCheck} />
        <main id="main" className="flex flex-1 flex-col">
          {children}
        </main>
      </div>
    </ToastProvider>
  );
}
