"use client";

import { KindIcon } from "@/components/pro/capture/icons";
import type { BenefitKind } from "@/lib/pro/capture";
import { KIND_OPTIONS } from "./types";

type KindPickerProps = {
  value: BenefitKind;
  onChange(next: BenefitKind): void;
  error?: string;
};

// Selector segmentado del tipo de beneficio: radios nativos, flechas del teclado incluidas.
export function KindPicker({ value, onChange, error }: KindPickerProps) {
  return (
    <fieldset className="min-w-0">
      <legend className="text-[13px] font-medium text-humo lg:text-[14px]">Tipo</legend>
      <div className="mt-2 grid grid-cols-4 gap-1 rounded-[18px] bg-[var(--tt-cascara)] p-1 shadow-[0_0_0_1px_var(--tt-pelo)]">
        {KIND_OPTIONS.map((option) => {
          const active = option.id === value;
          return (
            <label
              key={option.id}
              className={`relative flex min-h-12 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-[14px] text-[12.5px] font-semibold transition-colors duration-300 ease-suave has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-tinta ${
                active ? "bg-tinta text-papel shadow-[0_6px_14px_-8px_rgba(0,0,0,.55)]" : "text-humo hover:text-tinta"
              }`}
            >
              <input
                type="radio"
                name="tt-tipo-beneficio"
                value={option.id}
                checked={active}
                onChange={() => onChange(option.id)}
                className="sr-only"
              />
              <KindIcon kind={option.id} className="h-[18px] w-[18px]" />
              {option.label}
            </label>
          );
        })}
      </div>
      {error ? <p className="mt-2 text-[13px] font-medium text-[#C8321E]">{error}</p> : null}
    </fieldset>
  );
}
