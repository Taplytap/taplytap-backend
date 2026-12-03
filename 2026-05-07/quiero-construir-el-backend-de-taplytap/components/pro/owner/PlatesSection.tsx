"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Bezel, SectionHeading } from "./Bezel";
import { PowerCard } from "./PowerCard";
import { PowerExplainer } from "./PowerExplainer";
import type { OwnerPlate } from "./types";
import { useOwnerApi } from "./useOwnerApi";

type PlatesSectionProps = {
  plates: OwnerPlate[];
  hasActiveBenefits: boolean;
  onNeedsBenefit(message?: string): void;
};

const NO_BENEFITS = "Agrega al menos un beneficio para encender.";

export function PlatesSection({ plates: initialPlates, hasActiveBenefits, onNeedsBenefit }: PlatesSectionProps) {
  const call = useOwnerApi();
  const [plates, setPlates] = useState(initialPlates);
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const [explaining, setExplaining] = useState<OwnerPlate | null>(null);

  useEffect(() => setPlates(initialPlates), [initialPlates]);

  async function setMode(code: string, on: boolean) {
    setPending((p) => ({ ...p, [code]: true }));
    setErrors((e) => ({ ...e, [code]: null }));
    setPlates((list) => list.map((p) => (p.code === code ? { ...p, on } : p)));
    const result = await call("PATCH", `/api/dashboard/qr-codes/${code}/mode`, { mode: on ? "capture" : "review" });
    setPending((p) => ({ ...p, [code]: false }));
    if (result.ok) return;
    setPlates((list) => list.map((p) => (p.code === code ? { ...p, on: !on } : p)));
    if (result.status === 401) return;
    setErrors((e) => ({ ...e, [code]: result.error }));
    if (result.error === NO_BENEFITS) onNeedsBenefit(result.error);
  }

  function onToggle(plate: OwnerPlate, next: boolean) {
    if (!next) {
      void setMode(plate.code, false);
      return;
    }
    if (!hasActiveBenefits) {
      onNeedsBenefit();
      return;
    }
    setExplaining(plate);
  }

  return (
    <section aria-labelledby="tt-placas">
      <SectionHeading id="tt-placas" title="Tus placas" lead="Enciéndela para que tus clientes te dejen su WhatsApp a cambio de tus beneficios." />
      {plates.length === 0 ? (
        <Bezel className="mt-5">
          <p className="text-[15px] font-medium">Todavía no tienes placas activas.</p>
          <Link
            href="/dashboard"
            className="mt-3 inline-flex min-h-11 items-center text-[14px] font-semibold underline decoration-[var(--tt-pelo)] decoration-2 underline-offset-4 hover:decoration-tinta focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tinta"
          >
            Ir a Mis placas
          </Link>
        </Bezel>
      ) : (
        <ul className="mt-5 grid gap-4 lg:grid-cols-2 lg:gap-5">
          {plates.map((plate) => (
            <li key={plate.code} className="min-w-0">
              <PowerCard
                plate={plate}
                hasActiveBenefits={hasActiveBenefits}
                pending={pending[plate.code] === true}
                error={errors[plate.code] ?? null}
                onToggle={(next) => onToggle(plate, next)}
              />
            </li>
          ))}
        </ul>
      )}
      {explaining ? (
        <PowerExplainer
          plateName={explaining.businessName}
          onCancel={() => setExplaining(null)}
          onConfirm={() => {
            const code = explaining.code;
            setExplaining(null);
            void setMode(code, true);
          }}
        />
      ) : null}
    </section>
  );
}
