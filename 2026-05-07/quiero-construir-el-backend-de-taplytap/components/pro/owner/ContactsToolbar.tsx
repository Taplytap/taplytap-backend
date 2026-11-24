import type { Route } from "next";
import Link from "next/link";
import { SEGMENTS, type ContactSegment } from "@/lib/pro/contacts";
import { PRIMARY_BUTTON, QUIET_BUTTON } from "./Bezel";

export function clientesHref(params: { q?: string; segmento?: ContactSegment; pagina?: number }): Route {
  const search = new URLSearchParams();
  if (params.q) search.set("q", params.q);
  if (params.segmento && params.segmento !== "todos") search.set("segmento", params.segmento);
  if (params.pagina && params.pagina > 1) search.set("pagina", String(params.pagina));
  const text = search.toString();
  return `/dashboard/pro/clientes${text ? `?${text}` : ""}` as Route;
}

// Búsqueda (formulario GET, funciona sin JavaScript), filtros por segmento y exportación.
export function ContactsToolbar({ q, segment, exportHref }: { q: string; segment: ContactSegment; exportHref: string }) {
  return (
    <div className="grid gap-4">
      <form method="get" action="/dashboard/pro/clientes" role="search" className="flex gap-2">
        {segment !== "todos" ? <input type="hidden" name="segmento" value={segment} /> : null}
        <label htmlFor="tt-buscar" className="sr-only">
          Buscar por nombre o WhatsApp
        </label>
        <input
          id="tt-buscar"
          name="q"
          type="search"
          defaultValue={q}
          maxLength={60}
          placeholder="Nombre o WhatsApp"
          autoComplete="off"
          className="block h-14 min-w-0 flex-1 appearance-none rounded-2xl bg-papel px-4 text-[16px] text-tinta shadow-[inset_0_0_0_1px_var(--tt-pelo),0_1px_2px_rgba(0,0,0,.04)] outline-none transition-shadow duration-300 ease-suave placeholder:text-humo focus:shadow-[inset_0_0_0_2px_var(--tt-tinta)]"
        />
        <button type="submit" className={`${PRIMARY_BUTTON} h-14 shrink-0 px-5`}>
          Buscar
        </button>
      </form>
      <nav aria-label="Filtrar por segmento" className="flex flex-wrap gap-2">
        {SEGMENTS.map((s) => {
          const active = s.id === segment;
          return (
            <Link
              key={s.id}
              href={clientesHref({ q, segmento: s.id })}
              aria-current={active ? "page" : undefined}
              className={`inline-flex h-11 items-center rounded-full px-4 text-[14px] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tinta ${
                active ? "bg-tinta text-papel" : "text-tinta shadow-[inset_0_0_0_1px_var(--tt-pelo)] hover:bg-[var(--tt-cascara)]"
              }`}
            >
              {s.label}
            </Link>
          );
        })}
      </nav>
      <div>
        <a href={exportHref} className={`${QUIET_BUTTON} h-11 w-full sm:w-auto`}>
          Descargar CSV
        </a>
      </div>
    </div>
  );
}
