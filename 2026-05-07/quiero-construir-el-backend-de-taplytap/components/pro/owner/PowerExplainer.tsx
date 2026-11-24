"use client";

import { useEffect, useRef, type KeyboardEvent } from "react";
import { LIMA_BUTTON, QUIET_BUTTON } from "./Bezel";

type PowerExplainerProps = {
  plateName: string;
  onConfirm(): void;
  onCancel(): void;
};

const POINTS = [
  "Tus clientes verán tus beneficios y dejarán su WhatsApp.",
  "La reseña de Google se pide cuando regresan.",
  "Puedes apagarla cuando quieras y vuelve a mandar directo a Google.",
];

const FOCUSABLE = "button:not([disabled]), a[href], input:not([disabled]), [tabindex]:not([tabindex='-1'])";

// Hoja inferior en móvil, diálogo centrado en escritorio. Atrapa el foco y lo regresa al cerrar.
export function PowerExplainer({ plateName, onConfirm, onCancel }: PowerExplainerProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    confirmRef.current?.focus();
    return () => {
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, []);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      onCancel();
      return;
    }
    if (event.key !== "Tab" || !panelRef.current) return;
    const items = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6" onKeyDown={onKeyDown}>
      <div aria-hidden="true" onClick={onCancel} className="absolute inset-0 bg-[rgba(10,10,10,.42)] backdrop-blur-[2px]" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tt-explicacion-titulo"
        aria-describedby="tt-explicacion-placa"
        className="tt-subir relative w-full max-w-[440px] rounded-t-[30px] bg-papel px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-3 shadow-[0_-24px_60px_-30px_rgba(0,0,0,.5)] sm:rounded-[30px] sm:px-7 sm:pb-7 sm:pt-7"
      >
        <span aria-hidden="true" className="mx-auto mb-5 block h-1 w-10 rounded-full bg-[var(--tt-apagado)] sm:hidden" />
        <p id="tt-explicacion-placa" className="text-[13px] font-medium text-humo">
          {plateName}
        </p>
        <h2 id="tt-explicacion-titulo" className="mt-1 font-display text-[28px] leading-[1.05] tracking-[-0.01em]">
          Qué cambia al encender
        </h2>
        <ol className="mt-5 grid gap-3">
          {POINTS.map((point, index) => (
            <li key={point} className="flex gap-3 rounded-2xl bg-[var(--tt-cascara)] p-4 text-[15px] leading-[1.45]">
              <span
                aria-hidden="true"
                className="grid h-6 w-6 flex-none place-items-center rounded-full bg-tinta text-[12px] font-semibold text-papel"
              >
                {index + 1}
              </span>
              {point}
            </li>
          ))}
        </ol>
        <div className="mt-6 grid gap-2 sm:flex sm:flex-row-reverse">
          <button
            ref={confirmRef}
            type="button"
            onClick={onConfirm}
            className={`${LIMA_BUTTON} w-full sm:flex-1`}
          >
            Encender
          </button>
          <button type="button" onClick={onCancel} className={`${QUIET_BUTTON} h-14 w-full sm:flex-1`}>
            Ahora no
          </button>
        </div>
      </div>
    </div>
  );
}
