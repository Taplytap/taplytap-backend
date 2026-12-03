import { DEFAULT_GOAL, parseGoal, type GoalId } from "@/lib/pro/goals";
import type { PlanId } from "@/lib/pro/plans";
import { isValidCode, normalizeCode } from "@/lib/security";

export type LeadSource = "base" | "anuncio";

export type EarlyAccessLead = {
  businessName: string;
  whatsapp: string;
  plateCode: string | null;
  goal: GoalId;
  plan: PlanId;
  source: LeadSource;
  hasPlate: boolean;
  utm: Record<string, string>;
};

export type EarlyAccessErrors = Partial<Record<"businessName" | "whatsapp" | "plan", string>>;

const PLAN_IDS: readonly PlanId[] = ["basico", "intermedio", "pro"];
const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"] as const;
const UTM_MAX_LENGTH = 120;

export function normalizeWhatsapp(raw: string): string | null {
  let digits = raw.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("52")) {
    digits = digits.slice(2);
  } else if (digits.length === 13 && digits.startsWith("521")) {
    digits = digits.slice(3);
  }
  return digits.length === 10 ? digits : null;
}

function normalizeBusinessName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  const length = Array.from(trimmed).length;
  return length >= 2 && length <= 80 ? trimmed : null;
}

function normalizePlateCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const code = normalizeCode(value);
  return isValidCode(code) ? code : null;
}

function normalizeUtm(value: unknown): Record<string, string> {
  const utm: Record<string, string> = {};
  if (typeof value !== "object" || value === null || Array.isArray(value)) return utm;
  const source = value as Record<string, unknown>;
  for (const key of UTM_KEYS) {
    const raw = source[key];
    if (typeof raw !== "string") continue;
    const trimmed = raw.trim().slice(0, UTM_MAX_LENGTH);
    if (trimmed) utm[key] = trimmed;
  }
  return utm;
}

export function validateEarlyAccess(input: unknown):
  | { ok: true; lead: EarlyAccessLead; honeypot: boolean }
  | { ok: false; errors: EarlyAccessErrors } {
  const body: Record<string, unknown> =
    typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};

  const businessName = normalizeBusinessName(body.businessName);
  const whatsapp = typeof body.whatsapp === "string" ? normalizeWhatsapp(body.whatsapp) : null;
  const plan = PLAN_IDS.find((id) => id === body.plan) ?? null;

  const errors: EarlyAccessErrors = {};
  if (businessName === null) errors.businessName = "Escribe el nombre de tu negocio.";
  if (whatsapp === null) errors.whatsapp = "Escribe tu WhatsApp a 10 dígitos.";
  if (plan === null) errors.plan = "Elige un plan.";

  if (businessName === null || whatsapp === null || plan === null) {
    return { ok: false, errors };
  }

  const honeypot = typeof body.website === "string" && body.website.trim() !== "";
  const hasPlate = body.hasPlate !== false;

  return {
    ok: true,
    honeypot,
    lead: {
      businessName,
      whatsapp,
      plateCode: hasPlate ? normalizePlateCode(body.plateCode) : null,
      goal: typeof body.goal === "string" ? parseGoal(body.goal) : DEFAULT_GOAL,
      plan,
      source: body.source === "base" ? "base" : "anuncio",
      hasPlate,
      utm: normalizeUtm(body.utm),
    },
  };
}
