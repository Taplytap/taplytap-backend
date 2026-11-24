import { parseGiro, type GiroId } from "@/lib/pro/giros";

export const BUSINESS_NAME_ERROR = "Escribe el nombre de tu negocio.";
export const REVIEW_URL_ERROR = "Pega un enlace que empiece con https://";

export type BusinessInputPatch = { name?: string; giro?: GiroId; googleReviewUrl?: string | null };
export type BusinessInputResult =
  | { ok: true; patch: BusinessInputPatch }
  | { ok: false; errors: Partial<Record<"name" | "googleReviewUrl", string>> };

export function isHttpsUrl(value: string): boolean {
  if (/\s/.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname.length > 0;
  } catch {
    return false;
  }
}

// Reglas de entrada del negocio (PATCH /api/dashboard/pro/business). Función pura: sin red ni base.
export function validateBusinessPatch(input: unknown): BusinessInputResult {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return { ok: true, patch: {} };
  }
  const raw = input as Record<string, unknown>;
  const patch: BusinessInputPatch = {};
  const errors: Partial<Record<"name" | "googleReviewUrl", string>> = {};

  if ("name" in raw) {
    const name = typeof raw.name === "string" ? raw.name.trim() : "";
    const length = Array.from(name).length;
    if (length < 2 || length > 80) errors.name = BUSINESS_NAME_ERROR;
    else patch.name = name;
  }

  if ("giro" in raw) patch.giro = parseGiro(raw.giro);

  if ("googleReviewUrl" in raw) {
    const value = raw.googleReviewUrl;
    if (value === null || (typeof value === "string" && value.trim() === "")) {
      patch.googleReviewUrl = null;
    } else if (typeof value === "string" && isHttpsUrl(value.trim())) {
      patch.googleReviewUrl = value.trim();
    } else {
      errors.googleReviewUrl = REVIEW_URL_ERROR;
    }
  }

  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, patch };
}
