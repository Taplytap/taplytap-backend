import type { Audience } from "@/lib/pro/audience";

export type AudienceCopy = {
  headline: string;
  highlight: string;
  offDetail: string;
  cta: string;
  formHeading: string;
  notice: string;
  success: string;
  steps: readonly string[];
};

const SHARED_STEPS = [
  "Tu cliente toca la placa",
  "Deja su WhatsApp y recibe su beneficio",
  "Tú le vuelves a escribir, en automático",
] as const;

export const AUDIENCE_COPY: Record<Audience, AudienceCopy> = {
  "con-placa": {
    headline: "Tu placa ya está en el mostrador.",
    highlight: "Enciéndela.",
    offDetail: "Solo manda a Google",
    cta: "Quiero acceso anticipado",
    formHeading: "Pide tu acceso anticipado",
    notice: "Acceso anticipado: te avisamos cuando tu placa pueda encenderse. Sin cobros hoy.",
    success: "Te escribimos por WhatsApp para encender tu placa.",
    steps: SHARED_STEPS,
  },
  "sin-placa": {
    headline: "Una placa en tu mostrador que hace que tus clientes",
    highlight: "regresen.",
    offDetail: "Sin placa, tus clientes se van sin dejar rastro",
    cta: "Quiero mi placa con Pro",
    formHeading: "Pide tu placa con Pro",
    notice: "Acceso anticipado: te escribimos para enviarte tu placa y encenderla. Sin cobros hoy.",
    success: "Te escribimos por WhatsApp para enviarte tu placa.",
    steps: ["Pones la placa en tu mostrador", ...SHARED_STEPS],
  },
};
