"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowCircle, PILL_CLASS } from "@/components/pro/ArrowPill";

export function EarlyAccessSuccess({ whatsappHref, detail }: { whatsappHref: string; detail: string }) {
  const titleRef = useRef<HTMLHeadingElement>(null);

  const [opening, setOpening] = useState(true);

  useEffect(() => {
    titleRef.current?.focus();
  }, []);

  // Tras registrarse, lleva solo al WhatsApp de TaplyTap con el mensaje ya escrito.
  // Se navega en la misma pestaña porque abrir una ventana nueva sin toque del usuario se bloquea.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setOpening(false);
      window.location.href = whatsappHref;
    }, 1600);
    return () => window.clearTimeout(timer);
  }, [whatsappHref]);

  return (
    <div className="tt-subir">
      <span aria-hidden="true" className="grid h-12 w-12 place-items-center rounded-full bg-lima text-[#0A0A0A] shadow-[0_0_0_5px_var(--tt-brillo)]">
        <svg viewBox="0 0 16 16" fill="none" className="h-5 w-5">
          <path d="M3.6 8.3 6.6 11.2l5.8-6.4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      <h3
        ref={titleRef}
        tabIndex={-1}
        className="mt-5 rounded-md font-display text-[28px] leading-[1.05] tracking-[-0.01em] outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-tinta lg:text-[34px]"
      >
        Listo, estás en la lista.
      </h3>
      <p className="mt-2 max-w-[38ch] text-[16px] leading-[1.5] text-humo">{detail}</p>
      <p aria-live="polite" className="mt-3 text-[14px] leading-[1.4] text-humo">
        {opening ? "Abriendo WhatsApp con tu mensaje listo…" : "Si WhatsApp no se abrió, toca el botón."}
      </p>
      <a href={whatsappHref} target="_blank" rel="noopener noreferrer" className={`${PILL_CLASS} mt-6 w-full sm:w-auto`}>
        Escribirnos ahora
        <ArrowCircle />
      </a>
    </div>
  );
}
