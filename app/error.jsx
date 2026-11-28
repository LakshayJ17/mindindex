"use client";

import { useEffect } from "react";
import Link from "next/link";
import { RotateCw } from "lucide-react";
import { buttonClass } from "@/components/ui";

export default function Error({ error }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="flex min-h-[70dvh] flex-1 flex-col items-center justify-center px-4 text-center">
      <p className="eyebrow">Something went wrong</p>
      <h1 className="mt-3 font-serif text-4xl sm:text-5xl">
        That didn&apos;t <em className="text-fg-muted">load properly.</em>
      </h1>
      <p className="mt-4 max-w-sm text-fg-muted">
        It&apos;s probably temporary, or the site was just updated. Reload the page, and if it keeps
        happening, come back in a few minutes.
      </p>
      <div className="mt-8 flex gap-3">
        <button type="button" onClick={() => window.location.reload()} className={buttonClass()}>
          <RotateCw className="size-4" aria-hidden="true" />
          Reload page
        </button>
        <Link href="/" className={buttonClass({ variant: "secondary" })}>
          Home
        </Link>
      </div>
    </main>
  );
}
