"use client";

import { ArrowCircle, PILL_CLASS } from "@/components/pro/ArrowPill";

type EarlyAccessFooterProps = {
  goalChip: string;
  planName: string;
  generalError: string | null;
  submitting: boolean;
  cta: string;
  notice: string;
  showStoreLink: boolean;
};

const STORE_URL = "https://taplytap.io";

export function EarlyAccessFooter({ goalChip, planName, generalError, submitting, cta, notice, showStoreLink }: EarlyAccessFooterProps) {
  return (
    <div className="grid gap-3 border-t border-[var(--tt-pelo)] pt-5">
      <p aria-live="polite" className="text-[14px] leading-[1.45] text-humo">
        Objetivo: <b className="font-semibold text-tinta">{goalChip}</b> · Plan:{" "}
        <b className="font-semibold text-tinta">{planName}</b>
      </p>
      {generalError ? (
        <p role="alert" className="tt-subir rounded-2xl bg-[rgba(200,50,30,.08)] px-4 py-3 text-[14px] font-medium leading-[1.4] text-[#C8321E]">
          {generalError}
        </p>
      ) : null}
      <button type="submit" disabled={submitting} className={`${PILL_CLASS} w-full disabled:cursor-wait disabled:opacity-70`}>
        {submitting ? "Enviando…" : cta}
        <ArrowCircle />
      </button>
      <p className="text-[13px] leading-[1.5] text-humo">{notice}</p>
      {showStoreLink ? (
        <a
          href={STORE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="-my-2 inline-flex min-h-[44px] items-center justify-self-start rounded-md text-[14px] font-medium text-tinta underline decoration-[var(--tt-humo)] underline-offset-4 hover:decoration-tinta focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tinta"
        >
          Ver las placas en la tienda
        </a>
      ) : null}
    </div>
  );
}
