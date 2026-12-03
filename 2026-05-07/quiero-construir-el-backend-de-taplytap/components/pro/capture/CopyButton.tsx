"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { CheckIcon, CopyIcon } from "./icons";

type CopyButtonProps = {
  value: string;
  // Texto visible que se selecciona si el portapapeles no está disponible.
  targetRef: RefObject<HTMLElement>;
  label: string;
};

function selectText(element: HTMLElement | null) {
  if (!element) return;
  try {
    const selection = window.getSelection();
    selection?.removeAllRanges();
    const range = document.createRange();
    range.selectNodeContents(element);
    selection?.addRange(range);
  } catch {
    // Sin selección posible: el texto sigue visible para copiarlo a mano.
  }
}

export function CopyButton({ value, targetRef, label }: CopyButtonProps) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  async function copy() {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("sin portapapeles");
      await navigator.clipboard.writeText(value);
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      selectText(targetRef.current);
    }
  }

  return (
    <button
      type="button"
      onClick={() => void copy()}
      className={`inline-flex h-11 flex-none items-center gap-2 rounded-full px-4 text-[14px] font-semibold transition-[transform,opacity] duration-300 ease-suave active:scale-[.97] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tinta ${
        copied ? "bg-lima text-[#0A0A0A]" : "bg-tinta text-papel"
      }`}
    >
      {copied ? <CheckIcon className="h-4 w-4" /> : <CopyIcon />}
      <span aria-live="polite">
        {copied ? "Copiado" : "Copiar"}
        <span className="sr-only"> {label}</span>
      </span>
    </button>
  );
}
