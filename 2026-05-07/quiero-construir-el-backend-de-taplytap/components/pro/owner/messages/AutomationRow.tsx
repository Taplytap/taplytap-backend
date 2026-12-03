"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { ErrorText, QUIET_BUTTON } from "../Bezel";
import { MessageBubble } from "./MessageBubble";
import { MessageSwitch } from "./MessageSwitch";

type AutomationRowProps = {
  id: string;
  title: string;
  description: string;
  preview: string;
  businessName: string;
  on: boolean;
  lockedLabel: string | null;
  pending: boolean;
  error: string | null;
  onToggle(next: boolean): void;
};

function LockIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" className="h-3.5 w-3.5 flex-none">
      <rect x="3.25" y="7" width="9.5" height="6.5" rx="1.75" stroke="currentColor" strokeWidth="1.4" />
      <path d="M5.5 7V5.25a2.5 2.5 0 0 1 5 0V7" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

// Un mensaje automático: interruptor, estado y vista previa desplegable del texto exacto.
export function AutomationRow(props: AutomationRowProps) {
  const { id, title, description, preview, businessName, on, lockedLabel, pending, error, onToggle } = props;
  const [open, setOpen] = useState(false);
  const titleId = `${id}-titulo`;
  const descId = `${id}-detalle`;
  const previewId = `${id}-vista`;

  return (
    <li className="py-5 first:pt-0 last:pb-0">
      <div className="flex items-start gap-4">
        <div className="min-w-0 flex-1">
          <h3 id={titleId} className={cn("text-[16px] font-semibold leading-[1.3]", lockedLabel && "text-humo")}>
            {title}
          </h3>
          <p id={descId} className="mt-0.5 text-[14px] leading-[1.45] text-humo">
            {description}
            {pending ? <span className="sr-only"> Guardando…</span> : null}
          </p>
          {lockedLabel ? (
            <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-[var(--tt-cascara)] px-3 py-1 text-[13px] font-medium text-tinta">
              <LockIcon />
              {lockedLabel}
            </p>
          ) : null}
        </div>
        <MessageSwitch
          on={on}
          disabled={pending || lockedLabel !== null}
          labelledBy={titleId}
          describedBy={descId}
          onChange={onToggle}
        />
      </div>

      <button
        type="button"
        aria-expanded={open}
        aria-controls={previewId}
        onClick={() => setOpen((v) => !v)}
        className={cn(QUIET_BUTTON, "mt-3 h-11 gap-1.5 px-3 text-humo shadow-none hover:text-tinta")}
      >
        {open ? "Ocultar mensaje" : "Ver mensaje"}
        <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" className={cn("h-4 w-4 transition-transform duration-300 ease-suave", open && "rotate-180")}>
          <path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <div id={previewId} hidden={!open} className="tt-subir mt-2">
        {open ? <MessageBubble businessName={businessName} text={preview} /> : null}
      </div>
      <ErrorText message={error} />
    </li>
  );
}
