"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { LogOut, ShieldCheck } from "lucide-react";
import { signOut } from "@/app/auth/actions";
import { cx } from "@/components/ui";

export default function UserMenu({ email, isAdmin = false }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const buttonRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Account"
        className={cx(
          "grid size-8 place-items-center rounded-full border bg-surface-2 text-xs font-medium uppercase transition-colors",
          open ? "border-fg-subtle" : "border-line-strong hover:border-fg-subtle/70"
        )}
      >
        {email?.[0] ?? "?"}
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-10 z-50 w-64 animate-fade rounded-xl border border-line bg-bg-raised p-1.5 shadow-[0_16px_40px_-12px_rgb(0_0_0/0.7)]"
        >
          <p className="px-2.5 pb-2 pt-1.5 text-[11px] text-fg-subtle">Signed in as</p>
          <p className="truncate px-2.5 pb-2 text-sm" title={email}>
            {email}
          </p>
          <div className="my-1 h-px bg-line" />
          {isAdmin && (
            <Link
              href="/admin"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-sm text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
            >
              <ShieldCheck className="size-4" aria-hidden="true" />
              Admin dashboard
            </Link>
          )}
          <form action={signOut}>
            <button
              type="submit"
              role="menuitem"
              className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-sm text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
            >
              <LogOut className="size-4" aria-hidden="true" />
              Sign out
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
