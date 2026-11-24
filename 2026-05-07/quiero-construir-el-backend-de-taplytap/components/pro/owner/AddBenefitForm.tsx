"use client";

import { useRef, useState, type FormEvent, type Ref } from "react";
import { Field } from "@/components/pro/Field";
import type { BenefitKind } from "@/lib/pro/capture";
import { ErrorText, PRIMARY_BUTTON } from "./Bezel";
import { KindPicker } from "./KindPicker";
import { VALUE_FIELD, type OwnerBenefit } from "./types";
import { useOwnerApi } from "./useOwnerApi";

type AddBenefitFormProps = {
  suggestions: { kind: BenefitKind; title: string }[];
  titleRef: Ref<HTMLInputElement>;
  onAdded(benefit: OwnerBenefit): void;
};

export function AddBenefitForm({ suggestions, titleRef, onAdded }: AddBenefitFormProps) {
  const call = useOwnerApi();
  const valueRef = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<BenefitKind>("wifi");
  const [title, setTitle] = useState("");
  const [value, setValue] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const valueField = VALUE_FIELD[kind];

  function applySuggestion(suggestion: { kind: BenefitKind; title: string }) {
    setKind(suggestion.kind);
    setTitle(suggestion.title);
    setFieldErrors({});
    valueRef.current?.focus();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError(null);
    setFieldErrors({});
    const result = await call("POST", "/api/dashboard/pro/benefits", { kind, title, value, isActive: true });
    setPending(false);
    if (!result.ok) {
      if (result.status === 401) return;
      setError(result.error);
      setFieldErrors(result.fieldErrors);
      return;
    }
    const created = result.data.benefit as OwnerBenefit | undefined;
    if (created) onAdded(created);
    setTitle("");
    setValue("");
  }

  return (
    <form onSubmit={submit} noValidate aria-labelledby="tt-agregar" className="grid gap-4">
      <h3 id="tt-agregar" className="font-display text-[20px] leading-none">
        Agregar beneficio
      </h3>

      {suggestions.length > 0 ? (
        <div>
          <p id="tt-sugeridos" className="text-[13px] font-medium text-humo">Sugeridos para tu giro</p>
          <ul aria-labelledby="tt-sugeridos" className="mt-2 flex flex-wrap gap-2">
            {suggestions.map((suggestion) => (
              <li key={suggestion.title}>
                <button
                  type="button"
                  onClick={() => applySuggestion(suggestion)}
                  className="inline-flex min-h-11 cursor-pointer items-center rounded-full bg-[var(--tt-cascara)] px-4 text-[14px] font-medium shadow-[inset_0_0_0_1px_var(--tt-pelo)] transition-transform duration-200 ease-suave active:scale-[.97] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tinta"
                >
                  + {suggestion.title}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <KindPicker value={kind} onChange={setKind} error={fieldErrors.kind} />
      <Field label="Título" value={title} onChange={setTitle} error={fieldErrors.title} maxLength={60} inputRef={titleRef} autoComplete="off" />
      <Field
        label={valueField.label}
        value={value}
        onChange={setValue}
        error={fieldErrors.value}
        placeholder={valueField.placeholder}
        inputMode={kind === "menu" ? "url" : undefined}
        maxLength={500}
        inputRef={valueRef}
        autoComplete="off"
      />
      <ErrorText message={error} />
      <button type="submit" disabled={pending} className={`${PRIMARY_BUTTON} w-full sm:w-auto sm:justify-self-start`}>
        {pending ? "Agregando…" : "Agregar beneficio"}
      </button>
    </form>
  );
}
