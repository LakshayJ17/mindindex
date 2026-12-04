"use client";

import { useState } from "react";
import { Check, SquarePen, Trash2, X } from "lucide-react";
import LocalTime from "@/components/LocalTime";
import { buttonClass, cx } from "@/components/ui";

/** The signed-in member's conversations in this project, most recent first. */
export default function Conversations({ conversations, currentId, onSelect, onNew, onDelete, className }) {
  const [confirmId, setConfirmId] = useState(null);

  return (
    <nav aria-label="Conversations" className={cx("flex min-h-0 flex-col", className)}>
      <div className="p-3">
        <button
          type="button"
          onClick={onNew}
          className={buttonClass({ variant: "secondary", size: "sm", className: "w-full justify-start" })}
        >
          <SquarePen className="size-3.5" aria-hidden="true" />
          New chat
        </button>
      </div>

      {conversations.length === 0 ? (
        <p className="px-4 py-2 text-xs text-fg-subtle">Your conversations in this project appear here.</p>
      ) : (
        <ul className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2 pb-3">
          {conversations.map((c) => {
            const current = c.id === currentId;
            return (
              <li
                key={c.id}
                className={cx("group flex items-center rounded-lg", current ? "bg-surface-2" : "hover:bg-surface")}
              >
                {confirmId === c.id ? (
                  <div className="flex w-full items-center gap-1 py-1.5 pl-2.5 pr-1 text-xs">
                    <span className="min-w-0 flex-1 truncate text-fg-muted">Delete this chat?</span>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmId(null);
                        onDelete(c.id);
                      }}
                      aria-label={`Delete "${c.title}"`}
                      className="grid size-7 place-items-center rounded-md text-danger hover:bg-danger/15"
                    >
                      <Check className="size-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmId(null)}
                      aria-label="Keep it"
                      className="grid size-7 place-items-center rounded-md text-fg-subtle hover:bg-surface-2 hover:text-fg"
                    >
                      <X className="size-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => onSelect(c.id)}
                      aria-current={current ? "page" : undefined}
                      className="min-w-0 flex-1 px-2.5 py-2 text-left"
                    >
                      <span
                        className={cx("block truncate text-sm", current ? "text-fg" : "text-fg-muted group-hover:text-fg")}
                      >
                        {c.title}
                      </span>
                      <LocalTime iso={c.updatedAt} format="relative" className="block text-[11px] text-fg-subtle" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmId(c.id)}
                      aria-label={`Delete "${c.title}"`}
                      className={cx(
                        "mr-1 grid size-7 shrink-0 place-items-center rounded-md text-fg-subtle transition-opacity hover:bg-surface-2 hover:text-danger focus-visible:opacity-100",
                        !current && "lg:opacity-0 lg:group-hover:opacity-100"
                      )}
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                    </button>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </nav>
  );
}
