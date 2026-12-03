import type { Route } from "next";
import Link from "next/link";

// Barra superior de las páginas del dueño: enlace de regreso y marca.
export function OwnerHeader({ backHref, backLabel }: { backHref: Route; backLabel: string }) {
  return (
    <header className="flex items-center justify-between gap-4">
      <Link
        href={backHref}
        className="-ml-2 inline-flex min-h-11 items-center gap-1.5 rounded-full px-2 text-[14px] font-medium text-humo transition-colors hover:text-tinta focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tinta"
      >
        <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" className="h-4 w-4">
          <path d="M12.5 8H3.5M7.5 3.8 3.3 8l4.2 4.2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        {backLabel}
      </Link>
      <p className="font-display text-[20px] leading-none tracking-[-0.01em]">TaplyTap Pro</p>
    </header>
  );
}
