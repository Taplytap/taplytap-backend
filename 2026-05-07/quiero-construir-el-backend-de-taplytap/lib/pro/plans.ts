import type { GoalId } from "@/lib/pro/goals";

export type PlanId = "basico" | "intermedio" | "pro";

export type Plan = {
  id: PlanId;
  name: string;
  priceMxn: number;
  monthlySendCap: number;
  tagline: string;
  features: string[];
};

export const DEFAULT_PRICES: readonly [number, number, number] = [199, 499, 999];

const PLAN_BASE: readonly Omit<Plan, "priceMxn">[] = [
  {
    id: "basico",
    name: "Básico",
    monthlySendCap: 100,
    tagline: "Empieza a juntar tu lista",
    features: [
      "Captura sin límite de clientes",
      "Base de clientes con buscador",
      "Mensaje de cumpleaños automático",
    ],
  },
  {
    id: "intermedio",
    name: "Intermedio",
    monthlySendCap: 400,
    tagline: "Haz que regresen",
    features: [
      "Todo lo del Básico",
      "Mensaje de bienvenida",
      "Recuperación de clientes inactivos",
      "1 campaña al mes",
    ],
  },
  {
    id: "pro",
    name: "Pro",
    monthlySendCap: 1000,
    tagline: "Llena tu local cuando quieras",
    features: ["Todo lo del Intermedio", "4 campañas al mes", "Campañas programadas"],
  },
];

function parsePrices(priceOverride?: string): readonly [number, number, number] {
  if (typeof priceOverride !== "string") return DEFAULT_PRICES;
  const parts = priceOverride.split(",").map((part) => part.trim());
  if (parts.length !== 3) return DEFAULT_PRICES;
  if (!parts.every((part) => /^\d+$/.test(part) && Number(part) > 0)) return DEFAULT_PRICES;
  const [basico, intermedio, pro] = parts.map(Number);
  return [basico, intermedio, pro];
}

export function getPlans(priceOverride?: string): Plan[] {
  const prices = parsePrices(priceOverride);
  return PLAN_BASE.map((plan, index) => ({ ...plan, priceMxn: prices[index] }));
}

export function recommendedPlan(goal: GoalId): PlanId {
  switch (goal) {
    case "cumpleanos":
      return "basico";
    case "regresen":
    case "inactivos":
      return "intermedio";
    case "dias-muertos":
      return "pro";
  }
}
