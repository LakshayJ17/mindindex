import Link from "next/link";
import { cx } from "@/components/ui";

export function LogoMark({ className = "size-6" }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={cx("shrink-0", className)}>
      <rect width="32" height="32" rx="8" fill="var(--accent)" />
      <rect x="8" y="9" width="16" height="2.5" rx="1.25" fill="var(--accent-fg)" />
      <rect x="8" y="14.75" width="10" height="2.5" rx="1.25" fill="var(--accent-fg)" />
      <rect x="8" y="20.5" width="13" height="2.5" rx="1.25" fill="var(--accent-fg)" opacity=".45" />
    </svg>
  );
}

export default function Logo({ href = "/", className }) {
  return (
    <Link
      href={href}
      className={cx("group inline-flex items-center gap-2.5 rounded-md", className)}
    >
      <LogoMark className="size-7 transition-transform duration-300 group-hover:-rotate-6" />
      <span className="text-[15px] font-semibold tracking-tight">MindIndex</span>
    </Link>
  );
}
