"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowCircle, PILL_CLASS } from "@/components/pro/ArrowPill";
import { EarlyAccessSuccess } from "@/components/pro/EarlyAccessSuccess";
import { Field } from "@/components/pro/Field";
import { StickyCta } from "@/components/pro/StickyCta";
import { useEarlyAccessSubmit } from "@/components/pro/useEarlyAccessSubmit";
import { getGoal, type GoalId } from "@/lib/pro/goals";
import type { Plan, PlanId } from "@/lib/pro/plans";
import { buildWhatsappLink } from "@/lib/pro/whatsapp-link";

type EarlyAccessFormProps = {
  goal: GoalId;
  plan: PlanId;
  plans: Plan[];
  plateCode: string | null;
  source: "base" | "anuncio";
  utm: Record<string, string>;
};

const PRO_WHATSAPP = process.env.NEXT_PUBLIC_PRO_WHATSAPP || "523327940448";

export function EarlyAccessForm({ goal, plan, plans, plateCode, source, utm }: EarlyAccessFormProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const firstFieldRef = useRef<HTMLInputElement>(null);
  const whatsappFieldRef = useRef<HTMLInputElement>(null);
  const [inView, setInView] = useState(false);
  const [businessName, setBusinessName] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [code, setCode] = useState(plateCode ?? "");
  const [website, setWebsite] = useState("");
  const { submit, submitting, done, fieldErrors, generalError, errorFocusTick, clearFieldError } = useEarlyAccessSubmit();
  const goalChip = getGoal(goal).chip;
  const planName = plans.find((p) => p.id === plan)?.name ?? plan;

  useEffect(() => {
    const element = sectionRef.current;
    if (!element || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => setInView(entries.some((entry) => entry.isIntersecting)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (errorFocusTick === 0) return;
    if (fieldErrors.businessName) firstFieldRef.current?.focus();
    else if (fieldErrors.whatsapp) whatsappFieldRef.current?.focus();
    // Solo al llegar nuevos errores del envío, no al editar (clearFieldError).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [errorFocusTick]);

  function goToForm() {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    sectionRef.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    firstFieldRef.current?.focus({ preventScroll: true });
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submit({ businessName, whatsapp, plateCode: code.trim() || null, goal, plan, source, utm, website });
  }

  return (
    <>
      <section ref={sectionRef} id="acceso" aria-labelledby="tt-acceso" className="scroll-mt-24">
        <h2 id="tt-acceso" className="font-display text-[30px] leading-[1.05] tracking-[-0.01em] lg:text-[44px]">
          Pide tu acceso anticipado
        </h2>
        <div className="mt-6 rounded-[30px] bg-[var(--tt-cascara)] p-[5px] shadow-[0_0_0_1px_var(--tt-pelo)] lg:mt-10 lg:max-w-[620px] lg:rounded-[36px] lg:p-[7px]">
          <div className="rounded-[25px] bg-papel px-5 pb-6 pt-6 shadow-[0_1px_2px_rgba(0,0,0,.04)] lg:rounded-[29px] lg:px-8 lg:pb-8 lg:pt-8">
            {done ? (
              <EarlyAccessSuccess
                whatsappHref={buildWhatsappLink({ phone: PRO_WHATSAPP, businessName: businessName.trim(), goalChip, planName })}
              />
            ) : (
              <form noValidate onSubmit={onSubmit} className="relative grid gap-5">
                <Field
                  inputRef={firstFieldRef}
                  label="Nombre de tu negocio"
                  name="businessName"
                  autoComplete="organization"
                  value={businessName}
                  onChange={(next) => { setBusinessName(next); clearFieldError("businessName"); }}
                  error={fieldErrors.businessName}
                />
                <Field
                  inputRef={whatsappFieldRef}
                  label="Tu WhatsApp"
                  name="whatsapp"
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel"
                  value={whatsapp}
                  onChange={(next) => { setWhatsapp(next); clearFieldError("whatsapp"); }}
                  error={fieldErrors.whatsapp}
                />
                <Field
                  label="Código de tu placa (opcional)"
                  name="plateCode"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  value={code}
                  onChange={setCode}
                  hint="Está en el enlace de tu placa. Si no lo tienes, déjalo vacío."
                />
                <div aria-hidden="true" className="absolute left-[-10000px] top-auto h-px w-px overflow-hidden">
                  <input
                    type="text"
                    name="website"
                    tabIndex={-1}
                    autoComplete="off"
                    aria-hidden="true"
                    value={website}
                    onChange={(event) => setWebsite(event.target.value)}
                  />
                </div>
                <div className="grid gap-3 border-t border-[var(--tt-pelo)] pt-5">
                  <p aria-live="polite" className="text-[14px] leading-[1.45] text-humo">
                    Objetivo: <b className="font-semibold text-tinta">{goalChip}</b> · Plan:{" "}
                    <b className="font-semibold text-tinta">{planName}</b>
                  </p>
                  {generalError ? (
                    <p role="alert" className="tt-subir rounded-2xl bg-[rgba(200,50,30,.08)] px-4 py-3 text-[14px] font-medium leading-[1.4] text-[#C8321E]">
                      {generalError}
                    </p>
                  ) : null}
                  <button type="submit" disabled={submitting} className={`${PILL_CLASS} w-full disabled:cursor-wait disabled:opacity-70`}>
                    {submitting ? "Enviando…" : "Quiero acceso anticipado"}
                    <ArrowCircle />
                  </button>
                  <p className="text-[13px] leading-[1.5] text-humo">
                    Acceso anticipado: te avisamos cuando tu placa pueda encenderse. Sin cobros hoy.
                  </p>
                </div>
              </form>
            )}
          </div>
        </div>
      </section>
      <StickyCta hidden={inView || done} onClick={goToForm} />
    </>
  );
}
