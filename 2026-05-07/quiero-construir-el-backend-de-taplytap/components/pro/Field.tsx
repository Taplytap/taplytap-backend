"use client";

import { useId, type InputHTMLAttributes, type Ref } from "react";

type FieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "className" | "value" | "onChange"> & {
  label: string;
  value: string;
  onChange(next: string): void;
  error?: string;
  hint?: string;
  inputRef?: Ref<HTMLInputElement>;
};

export function Field({ label, value, onChange, error, hint, inputRef, ...inputProps }: FieldProps) {
  const id = useId();
  const hintId = `${id}-ayuda`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ");

  return (
    <div className="min-w-0">
      <label htmlFor={id} className="block text-[13px] font-medium text-humo lg:text-[14px]">
        {label}
      </label>
      <input
        {...inputProps}
        ref={inputRef}
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        className={`mt-2 block h-14 w-full min-w-0 appearance-none rounded-2xl bg-papel px-4 text-[16px] text-tinta outline-none transition-shadow duration-300 ease-suave placeholder:text-humo focus:shadow-[inset_0_0_0_2px_var(--tt-tinta)] ${
          error
            ? "shadow-[inset_0_0_0_1.5px_#C8321E]"
            : "shadow-[inset_0_0_0_1px_var(--tt-pelo),0_1px_2px_rgba(0,0,0,.04)]"
        }`}
      />
      {hint ? (
        <p id={hintId} className="mt-2 text-[13px] leading-[1.45] text-humo">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="tt-subir mt-2 text-[13px] font-medium leading-[1.4] text-[#C8321E]">
          {error}
        </p>
      ) : null}
    </div>
  );
}
