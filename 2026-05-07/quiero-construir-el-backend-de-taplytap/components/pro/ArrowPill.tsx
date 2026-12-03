export const PILL_CLASS =
  "group inline-flex h-14 items-center justify-between gap-4 rounded-full bg-tinta pl-6 pr-2 text-[16px] font-semibold text-papel shadow-[0_18px_34px_-18px_rgba(0,0,0,.55)] transition-[transform,opacity] duration-300 ease-suave active:scale-[.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-tinta";

export function ArrowCircle() {
  return (
    <span
      aria-hidden="true"
      className="grid h-10 w-10 flex-none place-items-center rounded-full bg-lima text-[#0A0A0A] transition-transform duration-500 ease-rebote group-hover:translate-x-0.5 group-active:scale-95"
    >
      <svg viewBox="0 0 16 16" fill="none" className="h-4 w-4">
        <path d="M3 8h9.5M8.5 3.8 12.7 8l-4.2 4.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}
