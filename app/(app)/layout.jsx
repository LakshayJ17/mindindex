import { redirect } from "next/navigation";
import AppHeader from "@/components/AppHeader";
import { getSession } from "@/lib/supabase/server";

export default async function AppLayout({ children }) {
  const { user } = await getSession();
  if (!user) redirect("/login");

  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-50 focus:rounded-md focus:bg-accent focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-accent-fg"
      >
        Skip to content
      </a>
      <AppHeader email={user.email} />
      <main id="main" className="flex flex-1 flex-col">
        {children}
      </main>
    </div>
  );
}
