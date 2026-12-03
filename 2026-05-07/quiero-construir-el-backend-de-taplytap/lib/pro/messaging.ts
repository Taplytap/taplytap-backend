import { hasInvalidText } from "@/lib/pro/capture";
import { getPlans, type PlanId } from "@/lib/pro/plans";

export type MessageKind = "welcome" | "birthday" | "inactive" | "campaign";
export type MessagingMode = "off" | "log" | "whatsapp";
export type TemplateMessage = { templateName: string; params: string[] };

export const TEMPLATE_LANGUAGE = "es_MX";

// Textos exactos aprobados en WhatsApp; {{n}} son los parámetros en orden.
export const TEMPLATES: Record<string, { text: string; paramCount: number }> = {
  taplytap_bienvenida: {
    text: "Hola {{1}}, gracias por registrarte en {{2}}. Guarda este número: por aquí te avisaremos de tus beneficios. Responde BAJA para no recibir más.",
    paramCount: 2,
  },
  taplytap_cumpleanos: {
    text: "¡Feliz cumpleaños, {{1}}! En {{2}} tenemos un detalle para ti. Pasa a visitarnos. Responde BAJA para no recibir más.",
    paramCount: 2,
  },
  taplytap_te_extranamos: {
    text: "Hola {{1}}, hace tiempo que no te vemos en {{2}}. Pasa esta semana, te esperamos. Responde BAJA para no recibir más.",
    paramCount: 2,
  },
  taplytap_aviso: {
    text: "Hola {{1}}, {{2}} te avisa: {{3}} Responde BAJA para no recibir más.",
    paramCount: 3,
  },
};

const TEMPLATE_BY_KIND: Record<MessageKind, string> = {
  welcome: "taplytap_bienvenida",
  birthday: "taplytap_cumpleanos",
  inactive: "taplytap_te_extranamos",
  campaign: "taplytap_aviso",
};

export const FALLBACK_BUSINESS = "tu negocio favorito";
const MAX_BUSINESS_NAME = 60;
const FALLBACK_NAME = "cliente";
const CAMPAIGN_MAX = 160;

export function messagingMode(env: { PRO_MESSAGING_MODE?: string; NODE_ENV?: string; PRO_CAPTURE_ENABLED?: string }): MessagingMode {
  if (env.PRO_CAPTURE_ENABLED !== "true") return "off";
  const value = typeof env.PRO_MESSAGING_MODE === "string" ? env.PRO_MESSAGING_MODE.trim() : "";
  if (value === "whatsapp") return "whatsapp";
  if (value === "log") return env.NODE_ENV === "production" ? "off" : "log";
  return "off";
}

export function planAllows(plan: PlanId | null, kind: MessageKind): boolean {
  if (plan === "pro" || plan === "intermedio") return true;
  if (plan === "basico") return kind === "birthday";
  return false;
}

export function monthlyCap(plan: PlanId | null): number {
  if (!plan) return 0;
  return getPlans().find((p) => p.id === plan)?.monthlySendCap ?? 0;
}

export function campaignsPerMonth(plan: PlanId | null): number {
  if (plan === "intermedio") return 1;
  if (plan === "pro") return 4;
  return 0;
}

export function canSchedule(plan: PlanId | null): boolean {
  return plan === "pro";
}

// Nombre del negocio apto para ir dentro de un mensaje: lo escribe el dueño, así que se limpia.
// Sin saltos de línea ni caracteres de control, sin URLs, espacios colapsados y máximo 60 caracteres.
export function safeBusinessName(name: string | null): string | null {
  if (!name) return null;
  const cleaned = name
    .replace(/\s/g, " ")
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, "")
    .replace(/\S*:\/\/\S*/g, " ")
    .replace(/\b(?:https?|www)\S*/gi, " ")
    .replace(/ +/g, " ")
    .trim();
  const capped = Array.from(cleaned).slice(0, MAX_BUSINESS_NAME).join("").trim();
  return capped || null;
}

// La API de plantillas no admite saltos de línea, tabulaciones ni más de 4 espacios seguidos.
function normalizeParam(value: string): string {
  return value.replace(/[\r\n\t]+/g, " ").replace(/ {5,}/g, " ").trim();
}

export function buildTemplate(
  kind: MessageKind,
  input: { firstName: string; businessName: string; campaignText?: string },
): TemplateMessage {
  const firstName = normalizeParam(input.firstName) || FALLBACK_NAME;
  const businessName = normalizeParam(safeBusinessName(input.businessName) ?? "") || FALLBACK_BUSINESS;
  const templateName = TEMPLATE_BY_KIND[kind];
  if (kind !== "campaign") return { templateName, params: [firstName, businessName] };
  const campaignText = normalizeParam(typeof input.campaignText === "string" ? input.campaignText : "");
  if (!campaignText) throw new Error("campaignText is required for campaign messages");
  return { templateName, params: [firstName, businessName, campaignText] };
}

export function renderPreview(msg: TemplateMessage): string {
  const template = TEMPLATES[msg.templateName];
  if (!template) throw new Error("unknown template");
  // Una sola pasada: los valores sustituidos no se vuelven a interpretar.
  return template.text.replace(/\{\{(\d+)\}\}/g, (_match, n: string) => msg.params[Number(n) - 1] ?? "");
}

// "palabra.dominio" seguido de fin, espacio, diagonal o puntuación: bit.ly/x, promo.mx, tienda.com.
// Los precios (2.50) y las abreviaturas de una letra (p.m., a.m.) no coinciden. Se construye con RegExp()
// porque el target de tsconfig no admite la bandera u en literales.
const DOMAIN_LIKE = new RegExp("[\\p{L}\\p{N}-]+\\.\\p{L}{2,}(?=$|[\\s/.,;:!?)\\]\"'])", "iu");
const INVISIBLE = /[\u00ad\u200b-\u200f\u2060\ufeff]/g;

function looksLikeLink(text: string): boolean {
  const visible = text.replace(INVISIBLE, "");
  return /http|www\./i.test(visible) || DOMAIN_LIKE.test(visible);
}

export function validateCampaignText(raw: unknown): { ok: true; text: string } | { ok: false; error: string } {
  const text = typeof raw === "string" ? raw.trim() : "";
  if (!text) return { ok: false, error: "Escribe tu mensaje." };
  if (Array.from(text).length > CAMPAIGN_MAX) return { ok: false, error: "Máximo 160 caracteres." };
  if (/[\r\n\t]/.test(text)) return { ok: false, error: "Escribe el mensaje en una sola línea." };
  if (hasInvalidText(text, false)) return { ok: false, error: "Escribe tu mensaje." };
  if (looksLikeLink(text)) return { ok: false, error: "No incluyas enlaces en el mensaje." };
  return { ok: true, text };
}

function required(value: string | number | undefined, label: string): string {
  if (value === undefined || value === "" || (typeof value === "number" && !Number.isFinite(value))) {
    throw new Error(`dedupeKey: missing ${label}`);
  }
  return String(value);
}

export function dedupeKey(
  kind: MessageKind,
  input: { contactId: string; year?: number; lastVisitDate?: string; campaignId?: string },
): string {
  const contactId = required(input.contactId, "contactId");
  switch (kind) {
    case "welcome":
      return `welcome:${contactId}`;
    case "birthday":
      return `birthday:${contactId}:${required(input.year, "year")}`;
    case "inactive":
      return `inactive:${contactId}:${required(input.lastVisitDate, "lastVisitDate")}`;
    case "campaign":
      return `campaign:${required(input.campaignId, "campaignId")}:${contactId}`;
  }
}

// Se construye con RegExp() porque el target de tsconfig no admite la bandera u en literales.
const EDGE_NON_WORD = new RegExp("^[^\\p{L}\\p{N}]+|[^\\p{L}\\p{N}]+$", "gu");

const OPT_OUT_EXACT = new Set(["baja", "stop", "alto", "cancelar", "no quiero", "ya no", "darme de baja", "dar de baja"]);

export function isOptOutText(text: string): boolean {
  const normalized = text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(EDGE_NON_WORD, "")
    .replace(/\s+/g, " ");
  if (!normalized) return false;
  return OPT_OUT_EXACT.has(normalized) || normalized.startsWith("baja ") || normalized.startsWith("stop ");
}

export function firstNameOf(name: string): string {
  const token = name.trim().split(/\s+/)[0] ?? "";
  const limited = Array.from(token).slice(0, 30).join("");
  const cleaned = limited.replace(EDGE_NON_WORD, "");
  return cleaned || FALLBACK_NAME;
}
