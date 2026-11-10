"use client";

import { useState } from "react";
import { Check, ChevronRight, Copy, CreditCard, X } from "lucide-react";

type ProfileBankTransferButtonProps = {
  accountType: "card" | "clabe";
  accountNumber: string;
  bankName: string;
  accountHolder: string;
};

export function ProfileBankTransferButton({
  accountType,
  accountNumber,
  bankName,
  accountHolder
}: ProfileBankTransferButtonProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isCopied, setIsCopied] = useState(false);
  const accountLabel = accountType === "clabe" ? "CLABE" : "Número de tarjeta";

  async function copyAccountNumber() {
    try {
      await navigator.clipboard.writeText(accountNumber);
      setIsCopied(true);
      window.setTimeout(() => setIsCopied(false), 1800);
    } catch {
      setIsCopied(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="group grid min-h-[88px] w-full grid-cols-[64px_1fr_24px] items-center gap-4 rounded-[1.35rem] border border-white/80 bg-white px-4 py-3 text-left shadow-[0_12px_40px_rgba(15,23,42,0.07)] transition duration-200 hover:-translate-y-0.5 hover:shadow-[0_16px_48px_rgba(15,23,42,0.10)]"
      >
        <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brandSoft text-brand">
          <CreditCard size={30} aria-hidden="true" />
        </span>
        <span className="min-w-0">
          <span className="block text-xl font-bold tracking-tight text-ink">Transferencia</span>
          <span className="mt-1 block text-base leading-6 text-slateText">Consulta los datos para pagar</span>
        </span>
        <ChevronRight className="h-6 w-6 text-slateText transition group-hover:translate-x-0.5" aria-hidden="true" />
      </button>

      {isOpen ? (
        <div className="fixed inset-0 z-50 flex items-end bg-ink/40 px-4 py-5 backdrop-blur-sm sm:items-center sm:justify-center" role="dialog" aria-modal="true" aria-labelledby="bank-transfer-title">
          <button type="button" className="absolute inset-0 cursor-default" onClick={() => setIsOpen(false)} aria-label="Cerrar datos de transferencia" />
          <section className="relative z-10 w-full max-w-md rounded-[1.75rem] bg-white p-5 shadow-[0_28px_90px_rgba(15,23,42,0.24)] sm:p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brandSoft text-brand">
                  <CreditCard size={25} aria-hidden="true" />
                </span>
                <h2 id="bank-transfer-title" className="mt-4 text-2xl font-bold tracking-tight text-ink">Datos para transferencia</h2>
                <p className="mt-1 text-sm leading-6 text-slateText">Copia los datos y realiza tu transferencia desde tu banco.</p>
              </div>
              <button type="button" onClick={() => setIsOpen(false)} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slateText" aria-label="Cerrar">
                <X size={20} />
              </button>
            </div>

            <dl className="mt-6 grid gap-3">
              <TransferDetail label="Beneficiario" value={accountHolder} />
              <TransferDetail label="Banco" value={bankName} />
              <div className="rounded-2xl border border-brandBorder bg-brandSoft p-4">
                <dt className="text-xs font-bold uppercase tracking-wide text-slateText">{accountLabel}</dt>
                <dd className="mt-2 break-all font-mono text-lg font-bold text-ink">{formatAccountNumber(accountNumber)}</dd>
                <button type="button" onClick={copyAccountNumber} className="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-brand px-4 text-sm font-semibold text-white transition hover:bg-brandHover">
                  {isCopied ? <Check size={17} /> : <Copy size={17} />}
                  {isCopied ? "Copiado" : `Copiar ${accountLabel}`}
                </button>
              </div>
            </dl>
          </section>
        </div>
      ) : null}
    </>
  );
}

function TransferDetail({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-slate-50 px-4 py-3">
      <dt className="text-xs font-bold uppercase tracking-wide text-slateText">{label}</dt>
      <dd className="mt-1 text-base font-semibold text-ink">{value}</dd>
    </div>
  );
}

function formatAccountNumber(value: string) {
  return value.replace(/(\d{4})(?=\d)/g, "$1 ");
}
