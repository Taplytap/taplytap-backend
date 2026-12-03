"use client";

import type { Audience } from "@/lib/pro/audience";

type AudienceSwitchProps = {
  value: Audience;
  onChange(next: Audience): void;
};

const OPTIONS: readonly { id: Audience; label: string }[] = [
  { id: "con-placa", label: "Ya tengo placa" },
  { id: "sin-placa", label: "Aún no tengo" },
];

/** Selector de público: la pastilla activa se desliza (solo transform). El área táctil llega a 44px con ::after. */
export function AudienceSwitch({ value, onChange }: AudienceSwitchProps) {
  const second = value === OPTIONS[1].id;

  return (
    <div
      role="group"
      aria-label="¿Ya tienes placa?"
      className="relative inline-grid grid-cols-2 rounded-full bg-[var(--tt-cascara)] p-[3px] shadow-[0_0_0_1px_var(--tt-pelo)] lg:p-1"
    >
      <span
        aria-hidden="true"
        className={`absolute bottom-[3px] left-[3px] top-[3px] w-[calc(50%-3px)] rounded-full bg-tinta shadow-[0_6px_14px_-8px_rgba(0,0,0,.55)] transition-transform duration-500 ease-suave lg:bottom-1 lg:left-1 lg:top-1 lg:w-[calc(50%-4px)] ${
          second ? "translate-x-full" : "translate-x-0"
        }`}
      />
      {OPTIONS.map((option) => {
        const active = option.id === value;
        return (
          <button
            key={option.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.id)}
            className={`relative h-[30px] cursor-pointer whitespace-nowrap rounded-full px-3.5 text-[12.5px] font-semibold tracking-[.01em] transition-transform duration-200 ease-suave after:absolute after:inset-x-0 after:-inset-y-[7px] after:content-[''] active:scale-[.97] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tinta lg:h-9 lg:px-5 lg:text-[14px] lg:after:-inset-y-1 ${
              active ? "text-papel" : "text-humo hover:text-tinta"
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
