"use client";

import { useId, type Ref } from "react";

type ConsentCheckboxProps = {
  businessName: string;
  checked: boolean;
  onChange(next: boolean): void;
  error?: string;
  inputRef?: Ref<HTMLInputElement>;
};

export function ConsentCheckbox({ businessName, checked, onChange, error, inputRef }: ConsentCheckboxProps) {
  const id = useId();
  const errorId = `${id}-error`;

  return (
    <div>
      <label
        htmlFor={id}
        className={`flex min-h-[56px] cursor-pointer items-start gap-3 rounded-2xl bg-[var(--tt-cascara)] px-4 py-3.5 transition-shadow duration-300 ease-suave ${
          error ? "shadow-[inset_0_0_0_1.5px_#C8321E]" : "shadow-[inset_0_0_0_1px_var(--tt-pelo)]"
        }`}
      >
        <input
          ref={inputRef}
          id={id}
          type="checkbox"
          name="consent"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className="mt-px h-6 w-6 flex-none cursor-pointer rounded-md accent-[#0A0A0A] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tinta"
        />
        <span className="text-[15px] leading-[1.45] text-tinta">
          Acepto recibir beneficios y promociones de {businessName} por WhatsApp.
        </span>
      </label>
      {error ? (
        <p id={errorId} className="tt-subir mt-2 text-[13px] font-medium leading-[1.4] text-[#C8321E]">
          {error}
        </p>
      ) : null}
    </div>
  );
}
