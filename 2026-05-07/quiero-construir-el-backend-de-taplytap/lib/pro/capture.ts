import { normalizeWhatsapp } from "@/lib/pro/early-access";

export type BenefitKind = "wifi" | "menu" | "cupon" | "otro";

export type CaptureInput = { name: string; whatsapp: string; email: string | null; birthday: string | null };
export type CaptureErrors = Partial<Record<"name" | "whatsapp" | "email" | "birthday" | "consent", string>>;
export type BenefitInput = { kind: BenefitKind; title: string; value: string; isActive: boolean };
export type BenefitErrors = Partial<Record<"kind" | "title" | "value", string>>;

export const REVIEW_AFTER_MS = 2 * 60 * 60 * 1000;

const BENEFIT_KINDS: readonly BenefitKind[] = ["wifi", "menu", "cupon", "otro"];
const EMAIL_PATTERN = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;
const BIRTHDAY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MIN_BIRTHDAY = "1900-01-01";

function toRecord(input: unknown): Record<string, unknown> {
  return typeof input === "object" && input !== null && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
}

function lengthOf(value: string): number {
  return Array.from(value).length;
}

// Texto que Postgres rechaza o que no debe guardarse: controles C0 y DEL, y sustitutos UTF-16
// sueltos. Con allowNewlines, tabulador, salto de línea y retorno de carro sí se permiten.
export function hasInvalidText(value: string, allowNewlines: boolean): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      if (allowNewlines && (code === 0x09 || code === 0x0a || code === 0x0d)) continue;
      return true;
    }
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        i += 1;
        continue;
      }
      return true;
    }
    if (code >= 0xdc00 && code <= 0xdfff) return true;
  }
  return false;
}

function isAbsent(value: unknown): boolean {
  return value === undefined || value === null || (typeof value === "string" && value.trim() === "");
}

function isRealDate(iso: string): boolean {
  const match = BIRTHDAY_PATTERN.exec(iso);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function validateCapture(
  input: unknown,
  today: Date,
): { ok: true; data: CaptureInput; honeypot: boolean } | { ok: false; errors: CaptureErrors } {
  const raw = toRecord(input);
  const errors: CaptureErrors = {};

  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  const nameLength = lengthOf(name);
  if (nameLength < 2 || nameLength > 80 || hasInvalidText(name, false)) errors.name = "Escribe tu nombre.";

  const whatsapp = typeof raw.whatsapp === "string" ? normalizeWhatsapp(raw.whatsapp) : null;
  if (!whatsapp) errors.whatsapp = "Escribe tu WhatsApp a 10 dígitos.";

  let email: string | null = null;
  if (!isAbsent(raw.email)) {
    const candidate = typeof raw.email === "string" ? raw.email.trim() : "";
    if (candidate && lengthOf(candidate) <= 120 && !hasInvalidText(candidate, false) && EMAIL_PATTERN.test(candidate)) email = candidate;
    else errors.email = "Revisa tu correo.";
  }

  let birthday: string | null = null;
  if (!isAbsent(raw.birthday)) {
    const candidate = typeof raw.birthday === "string" ? raw.birthday.trim() : "";
    const todayIso = today.toISOString().slice(0, 10);
    if (isRealDate(candidate) && candidate >= MIN_BIRTHDAY && candidate <= todayIso) birthday = candidate;
    else errors.birthday = "Revisa tu fecha de cumpleaños.";
  }

  if (raw.consent !== true) errors.consent = "Marca la casilla para recibir tus beneficios.";

  if (Object.keys(errors).length > 0 || !whatsapp) return { ok: false, errors };

  const honeypot = typeof raw.tt_hp_extra === "string" && raw.tt_hp_extra.trim() !== "";
  return { ok: true, data: { name, whatsapp, email, birthday }, honeypot };
}

function isHttpsUrl(value: string): boolean {
  if (/\s/.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname.length > 0;
  } catch {
    return false;
  }
}

export function validateBenefit(
  input: unknown,
): { ok: true; data: BenefitInput } | { ok: false; errors: BenefitErrors } {
  const raw = toRecord(input);
  const errors: BenefitErrors = {};

  const kind = BENEFIT_KINDS.find((k) => k === raw.kind);
  if (!kind) errors.kind = "Elige un tipo de beneficio.";

  const title = typeof raw.title === "string" ? raw.title.trim() : "";
  const titleLength = lengthOf(title);
  if (titleLength < 1 || titleLength > 60) errors.title = "Escribe un título.";

  const value = typeof raw.value === "string" ? raw.value.trim() : "";
  const valueLength = lengthOf(value);
  if (valueLength < 1 || valueLength > 500) errors.value = "Escribe el beneficio.";
  else if (kind === "menu" && !isHttpsUrl(value)) errors.value = "Pega un enlace que empiece con https://";

  if (Object.keys(errors).length > 0 || !kind) return { ok: false, errors };

  return { ok: true, data: { kind, title, value, isActive: raw.isActive !== false } };
}

export function returningStep(lastSeenIso: string | null, nowMs: number): "benefits" | "review" {
  if (!lastSeenIso) return "review";
  const seen = Date.parse(lastSeenIso);
  if (Number.isNaN(seen)) return "review";
  return nowMs - seen < REVIEW_AFTER_MS ? "benefits" : "review";
}
