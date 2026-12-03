import type { Route } from "next";
import Link from "next/link";
import { Bezel, QUIET_BUTTON } from "../Bezel";

// Ruta nueva: los tipos de rutas de .next/types se regeneran en la siguiente compilación.
const MENSAJES_HREF = "/dashboard/pro/mensajes" as Route;

// Entrada desde el panel hacia la pantalla de mensajes.
export function MessagesEntryCard() {
  return (
    <section aria-labelledby="tt-mensajes" className="h-full">
      <Bezel className="h-full">
        <div className="flex h-full flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 id="tt-mensajes" className="font-display text-[22px] leading-[1.1] tracking-[-0.01em]">
              Mensajes
            </h2>
            <p className="mt-1 text-[14px] text-humo">Escríbeles en automático.</p>
          </div>
          <Link href={MENSAJES_HREF} aria-label="Abrir mensajes" className={`${QUIET_BUTTON} h-11 w-full sm:w-auto`}>
            Abrir
          </Link>
        </div>
      </Bezel>
    </section>
  );
}
