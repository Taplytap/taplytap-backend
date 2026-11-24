import type { ReactNode } from "react";

// Tarjeta de doble bisel de la identidad Lima: cáscara con línea fina y núcleo blanco.
export function Bezel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-[28px] bg-[var(--tt-cascara)] p-[5px] shadow-[0_0_0_1px_var(--tt-pelo)] ${className}`}>
      <div className="h-full rounded-[23px] bg-papel p-5 shadow-[0_1px_2px_rgba(0,0,0,.04),inset_0_1px_1px_rgba(255,255,255,.12)] lg:p-6">
        {children}
      </div>
    </div>
  );
}

export function SectionHeading({ id, title, lead }: { id: string; title: string; lead?: string }) {
  return (
    <div>
      <h2 id={id} className="font-display text-[26px] leading-[1.05] tracking-[-0.01em] lg:text-[32px]">
        {title}
      </h2>
      {lead ? <p className="mt-2 max-w-[52ch] text-[14px] leading-[1.5] text-humo lg:text-[15px]">{lead}</p> : null}
    </div>
  );
}

export function ErrorText({ message }: { message: string | null }) {
  return (
    <p role="alert" className="text-[13px] font-medium leading-[1.4] text-[#C8321E]">
      {message ?? ""}
    </p>
  );
}

const PILL =
  "inline-flex min-w-[44px] cursor-pointer items-center justify-center gap-2 rounded-full px-6 font-semibold transition-[transform,opacity] duration-300 ease-suave active:scale-[.98] disabled:cursor-default disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-tinta";

export const PRIMARY_BUTTON = `${PILL} h-12 bg-tinta text-[15px] text-papel shadow-[0_14px_28px_-16px_rgba(0,0,0,.55)]`;

export const LIMA_BUTTON = `${PILL} h-14 bg-lima text-[16px] text-[#0A0A0A] shadow-[0_14px_28px_-16px_rgba(120,160,0,.7)]`;

export const QUIET_BUTTON =
  // Sin altura: cada uso agrega h-11 o h-14.
  "inline-flex min-w-[44px] cursor-pointer items-center justify-center rounded-full px-4 text-[14px] font-semibold text-tinta shadow-[inset_0_0_0_1px_var(--tt-pelo)] transition-[transform,background-color] duration-200 ease-suave hover:bg-[var(--tt-cascara)] active:scale-[.97] disabled:cursor-default disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tinta";
