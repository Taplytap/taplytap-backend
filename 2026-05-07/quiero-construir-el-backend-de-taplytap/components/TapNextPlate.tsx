"use client";

import { useEffect, useRef, useState } from "react";
import { Plus, Smartphone, Star, X } from "lucide-react";

type TapNextPlateProps = {
  className?: string;
};

// Opción para activar otra placa sin salir de la pantalla: el celular abre solo la
// placa nueva al acercarlo (NFC) y, con la sesión iniciada, cae en la activación rápida.
export function TapNextPlate({ className = "" }: TapNextPlateProps) {
  const [isOpen, setIsOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      panelRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [isOpen]);

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className={`inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-brandBorder bg-brandSoft px-4 py-3 text-sm font-semibold text-brand transition hover:bg-brand hover:text-white ${className}`}
      >
        <Plus size={17} />
        Quiero activar otra placa
      </button>
    );
  }

  return (
    <div
      ref={panelRef}
      role="status"
      className={`relative overflow-hidden rounded-3xl border border-brandBorder bg-brandSoft p-5 text-center animate-in fade-in slide-in-from-bottom-2 duration-500 sm:p-6 ${className}`}
    >
      <button
        type="button"
        onClick={() => setIsOpen(false)}
        className="absolute right-3 top-3 rounded-full p-2 text-slateText transition hover:bg-white hover:text-ink"
        aria-label="Cerrar"
      >
        <X size={18} />
      </button>

      <div className="tap-escena mx-auto" aria-hidden="true">
        <span className="tap-onda" />
        <span className="tap-onda tap-onda-2" />
        <span className="tap-placa">
          <Star size={20} fill="currentColor" />
        </span>
        <span className="tap-celular">
          <Smartphone size={44} strokeWidth={1.6} />
        </span>
      </div>

      <h3 className="mt-4 text-xl font-semibold tracking-tight text-ink">
        Acerca tu celular a la nueva placa
      </h3>
      <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-slateText">
        Pega la parte de arriba del celular a la placa. Se abrirá sola para activarla en esta misma cuenta.
      </p>
      <p className="mx-auto mt-4 max-w-sm rounded-2xl bg-white px-4 py-3 text-xs leading-5 text-slateText">
        ¿No pasa nada? Abre la cámara y escanea el código QR de la placa.
      </p>
    </div>
  );
}
