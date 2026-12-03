"use client";

import { useEffect, useState } from "react";
import { GIROS, type GiroId } from "@/lib/pro/giros";
import { BenefitsEditor } from "./BenefitsEditor";
import { BusinessCard } from "./BusinessCard";
import { PlatesSection } from "./PlatesSection";
import type { OwnerBenefit, OwnerBusiness, OwnerPlate } from "./types";

type OwnerPanelProps = {
  plates: OwnerPlate[];
  benefits: OwnerBenefit[];
  business: OwnerBusiness | null;
};

const NEEDS_BENEFIT = "Agrega al menos un beneficio para encender.";

// Estado compartido del panel: los beneficios activos deciden si una placa puede encenderse
// y si una placa encendida en realidad manda a Google (R5). El servidor sigue mandando.
export function OwnerPanel({ plates, benefits: initialBenefits, business }: OwnerPanelProps) {
  const [benefits, setBenefits] = useState(initialBenefits);
  const [giro, setGiro] = useState<GiroId>(business?.giro ?? "otro");
  const [notice, setNotice] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState(0);
  const hasActiveBenefits = benefits.some((b) => b.isActive);

  const savedGiro = business?.giro;

  useEffect(() => setBenefits(initialBenefits), [initialBenefits]);
  useEffect(() => {
    if (savedGiro) setGiro(savedGiro);
  }, [savedGiro]);
  useEffect(() => {
    if (hasActiveBenefits) setNotice(null);
  }, [hasActiveBenefits]);

  function askForBenefit(message: string = NEEDS_BENEFIT) {
    setNotice(message);
    setFocusRequest((n) => n + 1);
  }

  const suggestions = GIROS.find((g) => g.id === giro)?.suggestedBenefits ?? [];

  return (
    <div className="grid gap-12 lg:gap-14">
      <PlatesSection plates={plates} hasActiveBenefits={hasActiveBenefits} onNeedsBenefit={askForBenefit} />
      <div className="grid gap-12 lg:grid-cols-12 lg:gap-8">
        <div className="min-w-0 lg:col-span-7">
          <BenefitsEditor
            benefits={benefits}
            setBenefits={setBenefits}
            suggestions={suggestions}
            notice={notice}
            focusRequest={focusRequest}
          />
        </div>
        <div className="min-w-0 lg:col-span-5">
          <BusinessCard business={business} onGiroChange={setGiro} />
        </div>
      </div>
    </div>
  );
}
