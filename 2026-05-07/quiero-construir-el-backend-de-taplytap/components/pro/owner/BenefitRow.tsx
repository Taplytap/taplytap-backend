"use client";

import { useEffect, useRef, useState } from "react";
import { KindIcon } from "@/components/pro/capture/icons";
import { cn } from "@/lib/utils";
import { ErrorText, QUIET_BUTTON } from "./Bezel";
import type { OwnerBenefit } from "./types";

type BenefitRowProps = {
  benefit: OwnerBenefit;
  pending: boolean;
  error: string | null;
  onToggle(next: boolean): void;
  onDelete(): void;
};

function ActiveToggle({ on, label, disabled, onChange }: { on: boolean; label: string; disabled: boolean; onChange(next: boolean): void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className="relative grid h-11 w-14 flex-none cursor-pointer place-items-center rounded-full disabled:cursor-default disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tinta"
    >
      <span
        aria-hidden="true"
        className={`relative h-7 w-12 rounded-full transition-colors duration-300 ease-suave ${on ? "bg-lima" : "bg-[var(--tt-apagado)]"}`}
      >
        <span
          aria-hidden="true"
          className={`absolute left-[3px] top-[3px] h-[22px] w-[22px] rounded-full bg-white shadow-[0_1px_4px_rgba(0,0,0,.25)] transition-transform duration-500 ease-rebote ${
            on ? "translate-x-5" : "translate-x-0"
          }`}
        />
      </span>
    </button>
  );
}

export function BenefitRow({ benefit, pending, error, onToggle, onDelete }: BenefitRowProps) {
  const [confirming, setConfirming] = useState(false);
  const deleteRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const opened = useRef(false);

  // Al abrir la confirmación el foco va a "Cancelar" (lo seguro); al cerrarla regresa a "Borrar".
  useEffect(() => {
    if (confirming) cancelRef.current?.focus();
    else if (opened.current) deleteRef.current?.focus();
    opened.current = confirming;
  }, [confirming]);

  return (
    <li className="py-4 first:pt-0 last:pb-0">
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className={`grid h-11 w-11 flex-none place-items-center rounded-2xl transition-colors duration-300 ${
            benefit.isActive ? "bg-tinta text-lima" : "bg-[var(--tt-cascara)] text-humo"
          }`}
        >
          <KindIcon kind={benefit.kind} />
        </span>
        <div className="min-w-0 flex-1">
          <p className={`truncate text-[15px] font-semibold ${benefit.isActive ? "" : "text-humo"}`}>{benefit.title}</p>
          <p className="truncate text-[13px] text-humo">{benefit.value}</p>
        </div>
        <ActiveToggle
          on={benefit.isActive}
          label={`Activo: ${benefit.title}`}
          disabled={pending}
          onChange={onToggle}
        />
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-end gap-2">
        {confirming ? (
          <>
            <span className="mr-auto text-[14px] font-medium">¿Borrar?</span>
            <button type="button" disabled={pending} onClick={onDelete} className={cn(QUIET_BUTTON, "h-11 bg-tinta text-papel hover:bg-tinta")}>
              {pending ? "Borrando…" : "Sí, borrar"}
            </button>
            <button ref={cancelRef} type="button" disabled={pending} onClick={() => setConfirming(false)} className={cn(QUIET_BUTTON, "h-11")}>
              Cancelar
            </button>
          </>
        ) : (
          <button
            ref={deleteRef}
            type="button"
            disabled={pending}
            onClick={() => setConfirming(true)}
            aria-label={`Borrar ${benefit.title}`}
            className={cn(QUIET_BUTTON, "h-11 text-humo shadow-none hover:text-tinta")}
          >
            Borrar
          </button>
        )}
      </div>
      <ErrorText message={error} />
    </li>
  );
}
