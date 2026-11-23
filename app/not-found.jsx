import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { LogoMark } from "@/components/Logo";
import { buttonClass } from "@/components/ui";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-4 text-center">
      <LogoMark className="size-10" />
      <p className="eyebrow mt-8">404</p>
      <h1 className="mt-3 font-serif text-4xl sm:text-5xl">
        This page isn&apos;t <em className="text-fg-muted">in the index.</em>
      </h1>
      <p className="mt-4 max-w-sm text-fg-muted">The link may be broken, or the page may have moved.</p>
      <Link href="/" className={buttonClass({ variant: "secondary", className: "mt-8" })}>
        <ArrowLeft className="size-4" aria-hidden="true" />
        Back home
      </Link>
    </main>
  );
}
