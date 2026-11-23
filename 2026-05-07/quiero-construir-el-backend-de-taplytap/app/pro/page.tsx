import type { Metadata } from "next";
import { HeroStage } from "@/components/pro/HeroStage";
import { ProNav } from "@/components/pro/ProNav";
import { getGoal, parseGoal } from "@/lib/pro/goals";

export const metadata: Metadata = {
  title: "TaplyTap Pro: enciende tu placa",
  description: "Tu placa junta a tus clientes y les vuelve a escribir por WhatsApp."
};

type PageProps = {
  searchParams?: { objetivo?: string | string[] };
};

export default function ProPage({ searchParams }: PageProps) {
  const goal = getGoal(parseGoal(searchParams?.objetivo));

  return (
    <>
      <ProNav />
      <main className="mx-auto w-full max-w-6xl px-5 pb-16 pt-6 lg:px-10 lg:pb-28 lg:pt-20">
        <section className="grid items-center gap-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,540px)] lg:gap-16">
          <div>
            <p className="inline-flex rounded-full bg-[var(--tt-cascara)] px-2.5 py-[5px] text-[10px] font-semibold tracking-[.18em] text-humo shadow-[0_0_0_1px_var(--tt-pelo)] lg:px-3.5 lg:py-1.5 lg:text-[11px]">
              PARA QUIEN YA TIENE PLACA
            </p>
            <h1 className="mt-3 text-balance font-display text-[38px] leading-[1.04] tracking-[-0.01em] sm:text-[48px] lg:mt-5 lg:text-[68px] lg:leading-[1.02]">
              Tu placa ya está en el mostrador.{" "}
              <em className="rounded-lg bg-lima px-1.5 pb-0.5 not-italic text-[#0A0A0A] [box-decoration-break:clone] [-webkit-box-decoration-break:clone]">
                Enciéndela.
              </em>
            </h1>
            <p className="mt-4 max-w-[34ch] text-[16px] leading-[1.5] text-humo lg:mt-6 lg:text-[19px]">{goal.sub}</p>
          </div>
          <HeroStage message={goal.message} />
        </section>
      </main>
    </>
  );
}
