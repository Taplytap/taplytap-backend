"use client";

import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { AddBenefitForm } from "./AddBenefitForm";
import { BenefitRow } from "./BenefitRow";
import { Bezel, SectionHeading } from "./Bezel";
import { MAX_BENEFITS, type OwnerBenefit, type Suggestion } from "./types";
import { useOwnerApi } from "./useOwnerApi";

type BenefitsEditorProps = {
  benefits: OwnerBenefit[];
  setBenefits: Dispatch<SetStateAction<OwnerBenefit[]>>;
  suggestions: Suggestion[];
  notice: string | null;
  focusRequest: number;
};

export function BenefitsEditor({ benefits, setBenefits, suggestions, notice, focusRequest }: BenefitsEditorProps) {
  const call = useOwnerApi();
  const sectionRef = useRef<HTMLElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const atMax = benefits.length >= MAX_BENEFITS;
  const existing = new Set(benefits.map((b) => b.title.toLowerCase()));
  const freshSuggestions = suggestions.filter((s) => !existing.has(s.title.toLowerCase()));

  useEffect(() => {
    if (focusRequest === 0 || !sectionRef.current) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    sectionRef.current.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    const target = titleRef.current ?? sectionRef.current.querySelector<HTMLElement>("button[role='switch']");
    target?.focus({ preventScroll: true });
  }, [focusRequest]);

  function setError(id: string, message: string | null) {
    setErrors((current) => {
      const next = { ...current };
      if (message) next[id] = message;
      else delete next[id];
      return next;
    });
  }

  async function toggle(benefit: OwnerBenefit, isActive: boolean) {
    setPendingId(benefit.id);
    setError(benefit.id, null);
    setBenefits((list) => list.map((b) => (b.id === benefit.id ? { ...b, isActive } : b)));
    const { id, kind, title, value } = benefit;
    const result = await call("PATCH", `/api/dashboard/pro/benefits/${id}`, { kind, title, value, isActive });
    setPendingId(null);
    if (!result.ok) {
      setBenefits((list) => list.map((b) => (b.id === id ? { ...b, isActive: benefit.isActive } : b)));
      if (result.status !== 401) setError(id, result.error);
    }
  }

  async function remove(benefit: OwnerBenefit) {
    setPendingId(benefit.id);
    setError(benefit.id, null);
    const result = await call("DELETE", `/api/dashboard/pro/benefits/${benefit.id}`);
    setPendingId(null);
    if (result.ok) setBenefits((list) => list.filter((b) => b.id !== benefit.id));
    else if (result.status !== 401) setError(benefit.id, result.error);
  }

  return (
    <section ref={sectionRef} aria-labelledby="tt-beneficios" className="scroll-mt-6">
      <SectionHeading
        id="tt-beneficios"
        title="Lo que desbloquean tus clientes"
        lead="Lo ven al tocar tu placa encendida y lo reciben al dejar su WhatsApp."
      />
      <Bezel className="mt-5">
        {notice ? (
          <p role="alert" className="tt-subir mb-5 rounded-2xl bg-tinta px-4 py-3 text-[14px] font-medium text-papel">
            {notice}
          </p>
        ) : null}

        {benefits.length > 0 ? (
          <ul className="divide-y divide-[var(--tt-pelo)]">
            {benefits.map((benefit) => (
              <BenefitRow
                key={benefit.id}
                benefit={benefit}
                pending={pendingId === benefit.id}
                error={errors[benefit.id] ?? null}
                onToggle={(next) => toggle(benefit, next)}
                onDelete={() => remove(benefit)}
              />
            ))}
          </ul>
        ) : (
          <p className="text-[14px] text-humo">Todavía no tienes beneficios.</p>
        )}

        <div className="mt-6 border-t border-[var(--tt-pelo)] pt-6">
          {atMax ? (
            <p className="text-[14px] font-medium">Llegaste al máximo de 6 beneficios.</p>
          ) : (
            <AddBenefitForm
              suggestions={freshSuggestions}
              titleRef={titleRef}
              onAdded={(benefit) => setBenefits((list) => [...list, benefit])}
            />
          )}
        </div>
      </Bezel>
    </section>
  );
}
