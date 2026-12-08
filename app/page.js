import Link from "next/link";
import {
  ArrowRight,
  Check,
  FileSearch,
  FolderClosed,
  History,
  MessageSquareQuote,
  Minus,
  Play,
  Plus,
  Upload,
  Users,
} from "lucide-react";
import HeroPreview from "@/components/landing/HeroPreview";
import Logo from "@/components/Logo";
import UserMenu from "@/components/UserMenu";
import { buttonClass } from "@/components/ui";
import { FAQ, homeJsonLd } from "@/lib/seo";
import { getSession } from "@/lib/supabase/server";

export const metadata = { alternates: { canonical: "/" } };

const STEPS = [
  {
    icon: Upload,
    title: "Upload",
    body: "Bring in your PDFs, Word files, slide decks and notes, and organize them into projects.",
  },
  {
    icon: FileSearch,
    title: "Read in full",
    body: "MindIndex reads every page and slide, so it matches your question by meaning, not just by keywords.",
  },
  {
    icon: MessageSquareQuote,
    title: "Ask",
    body: "Ask in your own words. Every answer cites its sources, so you can verify it in a click.",
  },
];

const BEFORE = [
  "Answers are scattered across drives, folders, slide decks and inboxes.",
  "The same questions come up again and again, and someone always has to stop and answer them.",
  "Two people quote two different versions of the same policy.",
];

const AFTER = [
  "One question searches every file in the project at once.",
  "Answers arrive in seconds, backed by the exact passages they came from.",
  "Every answer names its source, so outdated documents are easy to catch.",
];

// A drawn QR shape for the team card. It is decoration, not a real code.
const QR_ROWS = [
  "1111101011111",
  "1000100110001",
  "1010111010101",
  "1000101110001",
  "1111101011111",
  "0000001000000",
  "1011101101101",
  "0000001101101",
  "1111101011101",
  "1000100110010",
  "1010101101011",
  "1000100101100",
  "1111101100111",
];

// Everyday names for the supported file types (see FORMAT_LABELS in lib/constants).
const FILE_KINDS = ["PDF", "Word", "PowerPoint", "Text", "Markdown"];

const CONVERSATIONS = [
  { title: "How many leave days carry over?", when: "Today" },
  { title: "Refund window for annual plans", when: "Yesterday" },
  { title: "Onboarding checklist for contractors", when: "Mon" },
];

function GetStarted({ signedIn, size = "lg" }) {
  return (
    <Link href={signedIn ? "/upload" : "/login?mode=signup"} className={buttonClass({ size })}>
      {signedIn ? "Open MindIndex" : "Get started"}
      <ArrowRight className="size-4" aria-hidden="true" />
    </Link>
  );
}

export default async function Home() {
  const { user } = await getSession();

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-40 border-b border-line/70 bg-bg/75 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-4 sm:px-6">
          <Logo />
          <nav aria-label="Primary" className="hidden items-center gap-6 sm:flex">
            <a href="#how-it-works" className="text-sm text-fg-muted transition-colors hover:text-fg">
              How it works
            </a>
            <a href="#faq" className="text-sm text-fg-muted transition-colors hover:text-fg">
              FAQ
            </a>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            {user ? (
              <>
                <Link href="/chat" className={buttonClass({ variant: "ghost", size: "sm" })}>
                  Chat
                </Link>
                <Link href="/upload" className={buttonClass({ size: "sm" })}>
                  Upload
                </Link>
                <div className="ml-1">
                  <UserMenu email={user.email} />
                </div>
              </>
            ) : (
              <>
                <Link href="/login" className={buttonClass({ variant: "ghost", size: "sm" })}>
                  Sign in
                </Link>
                <Link href="/login?mode=signup" className={buttonClass({ size: "sm" })}>
                  Get started
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main id="main" className="flex-1">
        <section className="relative overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-grid [mask-image:radial-gradient(ellipse_70%_60%_at_30%_0%,black,transparent)]"
          />
          <div className="relative mx-auto grid max-w-6xl items-center gap-16 px-4 pb-20 pt-14 sm:px-6 sm:pt-20 lg:grid-cols-[1.05fr_1fr] lg:gap-12 lg:pb-28 lg:pt-24">
            <div>
              <p className="eyebrow flex animate-reveal items-center gap-2">
                <span className="size-1.5 rounded-full bg-accent" aria-hidden="true" />
                Answers from your own documents
              </p>
              <h1
                className="mt-6 animate-reveal font-serif text-[clamp(2.9rem,7.2vw,5.4rem)] leading-[0.95] tracking-[-0.02em] text-balance"
                style={{ animationDelay: "80ms" }}
              >
                The answer is already <span className="highlight italic">in your docs.</span>
              </h1>
              <p
                className="mt-7 max-w-[34rem] animate-reveal text-lg leading-relaxed text-fg-muted text-pretty"
                style={{ animationDelay: "160ms" }}
              >
                Upload your PDFs, Word files and slide decks, then ask anything in your own words. MindIndex
                replies in seconds and shows you exactly where each answer was found.
              </p>
              <div
                className="mt-9 flex animate-reveal flex-wrap items-center gap-3"
                style={{ animationDelay: "240ms" }}
              >
                <GetStarted signedIn={!!user} />
                <a href="#demo" className={buttonClass({ variant: "secondary", size: "lg" })}>
                  <Play className="size-4" aria-hidden="true" />
                  Watch the tour
                </a>
              </div>
              <p
                className="mt-8 animate-reveal font-mono text-xs tracking-wide text-fg-subtle"
                style={{ animationDelay: "320ms" }}
              >
                {FILE_KINDS.join(" · ")}
              </p>
            </div>

            <HeroPreview className="animate-reveal" style={{ animationDelay: "360ms" }} />
          </div>
        </section>
        <section id="demo" aria-labelledby="demo-heading" className="mx-auto max-w-5xl scroll-mt-20 px-4 pb-20 sm:px-6 lg:pb-28">
          <div className="flex items-baseline justify-between gap-4">
            <h2 id="demo-heading" className="eyebrow">
              See it in action
            </h2>
            <p className="font-mono text-xs text-fg-subtle">1:30</p>
          </div>
          {/* Subtitles are part of the video itself. */}
          <video
            controls
            playsInline
            preload="none"
            poster="/demo-poster.jpg"
            width={1920}
            height={1080}
            aria-label="MindIndex product tour, 90 seconds"
            className="mt-4 aspect-video w-full rounded-2xl border border-line bg-bg-raised"
          >
            <source src="/demo.mp4" type="video/mp4" />
          </video>
        </section>

        <section aria-label="Why it matters" className="border-y border-line bg-bg-raised">
          <div className="mx-auto grid max-w-6xl md:grid-cols-2">
            <div className="px-4 py-12 sm:px-6 md:py-16 md:pr-12">
              <p className="eyebrow">Without MindIndex</p>
              <ul className="mt-6 space-y-4">
                {BEFORE.map((line) => (
                  <li key={line} className="flex gap-3 text-[15px] leading-relaxed text-fg-muted">
                    <Minus className="mt-1 size-4 shrink-0 text-fg-subtle" aria-hidden="true" />
                    {line}
                  </li>
                ))}
              </ul>
            </div>
            <div className="border-t border-line px-4 py-12 sm:px-6 md:border-l md:border-t-0 md:py-16 md:pl-12">
              <p className="eyebrow text-accent!">With MindIndex</p>
              <ul className="mt-6 space-y-4">
                {AFTER.map((line) => (
                  <li key={line} className="flex gap-3 text-[15px] leading-relaxed">
                    <Check className="mt-1 size-4 shrink-0 text-accent" aria-hidden="true" />
                    {line}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>
        <section id="how-it-works" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-20 sm:px-6 sm:py-28">
          <div className="max-w-2xl">
            <p className="eyebrow">How it works</p>
            <h2 className="mt-4 font-serif text-4xl leading-[1.02] tracking-[-0.015em] sm:text-6xl">
              Three steps, <em className="text-fg-muted">no setup.</em>
            </h2>
          </div>
          <ol className="mt-14 grid gap-px overflow-hidden rounded-2xl border border-line bg-line md:grid-cols-3">
            {STEPS.map(({ icon: Icon, title, body }, i) => (
              <li key={title} className="flex flex-col bg-bg p-6 sm:p-8">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs text-fg-subtle">0{i + 1}</span>
                  <Icon className="size-5 text-fg-muted" aria-hidden="true" />
                </div>
                <h3 className="mt-8 text-lg font-medium md:mt-12">{title}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-fg-muted">{body}</p>
              </li>
            ))}
          </ol>
        </section>
        <section className="mx-auto max-w-6xl px-4 pb-20 sm:px-6 sm:pb-28">
          <div className="max-w-2xl">
            <p className="eyebrow">Built to be trusted</p>
            <h2 className="mt-4 font-serif text-4xl leading-[1.02] tracking-[-0.015em] sm:text-6xl">
              Answers you can <em className="text-fg-muted">check.</em>
            </h2>
          </div>

          <div className="mt-14 grid gap-4 md:grid-cols-6">
            <article className="flex flex-col justify-between gap-10 rounded-2xl border border-line bg-bg-raised p-6 sm:p-8 md:col-span-4">
              <div>
                <h3 className="text-lg font-medium">Drawn from your files, not guesswork</h3>
                <p className="mt-2 max-w-md text-[15px] leading-relaxed text-fg-muted">
                  MindIndex answers only from what your documents actually say. When the answer isn&apos;t there,
                  it tells you plainly rather than inventing one. Click any source to read the exact passage it used.
                </p>
              </div>
              <div className="rounded-xl border border-line bg-bg p-4 text-sm leading-relaxed text-fg-muted">
                <span className="text-fg">Is there a discount for nonprofits?</span>
                <span className="mt-2 block">
                  I couldn&apos;t find anything about nonprofit pricing in{" "}
                  <span className="font-mono text-xs text-fg">customer-support</span>. Try rephrasing, or upload
                  a document that covers it.
                </span>
              </div>
            </article>

            <article className="flex flex-col rounded-2xl border border-line bg-bg-raised p-6 sm:p-8 md:col-span-2">
              <Users className="size-5 text-fg-muted" aria-hidden="true" />
              <h3 className="mt-10 text-lg font-medium">A shared space for your team</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-fg-muted">
                Invite people by link or QR code and choose who gets in, or let colleagues with a company email join
                on their own. Admins keep a full record of activity, every team&apos;s files stay separate, and your
                chats remain yours alone.
              </p>
              <div className="mt-6 flex items-center gap-4 rounded-xl border border-line bg-bg p-3 md:mt-auto">
                <svg
                  viewBox="-1 -1 15 15"
                  className="size-16 shrink-0 rounded-md bg-white text-black"
                  shapeRendering="crispEdges"
                  aria-hidden="true"
                >
                  {QR_ROWS.flatMap((row, y) =>
                    [...row].map((cell, x) =>
                      cell === "1" ? <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill="currentColor" /> : null
                    )
                  )}
                </svg>
                <div className="min-w-0 text-sm">
                  <p className="text-fg">Invite with a link or QR code</p>
                  <p className="mt-1 font-mono text-xs text-fg-subtle">Expires in 1, 7 or 30 days · optional approval</p>
                </div>
              </div>
            </article>

            <article className="rounded-2xl border border-line bg-bg-raised p-6 sm:p-8 md:col-span-2">
              <FolderClosed className="size-5 text-fg-muted" aria-hidden="true" />
              <h3 className="mt-10 text-lg font-medium">Projects keep things organized</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-fg-muted">
                Group files by team, client, course or subject. Each conversation draws only on the project you choose, so answers stay focused.
              </p>
            </article>

            <article className="flex flex-col justify-between gap-10 rounded-2xl border border-line bg-bg-raised p-6 sm:p-8 md:col-span-4">
              <div>
                <h3 className="text-lg font-medium">Works with the files you already have</h3>
                <p className="mt-2 max-w-md text-[15px] leading-relaxed text-fg-muted">
                  Every answer points to the exact page or slide, so you can open the original and see for yourself.
                </p>
              </div>
              <ul className="flex flex-wrap gap-2" aria-label="Supported formats">
                {FILE_KINDS.map((format) => (
                  <li
                    key={format}
                    className="rounded-lg border border-line bg-bg px-3 py-1.5 font-mono text-xs text-fg-muted"
                  >
                    {format}
                  </li>
                ))}
              </ul>
            </article>

            <article className="flex min-w-0 flex-col gap-8 rounded-2xl border border-line bg-bg-raised p-6 sm:p-8 md:col-span-6 md:flex-row md:items-end md:justify-between">
              <div className="max-w-md">
                <History className="size-5 text-fg-muted" aria-hidden="true" />
                <h3 className="mt-10 text-lg font-medium">Pick up where you left off</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-fg-muted">
                  Every conversation is saved, ready to reopen whenever you need it. Ask a follow-up such as
                  &ldquo;and for part-timers?&rdquo; and MindIndex keeps the context. Answers appear as they&apos;re
                  written, you can stop one at any moment, and Copy gives you clean text to paste anywhere.
                </p>
              </div>
              <ul
                className="w-full max-w-sm space-y-1 rounded-xl border border-line bg-bg p-2 text-sm"
                aria-label="Example of saved conversations"
              >
                {CONVERSATIONS.map(({ title, when }, i) => (
                  <li
                    key={title}
                    className={`flex items-center justify-between gap-3 rounded-lg px-3 py-2 ${
                      i === 0 ? "bg-bg-raised text-fg" : "text-fg-muted"
                    }`}
                  >
                    <span className="truncate">{title}</span>
                    <span className="shrink-0 font-mono text-xs text-fg-subtle">{when}</span>
                  </li>
                ))}
              </ul>
            </article>
          </div>
        </section>
        <section id="faq" aria-labelledby="faq-heading" className="scroll-mt-20 border-t border-line">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 py-20 sm:px-6 sm:py-28 lg:grid-cols-[1fr_1.6fr] lg:gap-16">
            <div>
              <p className="eyebrow">FAQ</p>
              <h2
                id="faq-heading"
                className="mt-4 font-serif text-4xl leading-[1.02] tracking-[-0.015em] sm:text-6xl"
              >
                Questions, <em className="text-fg-muted">answered.</em>
              </h2>
            </div>
            <div className="divide-y divide-line border-y border-line">
              {FAQ.map(({ question, answer }, i) => (
                <details key={question} open={i === 0} className="group py-1">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-4 [&::-webkit-details-marker]:hidden">
                    <h3 className="text-[17px] font-medium">{question}</h3>
                    <Plus
                      className="size-4 shrink-0 text-fg-subtle transition-transform duration-200 group-open:rotate-45"
                      aria-hidden="true"
                    />
                  </summary>
                  <p className="max-w-2xl pb-5 text-[15px] leading-relaxed text-fg-muted">{answer}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
        <section className="border-t border-line">
          <div className="mx-auto flex max-w-6xl flex-col items-start gap-10 px-4 py-20 sm:px-6 sm:py-28 md:flex-row md:items-end md:justify-between">
            <h2 className="font-serif text-5xl leading-[0.95] tracking-[-0.02em] sm:text-7xl">
              Stop searching.
              <br />
              <em className="text-fg-muted">Start finding.</em>
            </h2>
            <GetStarted signedIn={!!user} />
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-sm text-fg-subtle sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <Logo />
          <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2">
            <a href="#how-it-works" className="transition-colors hover:text-fg">
              How it works
            </a>
            <a href="#faq" className="transition-colors hover:text-fg">
              FAQ
            </a>
            <Link href="/login?mode=signup" className="transition-colors hover:text-fg">
              Create an account
            </Link>
            <Link href="/login" className="transition-colors hover:text-fg">
              Sign in
            </Link>
          </nav>
          <p>© {new Date().getFullYear()} MindIndex</p>
        </div>
      </footer>
      <script
        type="application/ld+json"
        // Escaping "<" keeps the JSON from closing the script tag.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(homeJsonLd()).replace(/</g, "\\u003c") }}
      />
    </div>
  );
}
