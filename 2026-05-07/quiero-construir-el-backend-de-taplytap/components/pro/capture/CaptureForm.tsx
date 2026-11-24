"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowCircle, PILL_CLASS } from "@/components/pro/ArrowPill";
import { Field } from "@/components/pro/Field";
import type { RevealedBenefit } from "@/lib/pro/capture-visitor";
import { ConsentCheckbox } from "./ConsentCheckbox";
import { FIELD_ORDER, useCaptureRegister, type FieldName } from "./useCaptureRegister";

type CaptureFormProps = {
  code: string;
  businessName: string;
  onRegistered(contactId: string | null, name: string, benefits: RevealedBenefit[]): void;
};

function localToday(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function CaptureForm({ code, businessName, onRegistered }: CaptureFormProps) {
  const [name, setName] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [email, setEmail] = useState("");
  const [birthday, setBirthday] = useState("");
  const [consent, setConsent] = useState(false);
  const [honeypot, setHoneypot] = useState("");
  const refs = {
    name: useRef<HTMLInputElement>(null),
    whatsapp: useRef<HTMLInputElement>(null),
    email: useRef<HTMLInputElement>(null),
    birthday: useRef<HTMLInputElement>(null),
    consent: useRef<HTMLInputElement>(null),
  };
  const { submit, submitting, fieldErrors, generalError, errorFocusTick, clearFieldError } = useCaptureRegister(
    code,
    (contactId, benefits) => onRegistered(contactId, name.trim(), benefits),
  );

  useEffect(() => {
    if (errorFocusTick === 0) return;
    const first = FIELD_ORDER.find((field) => fieldErrors[field]);
    if (first) refs[first].current?.focus();
    // Solo al llegar nuevos errores del envío, no al editar (clearFieldError).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [errorFocusTick]);

  function edit(field: FieldName, set: (next: string) => void) {
    return (next: string) => {
      set(next);
      clearFieldError(field);
    };
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submit({ name, whatsapp, email, birthday, consent, tt_hp_extra: honeypot });
  }

  return (
    <form noValidate onSubmit={onSubmit} className="relative grid gap-5">
      <Field inputRef={refs.name} label="Tu nombre" name="name" autoComplete="given-name" autoCapitalize="words" maxLength={80} value={name} onChange={edit("name", setName)} error={fieldErrors.name} />
      <Field inputRef={refs.whatsapp} label="Tu WhatsApp" name="whatsapp" type="tel" inputMode="numeric" autoComplete="tel-national" placeholder="10 dígitos" value={whatsapp} onChange={edit("whatsapp", setWhatsapp)} error={fieldErrors.whatsapp} />
      <Field inputRef={refs.email} label="Correo (opcional)" name="email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} maxLength={120} value={email} onChange={edit("email", setEmail)} error={fieldErrors.email} />
      <Field inputRef={refs.birthday} label="Cumpleaños (opcional)" name="birthday" type="date" min="1900-01-01" max={localToday()} value={birthday} onChange={edit("birthday", setBirthday)} error={fieldErrors.birthday} />
      <ConsentCheckbox
        inputRef={refs.consent}
        businessName={businessName}
        checked={consent}
        onChange={(next) => { setConsent(next); clearFieldError("consent"); }}
        error={fieldErrors.consent}
      />
      <div aria-hidden="true" className="absolute left-[-10000px] top-auto h-px w-px overflow-hidden">
        <input type="text" name="tt_hp_extra" tabIndex={-1} autoComplete="off" aria-hidden="true" value={honeypot} onChange={(event) => setHoneypot(event.target.value)} />
      </div>
      <div className="grid gap-3 pt-1">
        {generalError ? (
          <p role="alert" className="tt-subir rounded-2xl bg-[rgba(200,50,30,.08)] px-4 py-3 text-[14px] font-medium leading-[1.4] text-[#C8321E]">
            {generalError}
          </p>
        ) : null}
        <button type="submit" disabled={submitting} className={`${PILL_CLASS} w-full disabled:cursor-wait disabled:opacity-70`}>
          {submitting ? "Desbloqueando…" : "Desbloquear mis beneficios"}
          <ArrowCircle />
        </button>
        <p className="text-center text-[13px] leading-[1.5] text-humo">Tus datos solo se comparten con {businessName}.</p>
      </div>
    </form>
  );
}
