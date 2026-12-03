import Link from "next/link";
import { formatWhatsapp, readableDate } from "@/lib/pro/contacts";
import type { Contact } from "@/lib/types";
import { Bezel, QUIET_BUTTON } from "./Bezel";
import { clientesHref } from "./ContactsToolbar";
import type { ContactSegment } from "@/lib/pro/contacts";

type ContactsListProps = {
  rows: Contact[];
  total: number;
  page: number;
  pageSize: number;
  q: string;
  segment: ContactSegment;
  emptyMessage: string;
};

export function ContactsList({ rows, total, page, pageSize, q, segment, emptyMessage }: ContactsListProps) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (rows.length === 0) {
    return (
      <Bezel>
        <p className="text-[15px] text-humo">{emptyMessage}</p>
      </Bezel>
    );
  }
  return (
    <div className="grid gap-4">
      <Bezel className="!p-[3px]">
        <ul className="divide-y divide-[var(--tt-pelo)] overflow-hidden rounded-[25px] bg-papel">
          {rows.map((c) => (
            <li key={c.id}>
              <Link
                href={`/dashboard/pro/clientes/${c.id}`}
                className="flex min-h-[64px] items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-[var(--tt-cascara)] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-tinta"
              >
                <span className="min-w-0">
                  <span className="block truncate text-[16px] font-semibold">{c.name}</span>
                  <span className="mt-0.5 block text-[14px] text-humo">{formatWhatsapp(c.whatsapp)}</span>
                </span>
                <span className="shrink-0 text-right text-[13px] leading-[1.35] text-humo">
                  <span className="block font-semibold text-tinta">
                    {c.visit_count} {c.visit_count === 1 ? "visita" : "visitas"}
                  </span>
                  <span className="block">{readableDate(c.last_visit_at)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </Bezel>
      {pages > 1 ? (
        <nav aria-label="Paginación" className="flex items-center justify-between gap-3">
          {page > 1 ? (
            <Link href={clientesHref({ q, segmento: segment, pagina: page - 1 })} className={`${QUIET_BUTTON} h-11`}>
              Anterior
            </Link>
          ) : (
            <span />
          )}
          <p className="text-[13px] text-humo">
            Página {page} de {pages}
          </p>
          {page < pages ? (
            <Link href={clientesHref({ q, segmento: segment, pagina: page + 1 })} className={`${QUIET_BUTTON} h-11`}>
              Siguiente
            </Link>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </div>
  );
}
