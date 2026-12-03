import Link from "next/link";
import { Bezel, QUIET_BUTTON } from "./Bezel";

// Entrada desde el panel hacia la base de clientes.
export function ClientsEntryCard({ total }: { total: number }) {
  return (
    <section aria-labelledby="tt-clientes">
      <Bezel>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 id="tt-clientes" className="font-display text-[22px] leading-[1.1] tracking-[-0.01em]">
              Tus clientes
            </h2>
            <p className="mt-1 text-[14px] text-humo">
              <span className="font-semibold text-tinta">{total}</span> {total === 1 ? "persona registrada" : "personas registradas"}
            </p>
          </div>
          <Link href="/dashboard/pro/clientes" className={`${QUIET_BUTTON} h-11 w-full sm:w-auto`}>
            Ver clientes
          </Link>
        </div>
      </Bezel>
    </section>
  );
}
