import { MX_TIME_ZONE } from "@/lib/pro/contacts";
import { planAllows, type MessageKind } from "@/lib/pro/messaging";
import { getPlans, type PlanId } from "@/lib/pro/plans";
import type { CampaignStatus } from "@/lib/types";

// Textos y reglas de presentación de la pantalla de mensajes (las reglas reales viven en el servidor).

const PLAN_ORDER: readonly PlanId[] = ["basico", "intermedio", "pro"];

export function planLabel(plan: PlanId): string {
  return `Plan ${getPlans().find((p) => p.id === plan)?.name ?? ""}`.trim();
}

// "Disponible en el plan Intermedio": el plan más bajo que incluye ese tipo de mensaje.
export function lockedLabel(kind: MessageKind): string {
  const lowest = PLAN_ORDER.find((plan) => planAllows(plan, kind)) ?? "pro";
  return `Disponible en el ${planLabel(lowest).replace("Plan", "plan")}`;
}

export const STATUS_LABEL: Record<CampaignStatus, string> = {
  scheduled: "Programada",
  queued: "En camino",
  sent: "Enviada",
  cancelled: "Cancelada",
};

export function people(n: number): string {
  return `${n} ${n === 1 ? "persona" : "personas"}`;
}

const DATE_FORMAT = new Intl.DateTimeFormat("es-MX", {
  timeZone: MX_TIME_ZONE,
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function campaignDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : DATE_FORMAT.format(date);
}
