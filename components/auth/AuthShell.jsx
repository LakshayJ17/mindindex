import Logo from "@/components/Logo";

export default function AuthShell({ children }) {
  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-grid [mask-image:radial-gradient(ellipse_60%_50%_at_50%_0%,black,transparent)]"
      />
      <header className="relative mx-auto flex h-14 w-full max-w-6xl items-center px-4 sm:px-6">
        <Logo />
      </header>
      <main id="main" className="relative flex flex-1 items-center justify-center px-4 pb-20 pt-8">
        {children}
      </main>
    </div>
  );
}
