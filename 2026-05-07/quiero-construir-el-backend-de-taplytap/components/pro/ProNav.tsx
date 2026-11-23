import Link from "next/link";

export function ProNav() {
  return (
    <header className="sticky top-3 z-50 flex justify-center px-5 pt-3 lg:top-5 lg:pt-5">
      <nav
        aria-label="Principal"
        className="flex items-center gap-6 rounded-full bg-white/90 py-[7px] pl-4 pr-[7px] shadow-[0_0_0_1px_var(--tt-pelo),0_10px_24px_-14px_rgba(0,0,0,.35)] backdrop-blur-md"
      >
        <span className="flex items-center gap-[7px] font-display text-[16px] tracking-[-0.01em]">
          <span aria-hidden="true" className="relative block h-3.5 w-3.5 rounded-[5px] bg-tinta">
            <span className="absolute inset-1 rounded-full bg-lima" />
          </span>
          TaplyTap
        </span>
        <Link
          href="/login"
          className="relative rounded-full bg-[var(--tt-cascara)] px-3.5 py-[7px] text-[13px] font-medium text-tinta transition-transform duration-300 ease-suave after:absolute after:-inset-x-1 after:-inset-y-[7px] after:content-[''] active:scale-[.97] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tinta"
        >
          Entrar
        </Link>
      </nav>
    </header>
  );
}
