"use client";

import { useRef } from "react";
import { ArrowCircle, PILL_CLASS } from "@/components/pro/ArrowPill";
import type { RevealedBenefit } from "@/lib/pro/capture-visitor";
import { CopyButton } from "./CopyButton";
import { KindIcon } from "./icons";

function isHttps(value: string): boolean {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function CopyableValue({ benefit }: { benefit: RevealedBenefit }) {
  const valueRef = useRef<HTMLParagraphElement>(null);
  const isWifi = benefit.kind === "wifi";

  return (
    <div className="mt-4 grid gap-3">
      {isWifi ? <p className="text-[12px] font-medium uppercase tracking-[0.08em] text-humo">Contraseña</p> : null}
      <div className="flex items-center justify-between gap-3">
        <p
          ref={valueRef}
          className={`min-w-0 select-all break-words font-mono text-tinta ${
            isWifi
              ? "text-[22px] font-semibold leading-[1.2] tracking-[0.02em]"
              : "rounded-xl border border-dashed border-[rgba(0,0,0,.22)] bg-[var(--tt-cascara)] px-3 py-2 text-[17px] font-semibold leading-[1.3] tracking-[0.04em]"
          }`}
        >
          {benefit.value}
        </p>
        <CopyButton value={benefit.value} targetRef={valueRef} label={isWifi ? "contraseña" : benefit.title} />
      </div>
    </div>
  );
}

export function RevealCard({ benefit, index }: { benefit: RevealedBenefit; index: number }) {
  const showMenuLink = benefit.kind === "menu" && isHttps(benefit.value);

  return (
    <li className="tt-abrir" style={{ animationDelay: `${120 + index * 140}ms` }}>
      <div className="rounded-[26px] bg-[var(--tt-cascara)] p-[5px] shadow-[0_0_0_1px_var(--tt-pelo)]">
        <div className="rounded-[21px] bg-papel p-4 shadow-[0_1px_2px_rgba(0,0,0,.04)]">
          <div className="flex items-center gap-3">
            <span aria-hidden="true" className="grid h-10 w-10 flex-none place-items-center rounded-[14px] bg-tinta text-lima">
              <KindIcon kind={benefit.kind} className="h-[21px] w-[21px]" />
            </span>
            <h3 className="min-w-0 text-[16px] font-semibold leading-[1.3] text-tinta">{benefit.title}</h3>
          </div>
          {showMenuLink ? (
            <a href={benefit.value} target="_blank" rel="noopener noreferrer" className={`${PILL_CLASS} mt-4 w-full`}>
              Ver menú
              <ArrowCircle />
            </a>
          ) : (
            <CopyableValue benefit={benefit} />
          )}
        </div>
      </div>
    </li>
  );
}
