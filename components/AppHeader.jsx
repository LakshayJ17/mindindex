"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { MessageSquare, Upload } from "lucide-react";
import Logo from "@/components/Logo";
import UserMenu from "@/components/UserMenu";
import { cx } from "@/components/ui";

const NAV = [
  { href: "/upload", label: "Upload", icon: Upload },
  { href: "/chat", label: "Chat", icon: MessageSquare },
];

export default function AppHeader({ email }) {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-40 h-14 border-b border-line bg-bg/80 backdrop-blur-xl">
      <div className="mx-auto flex h-full max-w-6xl items-center gap-3 px-4 sm:gap-6 sm:px-6">
        <Logo href="/" />
        <nav aria-label="Primary" className="flex items-center gap-1">
          {NAV.map(({ href, label, icon: Icon }) => {
            const active = pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={cx(
                  "inline-flex h-8 items-center gap-2 rounded-md px-2.5 text-sm transition-colors sm:px-3",
                  active ? "bg-surface-2 text-fg" : "text-fg-muted hover:bg-surface hover:text-fg"
                )}
              >
                <Icon className="size-4" aria-hidden="true" />
                <span>{label}</span>
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto">
          <UserMenu email={email} />
        </div>
      </div>
    </header>
  );
}
