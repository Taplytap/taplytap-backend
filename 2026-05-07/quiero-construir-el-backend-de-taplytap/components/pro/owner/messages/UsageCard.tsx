import type { PlanId } from "@/lib/pro/plans";
import { Bezel, LIMA_BUTTON } from "../Bezel";
import { planLabel } from "./copy";

type UsageCardProps = {
  plan: PlanId | null;
  sent: number;
  cap: number;
  planRequestHref: string;
};

function UsageNote({ sent, cap }: { sent: number; cap: number }) {
  const left = Math.max(0, cap - sent);
  if (left === 0) return <p className="mt-3 text-[14px] font-medium">Llegaste al tope de este mes. Los envíos se reanudan el día 1.</p>;
  if (sent / cap >= 0.8) return <p className="mt-3 text-[14px] font-medium">Te quedan {left} envíos este mes.</p>;
  return null;
}

// Encabezado: plan del negocio y envíos del mes, o cómo pedir un plan.
export function UsageCard({ plan, sent, cap, planRequestHref }: UsageCardProps) {
  if (!plan) {
    return (
      <Bezel>
        <h2 className="font-display text-[22px] leading-[1.1] tracking-[-0.01em]">Aún no tienes un plan.</h2>
        <p className="mt-1 max-w-[46ch] text-[14px] leading-[1.5] text-humo">
          Escríbenos por WhatsApp y activamos los mensajes de tu negocio.
        </p>
        <a href={planRequestHref} target="_blank" rel="noopener noreferrer" className={`${LIMA_BUTTON} mt-5 w-full sm:w-auto`}>
          Pedir mi plan
          <span className="sr-only">(se abre WhatsApp en otra pestaña)</span>
        </a>
      </Bezel>
    );
  }

  const percent = cap > 0 ? Math.min(100, Math.round((sent / cap) * 100)) : 0;
  return (
    <Bezel>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="font-display text-[22px] leading-[1.1] tracking-[-0.01em]">{planLabel(plan)}</h2>
        <p className="text-[14px] text-humo">
          <span className="font-semibold text-tinta">{sent}</span> de {cap} envíos este mes
        </p>
      </div>
      <div aria-hidden="true" className="mt-4 h-2 overflow-hidden rounded-full bg-[var(--tt-apagado)]">
        <div className="h-full rounded-full bg-lima transition-[width] duration-700 ease-suave" style={{ width: `${percent}%` }} />
      </div>
      {cap > 0 ? <UsageNote sent={sent} cap={cap} /> : null}
    </Bezel>
  );
}
