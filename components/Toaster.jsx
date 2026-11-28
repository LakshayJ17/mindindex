"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowRight, CheckCircle2, X } from "lucide-react";
import { cx } from "@/components/ui";

const ToastContext = createContext(() => {});

/** Returns `toast({ title, description?, tone?: "success" | "error", action?: { href, label } })`. */
export function useToast() {
  return useContext(ToastContext);
}

const DURATION = { success: 5000, error: 9000 };
const MAX_VISIBLE = 3;

function Toast({ toast, onDismiss }) {
  const [paused, setPaused] = useState(false);
  const remaining = useRef(DURATION[toast.tone]);
  const startedAt = useRef(0);

  // Counts down while the toast isn't hovered or focused, then closes it.
  useEffect(() => {
    if (paused) return;
    startedAt.current = Date.now();
    const timer = setTimeout(() => onDismiss(toast.id), remaining.current);
    return () => {
      clearTimeout(timer);
      remaining.current -= Date.now() - startedAt.current;
    };
  }, [paused, toast.id, onDismiss]);

  const isError = toast.tone === "error";
  const Icon = isError ? AlertCircle : CheckCircle2;

  return (
    <div
      role={isError ? "alert" : "status"}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className="pointer-events-auto relative w-full max-w-sm animate-toast overflow-hidden rounded-xl border border-line-strong bg-bg-raised shadow-[0_18px_50px_-12px_rgb(0_0_0/0.75)]"
    >
      <div className="flex items-start gap-3 p-3.5 pr-11">
        <span
          className={cx(
            "grid size-8 shrink-0 place-items-center rounded-lg",
            isError ? "bg-danger/12 text-danger" : "bg-success/12 text-success"
          )}
        >
          <Icon className="size-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1 pt-0.5">
          <p className="truncate text-sm font-medium" title={toast.title}>
            {toast.title}
          </p>
          {toast.description && (
            <p className="mt-0.5 text-[13px] leading-snug text-fg-muted">{toast.description}</p>
          )}
          {toast.action && (
            <Link
              href={toast.action.href}
              onClick={() => onDismiss(toast.id)}
              className="mt-2 inline-flex items-center gap-1 text-[13px] font-medium text-accent hover:text-accent-hover"
            >
              {toast.action.label}
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Link>
          )}
        </div>
      </div>
      <button
        type="button"
        onClick={() => onDismiss(toast.id)}
        aria-label="Dismiss notification"
        className="absolute right-2 top-2 grid size-7 place-items-center rounded-md text-fg-subtle transition-colors hover:bg-surface-2 hover:text-fg"
      >
        <X className="size-3.5" aria-hidden="true" />
      </button>
      <span
        aria-hidden="true"
        className={cx(
          "absolute inset-x-0 bottom-0 h-0.5 origin-left animate-toast-timer",
          isError ? "bg-danger/60" : "bg-success/60"
        )}
        style={{
          animationDuration: `${DURATION[toast.tone]}ms`,
          animationPlayState: paused ? "paused" : "running",
        }}
      />
    </div>
  );
}

export default function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const dismiss = useCallback((id) => setToasts((list) => list.filter((t) => t.id !== id)), []);

  const toast = useCallback(({ title, description, tone = "success", action }) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    setToasts((list) => [...list.slice(-(MAX_VISIBLE - 1)), { id, title, description, tone, action }]);
  }, []);

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div
        aria-label="Notifications"
        className="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex flex-col items-center gap-2 px-4 sm:inset-x-auto sm:bottom-6 sm:right-6 sm:items-end sm:px-0"
      >
        {toasts.map((t) => (
          <Toast key={t.id} toast={t} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}
