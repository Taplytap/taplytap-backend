export type Audience = "con-placa" | "sin-placa";

export const DEFAULT_AUDIENCE: Audience = "con-placa";

export const AUDIENCE_PARAM = "publico";

/** Quien llega con código de placa ya la tiene; si no, solo "sin-placa" cambia el público. */
export function parseAudience(value: string | string[] | undefined, hasPlateCode: boolean): Audience {
  if (hasPlateCode) return DEFAULT_AUDIENCE;
  if (typeof value !== "string") return DEFAULT_AUDIENCE;
  return value.trim().toLowerCase() === "sin-placa" ? "sin-placa" : DEFAULT_AUDIENCE;
}
