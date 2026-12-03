"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { QUIET_BUTTON } from "../Bezel";

type ConfirmBarProps = {
  question: string;
  confirmLabel: string;
  cancelLabel: string;
  pendingLabel: string;
  pending: boolean;
  onConfirm(): void;
  onCancel(): void;
};

// Confirmación en línea (sin window.confirm). Al abrir, el foco va a la opción segura.
export function ConfirmBar({ question, confirmLabel, cancelLabel, pendingLabel, pending, onConfirm, onCancel }: ConfirmBarProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    cancelRef.current?.focus();
  }, []);

  return (
    <div role="group" aria-label={question} className="tt-subir flex flex-wrap items-center gap-2 rounded-2xl bg-[var(--tt-cascara)] p-3">
      <p className="mr-auto min-w-0 px-1 text-[15px] font-semibold">{question}</p>
      <button type="button" disabled={pending} onClick={onConfirm} className={cn(QUIET_BUTTON, "h-11 bg-tinta text-papel hover:bg-tinta")}>
        {pending ? pendingLabel : confirmLabel}
      </button>
      <button ref={cancelRef} type="button" disabled={pending} onClick={onCancel} className={cn(QUIET_BUTTON, "h-11 bg-papel")}>
        {cancelLabel}
      </button>
    </div>
  );
}
