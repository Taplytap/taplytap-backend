"use client";

import { useState, type FormEvent } from "react";
import { Field } from "@/components/pro/Field";
import { BUSINESS_NAME_ERROR, REVIEW_URL_ERROR } from "@/lib/pro/business-input";
import { GIROS, parseGiro, type GiroId } from "@/lib/pro/giros";
import { Bezel, ErrorText, PRIMARY_BUTTON, SectionHeading } from "./Bezel";
import type { OwnerBusiness } from "./types";
import { useOwnerApi } from "./useOwnerApi";

type BusinessCardProps = {
  business: OwnerBusiness | null;
  onGiroChange(giro: GiroId): void;
};

type FieldErrors = { name?: string; googleReviewUrl?: string };

export function BusinessCard({ business, onGiroChange }: BusinessCardProps) {
  return (
    <section aria-labelledby="tt-negocio">
      <SectionHeading id="tt-negocio" title="Tu negocio" />
      <Bezel className="mt-5">
        {business ? (
          <BusinessForm business={business} onGiroChange={onGiroChange} />
        ) : (
          <p className="text-[14px] leading-[1.5] text-humo">Se crea al agregar tu primer beneficio.</p>
        )}
      </Bezel>
    </section>
  );
}

function BusinessForm({ business, onGiroChange }: { business: OwnerBusiness; onGiroChange(giro: GiroId): void }) {
  const call = useOwnerApi();
  const [name, setName] = useState(business.name);
  const [giro, setGiro] = useState<GiroId>(business.giro);
  const [reviewUrl, setReviewUrl] = useState(business.googleReviewUrl ?? "");
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  function edited<T>(setter: (value: T) => void) {
    return (value: T) => {
      setter(value);
      setSaved(false);
    };
  }

  function chooseGiro(value: string) {
    const next = parseGiro(value);
    setGiro(next);
    setSaved(false);
    onGiroChange(next);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setSaved(false);
    setError(null);
    setFieldErrors({});
    const result = await call("PATCH", "/api/dashboard/pro/business", { name, giro, googleReviewUrl: reviewUrl });
    setPending(false);
    if (result.ok) {
      setSaved(true);
      return;
    }
    if (result.status === 401) return;
    if (result.error === BUSINESS_NAME_ERROR) setFieldErrors({ name: result.error });
    else if (result.error === REVIEW_URL_ERROR) setFieldErrors({ googleReviewUrl: result.error });
    else setError(result.error);
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      <Field label="Nombre" value={name} onChange={edited(setName)} error={fieldErrors.name} maxLength={80} autoComplete="organization" />
      <div className="min-w-0">
        <label htmlFor="tt-giro" className="block text-[13px] font-medium text-humo lg:text-[14px]">
          Giro
        </label>
        <div className="relative mt-2">
          <select
            id="tt-giro"
            value={giro}
            onChange={(event) => chooseGiro(event.target.value)}
            className="block h-14 w-full cursor-pointer appearance-none rounded-2xl bg-papel pl-4 pr-11 text-[16px] text-tinta shadow-[inset_0_0_0_1px_var(--tt-pelo),0_1px_2px_rgba(0,0,0,.04)] outline-none transition-shadow duration-300 ease-suave focus:shadow-[inset_0_0_0_2px_var(--tt-tinta)]"
          >
            {GIROS.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
          <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-humo">
            <path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
      </div>
      <Field
        label="Enlace para reseñas de Google"
        type="url"
        inputMode="url"
        placeholder="https://"
        value={reviewUrl}
        onChange={edited(setReviewUrl)}
        error={fieldErrors.googleReviewUrl}
        hint="Aquí mandamos a tus clientes para dejarte una reseña."
        autoComplete="off"
      />
      <ErrorText message={error} />
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={pending} className={`${PRIMARY_BUTTON} w-full sm:w-auto`}>
          {pending ? "Guardando…" : "Guardar"}
        </button>
        <p role="status" className="text-[14px] font-medium">
          {saved ? "Guardado" : ""}
        </p>
      </div>
    </form>
  );
}
