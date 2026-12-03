"use client";

import { SEGMENTS, type ContactSegment } from "@/lib/pro/contacts";

type SegmentPickerProps = {
  value: ContactSegment;
  counts: Record<ContactSegment, number>;
  disabled: boolean;
  onChange(next: ContactSegment): void;
};

// Control segmentado con radios nativos: flechas del teclado, foco visible y lectores de pantalla.
export function SegmentPicker({ value, counts, disabled, onChange }: SegmentPickerProps) {
  return (
    <fieldset disabled={disabled} className="min-w-0">
      <legend className="text-[14px] font-semibold">¿A quién se lo envías?</legend>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        {SEGMENTS.map((segment) => {
          const id = `tt-segmento-${segment.id}`;
          return (
            <div key={segment.id} className="min-w-0">
              <input
                id={id}
                type="radio"
                name="tt-segmento"
                value={segment.id}
                checked={value === segment.id}
                onChange={() => onChange(segment.id)}
                className="peer sr-only"
              />
              <label
                htmlFor={id}
                className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-full px-4 py-2 text-left text-[14px] font-semibold text-tinta shadow-[inset_0_0_0_1px_var(--tt-pelo)] transition-[background-color,color] duration-200 ease-suave hover:bg-[var(--tt-cascara)] peer-checked:bg-tinta peer-checked:text-papel peer-checked:hover:bg-tinta peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-tinta peer-disabled:cursor-default peer-disabled:opacity-60 sm:w-auto sm:justify-start"
              >
                <span className="min-w-0 leading-[1.2]">{segment.label}</span>
                <span className="flex-none tabular-nums opacity-70">{counts[segment.id]}</span>
              </label>
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}
