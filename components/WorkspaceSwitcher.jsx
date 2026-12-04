"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Check, ChevronsUpDown, LayoutGrid, Plus } from "lucide-react";
import { cx } from "@/components/ui";
import { ROLE_LABELS } from "@/lib/constants";

export default function WorkspaceSwitcher({ workspaces, current }) {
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

  const close = () => setOpen(false);

  return (
    <div ref={rootRef} className="relative min-w-0">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={current ? `Workspace: ${current.name}. Switch workspace` : "Choose a workspace"}
        className={cx(
          "flex h-8 min-w-0 max-w-[9rem] items-center gap-1.5 rounded-md border px-2 text-sm transition-colors sm:max-w-[15rem]",
          open ? "border-line-strong bg-surface" : "border-transparent hover:bg-surface"
        )}
      >
        <span className="truncate font-medium">{current ? current.name : "Workspaces"}</span>
        <ChevronsUpDown className="size-3.5 shrink-0 text-fg-subtle" aria-hidden="true" />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute left-0 top-10 z-50 w-72 max-w-[calc(100vw-1.5rem)] animate-fade rounded-xl border border-line bg-bg-raised p-1.5 shadow-[0_16px_40px_-12px_rgb(0_0_0/0.7)]"
        >
          {workspaces.length > 0 && (
            <>
              <p className="px-2.5 pb-1.5 pt-1 text-[11px] text-fg-subtle">Your workspaces</p>
              <div className="max-h-72 overflow-y-auto">
                {workspaces.map((w) => (
                  <Link
                    key={w.id}
                    href={`/w/${w.id}/chat`}
                    role="menuitem"
                    onClick={close}
                    className="flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm transition-colors hover:bg-surface-2"
                  >
                    <span className="grid size-6 shrink-0 place-items-center rounded-md bg-surface-2 text-[11px] font-semibold uppercase text-fg-muted">
                      {w.name.trim()[0]}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{w.name}</span>
                      <span className="block text-[11px] text-fg-subtle">{ROLE_LABELS[w.role]}</span>
                    </span>
                    {current?.id === w.id && <Check className="size-4 shrink-0 text-accent" aria-hidden="true" />}
                  </Link>
                ))}
              </div>
              <div className="my-1 h-px bg-line" />
            </>
          )}
          <Link
            href="/workspaces"
            role="menuitem"
            onClick={close}
            className="flex items-center gap-2 rounded-md px-2.5 py-2 text-sm text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
          >
            <LayoutGrid className="size-4" aria-hidden="true" />
            All workspaces
          </Link>
          <Link
            href="/workspaces#create"
            role="menuitem"
            onClick={close}
            className="flex items-center gap-2 rounded-md px-2.5 py-2 text-sm text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
          >
            <Plus className="size-4" aria-hidden="true" />
            New workspace
          </Link>
        </div>
      )}
    </div>
  );
}
