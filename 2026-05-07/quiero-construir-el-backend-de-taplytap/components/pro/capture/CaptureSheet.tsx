"use client";

import { firstName } from "@/lib/pro/capture-visitor";
import { BenefitsReveal } from "./BenefitsReveal";
import { CaptureForm } from "./CaptureForm";
import { ReviewInvite } from "./ReviewInvite";
import type { useCaptureVisitor } from "./useCaptureVisitor";

type CaptureSheetProps = {
  code: string;
  businessName: string;
  visitor: ReturnType<typeof useCaptureVisitor>;
};

function greeting(prefix: string, name: string, suffix: string): string {
  const first = firstName(name);
  return first ? `${prefix}, ${first}.${suffix}` : `${prefix}.${suffix}`;
}

function Checking() {
  return (
    <div aria-busy="true" aria-label="Cargando" className="grid gap-4">
      <span className="block h-8 w-3/4 animate-pulse rounded-xl bg-[var(--tt-cascara)]" />
      <span className="block h-24 w-full animate-pulse rounded-[26px] bg-[var(--tt-cascara)]" />
      <span className="block h-24 w-full animate-pulse rounded-[26px] bg-[var(--tt-cascara)]" />
    </div>
  );
}

export function CaptureSheet({ code, businessName, visitor }: CaptureSheetProps) {
  const { view, onRegistered, showBenefits } = visitor;

  switch (view.step) {
    case "checking":
      return <Checking />;
    case "form":
      return <CaptureForm code={code} businessName={businessName} onRegistered={onRegistered} />;
    case "revealed":
      return <BenefitsReveal heading={greeting("Listo", view.name, " Aquí están.")} benefits={view.benefits} takeFocus />;
    case "benefits":
      return <BenefitsReveal heading={greeting("Qué gusto verte de nuevo", view.name, "")} benefits={view.benefits} takeFocus={view.focus} />;
    case "review":
      return (
        <ReviewInvite
          code={code}
          contactId={view.contactId}
          name={view.name}
          googleReviewUrl={view.googleReviewUrl}
          onContinue={showBenefits}
        />
      );
  }
}
