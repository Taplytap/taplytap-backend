"use client";

import "@/app/pro/pro.css";
import "./capture.css";
import type { GiroId } from "@/lib/pro/giros";
import type { BenefitKind } from "@/lib/pro/capture";
import { CaptureSheet } from "./CaptureSheet";
import { LockedBenefits } from "./LockedBenefits";
import { useCaptureVisitor } from "./useCaptureVisitor";

// Nunca recibe el `value` de un beneficio: los valores solo llegan de /register o /visit.
export type CapturePageProps = {
  code: string;
  businessName: string;
  giro: GiroId;
  benefits: { id: string; kind: BenefitKind; title: string }[];
  googleReviewUrl: string | null;
};

export function CapturePage({ code, businessName, benefits }: CapturePageProps) {
  const visitor = useCaptureVisitor(code);
  const unlocked = visitor.view.step !== "checking" && visitor.view.step !== "form";

  return (
    <div className="tt-pro min-h-[100dvh] overflow-x-clip bg-tinta font-texto text-tinta">
      <main className="mx-auto flex min-h-[100dvh] w-full max-w-[440px] flex-col">
        <header className="relative overflow-hidden px-5 pb-16 pt-[max(env(safe-area-inset-top),36px)] text-white">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -right-24 -top-28 h-72 w-72 rounded-full bg-[radial-gradient(closest-side,rgba(210,255,58,.22),transparent)]"
          />
          <p className="relative flex items-center gap-2 text-[12px] font-medium uppercase tracking-[0.14em] text-white/55">
            <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-lima shadow-[0_0_0_3px_rgba(210,255,58,.18)]" />
            {unlocked ? "Beneficios desbloqueados" : "Beneficios de la casa"}
          </p>
          <h1 className="relative mt-4 break-words font-display text-[42px] leading-[1] tracking-[-0.015em]">{businessName}</h1>
          <p className="relative mt-3 max-w-[30ch] text-[16px] leading-[1.45] text-white/70">
            {unlocked ? `Tus beneficios en ${businessName}.` : `Desbloquea tus beneficios en ${businessName}.`}
          </p>
          <div className="relative mt-7">
            <LockedBenefits benefits={benefits} unlocked={unlocked} />
          </div>
        </header>
        <div className="tt-hoja relative -mt-8 flex-1 rounded-t-[32px] bg-papel px-5 pb-[max(env(safe-area-inset-bottom),40px)] pt-3 shadow-[0_-24px_40px_-24px_rgba(0,0,0,.6)]">
          <span aria-hidden="true" className="mx-auto mb-6 block h-1 w-10 rounded-full bg-[rgba(0,0,0,.12)]" />
          <CaptureSheet code={code} businessName={businessName} visitor={visitor} />
        </div>
      </main>
    </div>
  );
}
