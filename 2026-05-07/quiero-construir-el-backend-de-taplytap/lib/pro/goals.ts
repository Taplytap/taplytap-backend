export type GoalId = "regresen" | "inactivos" | "dias-muertos" | "cumpleanos";

export type Goal = {
  id: GoalId;
  chip: string;
  sub: string;
  message: string;
  proof: string;
};

export const DEFAULT_GOAL: GoalId = "regresen";

export const GOALS: readonly Goal[] = [
  {
    id: "regresen",
    chip: "Que regresen más",
    sub: "Cada cliente que toca tu placa recibe un motivo para volver.",
    message:
      "Hola Ana 👋 Gracias por venir. Si vuelves esta semana, tu segundo café va por nuestra cuenta.",
    proof: "Un cliente que vuelve vale más que uno nuevo.",
  },
  {
    id: "inactivos",
    chip: "Recuperar inactivos",
    sub: "A quien lleva 30 días sin venir le llega un mensaje. Solo.",
    message:
      "Ana, hace un mes que no te vemos. Te guardamos un postre de cortesía hasta el domingo.",
    proof:
      "Ves cuántos clientes dejaron de venir y les escribes a todos a la vez.",
  },
  {
    id: "dias-muertos",
    chip: "Llenar días muertos",
    sub: "Manda una promo a toda tu lista el día que más lo necesitas.",
    message:
      "Martes de 2x1, solo hoy de 4 a 7. Enseña este mensaje en caja.",
    proof:
      "Tu lista es tuya: no dependes de que un algoritmo muestre tu publicación.",
  },
  {
    id: "cumpleanos",
    chip: "Cumpleaños",
    sub: "Cada cumpleaños, un mensaje tuyo. Sin que hagas nada.",
    message:
      "¡Feliz cumpleaños, Ana! 🎂 Hoy tu rebanada de pastel va por nuestra cuenta.",
    proof: "Nadie celebra solo: quien cumple años llega acompañado.",
  },
];

export function parseGoal(value: string | string[] | undefined): GoalId {
  if (typeof value !== "string") return DEFAULT_GOAL;
  const normalized = value.trim().toLowerCase();
  const match = GOALS.find((g) => g.id === normalized);
  return match ? match.id : DEFAULT_GOAL;
}

export function getGoal(id: GoalId): Goal {
  const goal = GOALS.find((g) => g.id === id);
  if (!goal) throw new Error(`Objetivo desconocido: ${id}`);
  return goal;
}
