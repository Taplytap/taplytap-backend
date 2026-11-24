import type { BenefitKind } from "@/lib/pro/capture";

export type GiroId = "restaurante" | "barberia" | "salon-spa" | "gimnasio" | "clinica" | "otro";

export type Giro = {
  id: GiroId;
  label: string;
  clientWord: string;
  suggestedBenefits: { kind: BenefitKind; title: string }[];
};

export const GIROS: readonly Giro[] = [
  {
    id: "restaurante", label: "Restaurante", clientWord: "comensales",
    suggestedBenefits: [
      { kind: "wifi", title: "WiFi gratis" },
      { kind: "menu", title: "Menú digital" },
      { kind: "cupon", title: "Cortesía en tu próxima visita" },
    ],
  },
  {
    id: "barberia", label: "Barbería", clientWord: "clientes",
    suggestedBenefits: [
      { kind: "cupon", title: "Descuento en tu próximo corte" },
      { kind: "otro", title: "Bebida de cortesía" },
    ],
  },
  {
    id: "salon-spa", label: "Salón y spa", clientWord: "clientas",
    suggestedBenefits: [
      { kind: "cupon", title: "Descuento en tu próxima cita" },
      { kind: "menu", title: "Catálogo de servicios" },
    ],
  },
  {
    id: "gimnasio", label: "Gimnasio", clientWord: "miembros",
    suggestedBenefits: [
      { kind: "cupon", title: "Clase de prueba gratis" },
      { kind: "wifi", title: "WiFi gratis" },
    ],
  },
  {
    id: "clinica", label: "Clínica", clientWord: "pacientes",
    suggestedBenefits: [
      { kind: "cupon", title: "Descuento en tu próxima consulta" },
      { kind: "wifi", title: "WiFi gratis" },
    ],
  },
  {
    id: "otro", label: "Otro", clientWord: "clientes",
    suggestedBenefits: [
      { kind: "cupon", title: "Descuento en tu próxima visita" },
      { kind: "wifi", title: "WiFi gratis" },
    ],
  },
];

export function parseGiro(value: unknown): GiroId {
  return GIROS.find((g) => g.id === value)?.id ?? "otro";
}
