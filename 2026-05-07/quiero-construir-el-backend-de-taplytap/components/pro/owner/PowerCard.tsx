"use client";

import { PowerSwitch } from "@/components/pro/PowerSwitch";
import { Bezel, ErrorText } from "./Bezel";
import type { OwnerPlate } from "./types";

type PowerCardProps = {
  plate: OwnerPlate;
  hasActiveBenefits: boolean;
  pending: boolean;
  error: string | null;
  onToggle(next: boolean): void;
};

function ExternalIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" className="h-3.5 w-3.5">
      <path d="M6 3.5H3.5v9h9V10M9 3.5h3.5V7M12.3 3.7 7.5 8.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function PowerCard({ plate, hasActiveBenefits, pending, error, onToggle }: PowerCardProps) {
  const nameId = `tt-placa-${plate.code}`;
  const stateId = `tt-placa-estado-${plate.code}`;
  const sendsToGoogle = plate.on && !hasActiveBenefits;

  return (
    <Bezel>
      <article aria-labelledby={nameId} className="flex h-full flex-col">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h3 id={nameId} className="truncate font-display text-[22px] leading-[1.1] tracking-[-0.01em]">
              {plate.businessName}
            </h3>
            <p className="mt-1 text-[13px] text-humo">
              Placa <span className="font-mono text-tinta">{plate.code}</span>
            </p>
          </div>
          <fieldset disabled={pending} aria-describedby={stateId} aria-labelledby={nameId} className="flex-none disabled:opacity-60">
            <PowerSwitch on={plate.on} onChange={onToggle} />
          </fieldset>
        </div>

        <p id={stateId} aria-live="polite" className="mt-5 flex items-center gap-2.5 text-[15px] font-medium">
          <span
            aria-hidden="true"
            className={`h-2.5 w-2.5 flex-none rounded-full transition-[background-color,box-shadow] duration-500 ease-suave ${
              plate.on ? "bg-lima shadow-[0_0_0_4px_var(--tt-brillo)]" : "bg-[var(--tt-apagado)]"
            }`}
          />
          {pending ? "Guardando…" : plate.on ? "Encendida · Junta clientes" : "Apagada · Manda directo a Google"}
        </p>

        {sendsToGoogle ? (
          <p className="mt-2 rounded-2xl bg-[#FFF4E5] px-3.5 py-2.5 text-[13px] font-medium leading-[1.4] text-[#8A4B00]">
            Sin beneficios activos, esta placa manda a Google.
          </p>
        ) : null}

        <div className="mt-2">
          <ErrorText message={error} />
        </div>

        {plate.on ? (
          <a
            href={`/user/${plate.code}`}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-auto inline-flex min-h-11 items-center gap-1.5 self-start rounded-full pt-2 text-[14px] font-semibold text-tinta underline decoration-[var(--tt-pelo)] decoration-2 underline-offset-4 transition-colors hover:decoration-tinta focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tinta"
          >
            Ver cómo la ven tus clientes
            <ExternalIcon />
            <span className="sr-only">(se abre en otra pestaña)</span>
          </a>
        ) : null}
      </article>
    </Bezel>
  );
}
