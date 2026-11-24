import type { BenefitKind } from "@/lib/pro/capture";
import type { GiroId } from "@/lib/pro/giros";

export type OwnerPlate = { code: string; businessName: string; on: boolean };
export type OwnerBenefit = { id: string; kind: BenefitKind; title: string; value: string; isActive: boolean };
export type Suggestion = { kind: BenefitKind; title: string };
export type OwnerBusiness = { name: string; giro: GiroId; googleReviewUrl: string | null };

// Mismo tope que la API (lib/pro/owner.ts MAX_BENEFITS), que es quien lo hace cumplir.
export const MAX_BENEFITS = 6;

export const KIND_OPTIONS: readonly { id: BenefitKind; label: string }[] = [
  { id: "wifi", label: "WiFi" },
  { id: "menu", label: "Menú" },
  { id: "cupon", label: "Cupón" },
  { id: "otro", label: "Otro" },
];

export const VALUE_FIELD: Record<BenefitKind, { label: string; placeholder?: string }> = {
  wifi: { label: "Contraseña del WiFi" },
  menu: { label: "Enlace a tu menú", placeholder: "https://" },
  cupon: { label: "Código o descripción" },
  otro: { label: "Qué reciben" },
};
