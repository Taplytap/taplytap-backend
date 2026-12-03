"use client";

import { useEffect, useRef } from "react";
import type { RevealedBenefit } from "@/lib/pro/capture-visitor";
import { RevealCard } from "./RevealCard";

type BenefitsRevealProps = {
  heading: string;
  benefits: RevealedBenefit[];
  // Al llegar desde una acción (registro o "Ver mis beneficios") se mueve el foco al título.
  takeFocus: boolean;
};

export function BenefitsReveal({ heading, benefits, takeFocus }: BenefitsRevealProps) {
  const titleRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const title = titleRef.current;
    if (!takeFocus || !title) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    title.focus({ preventScroll: true });
    title.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  }, [takeFocus]);

  return (
    <section aria-labelledby="tt-beneficios" className="scroll-mt-6">
      <h2
        id="tt-beneficios"
        ref={titleRef}
        tabIndex={-1}
        className="tt-subir rounded-md font-display text-[30px] leading-[1.05] tracking-[-0.01em] text-tinta outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-tinta"
      >
        {heading}
      </h2>
      {benefits.length > 0 ? (
        <ul className="mt-6 grid gap-3">
          {benefits.map((benefit, index) => (
            <RevealCard key={benefit.id} benefit={benefit} index={index} />
          ))}
        </ul>
      ) : null}
    </section>
  );
}
