"use client";

import { ArrowCircle, PILL_CLASS } from "@/components/pro/ArrowPill";

type StickyCtaProps = {
  label: string;
  hidden: boolean;
  onClick(): void;
};

export function StickyCta({ label, hidden, onClick }: StickyCtaProps) {
  return (
    <div
      aria-hidden={hidden || undefined}
      className={`pointer-events-none fixed inset-x-0 bottom-0 z-40 pb-[calc(env(safe-area-inset-bottom)+12px)] transition-[opacity,transform] duration-500 ease-suave lg:pb-[calc(env(safe-area-inset-bottom)+24px)] ${
        hidden ? "translate-y-4 opacity-0" : "translate-y-0 opacity-100"
      }`}
    >
      <div className="mx-auto flex w-full max-w-6xl justify-end px-5 lg:px-10">
        <button
          type="button"
          onClick={onClick}
          tabIndex={hidden ? -1 : undefined}
          className={`${PILL_CLASS} w-full lg:w-auto ${hidden ? "" : "pointer-events-auto"}`}
        >
          {label}
          <ArrowCircle />
        </button>
      </div>
    </div>
  );
}
