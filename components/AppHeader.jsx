"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Library, MessageSquare, Settings } from "lucide-react";
import { LogoMark } from "@/components/Logo";
import UserMenu from "@/components/UserMenu";
import WorkspaceSwitcher from "@/components/WorkspaceSwitcher";
import { cx } from "@/components/ui";

const TABS = [
  { segment: "chat", label: "Chat", icon: MessageSquare },
  { segment: "upload", label: "Library", icon: Library },
  { segment: "settings", label: "Settings", icon: Settings },
];

const WORKSPACE_PATH = /^\/w\/([0-9a-f-]{36})(?:\/([a-z]+))?/i;

export default function AppHeader({ email, workspaces, isAdmin }) {
  const pathname = usePathname();
  const match = WORKSPACE_PATH.exec(pathname);
  const current = match ? (workspaces.find((w) => w.id === match[1]) ?? null) : null;
  const section = match?.[2];

  return (
    <header className="sticky top-0 z-40 h-14 border-b border-line bg-bg/80 backdrop-blur-xl">
      <div className="mx-auto flex h-full max-w-6xl items-center gap-1.5 px-3 sm:gap-3 sm:px-6">
        <Link
          href="/workspaces"
          aria-label="MindIndex: all workspaces"
          className="group shrink-0 rounded-md"
        >
          <LogoMark className="size-7 transition-transform duration-300 group-hover:-rotate-6" />
        </Link>

        <WorkspaceSwitcher workspaces={workspaces} current={current} />

        {current && (
          <nav aria-label="Workspace" className="flex min-w-0 items-center gap-0.5">
            {TABS.map(({ segment, label, icon: Icon }) => {
              const active = section === segment;
              const badge = segment === "settings" ? current.pending : 0;
              return (
                <Link
                  key={segment}
                  href={`/w/${current.id}/${segment}`}
                  aria-current={active ? "page" : undefined}
                  aria-label={badge ? `${label}, ${badge} pending ${badge === 1 ? "request" : "requests"}` : label}
                  className={cx(
                    "relative inline-flex h-8 items-center gap-2 rounded-md px-2 text-sm transition-colors sm:px-2.5",
                    active ? "bg-surface-2 text-fg" : "text-fg-muted hover:bg-surface hover:text-fg"
                  )}
                >
                  <Icon className="size-4" aria-hidden="true" />
                  <span className="hidden md:inline">{label}</span>
                  {badge > 0 && (
                    <span
                      aria-hidden="true"
                      className="absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-accent px-1 font-mono text-[10px] font-semibold text-accent-fg md:static md:ml-0.5"
                    >
                      {badge > 99 ? "99+" : badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        )}

        <div className="ml-auto shrink-0">
          <UserMenu email={email} isAdmin={isAdmin} />
        </div>
      </div>
    </header>
  );
}
