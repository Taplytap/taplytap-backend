"use client";

import { ArrowCircle, PILL_CLASS } from "@/components/pro/ArrowPill";
import { firstName } from "@/lib/pro/capture-visitor";
import { PrivateFeedback } from "./PrivateFeedback";

type ReviewInviteProps = {
  code: string;
  contactId: string;
  name: string;
  googleReviewUrl: string;
  onContinue(): void;
};

// El botón de Google se muestra a todos, siempre; el comentario privado es aparte y opcional.
export function ReviewInvite({ code, contactId, name, googleReviewUrl, onContinue }: ReviewInviteProps) {
  const first = firstName(name);

  return (
    <section aria-labelledby="tt-resena" className="tt-subir">
      {first ? <p className="text-[15px] font-medium text-humo">Qué gusto verte de nuevo, {first}.</p> : null}
      <h2 id="tt-resena" className="mt-1 font-display text-[30px] leading-[1.05] tracking-[-0.01em] text-tinta">
        ¿Nos dejas una reseña en Google?
      </h2>
      <a href={googleReviewUrl} target="_blank" rel="noopener noreferrer" className={`${PILL_CLASS} mt-6 w-full`}>
        Dejar mi reseña
        <ArrowCircle />
      </a>
      <div className="mt-7 border-t border-[var(--tt-pelo)] pt-6">
        <PrivateFeedback code={code} contactId={contactId} />
      </div>
      <button
        type="button"
        onClick={onContinue}
        className="mx-auto mt-5 flex min-h-[44px] items-center rounded-md px-2 text-[15px] font-semibold text-tinta underline decoration-[var(--tt-humo)] underline-offset-4 hover:decoration-tinta focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tinta"
      >
        Ver mis beneficios
      </button>
    </section>
  );
}
