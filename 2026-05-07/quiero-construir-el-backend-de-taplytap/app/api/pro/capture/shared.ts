import { NextResponse, type NextRequest } from "next/server";
import { isProCaptureEnabled } from "@/lib/pro/flags";
import { captureRateKey, checkRateLimit, rateLimitFor } from "@/lib/pro/rate-limit";
import { getClientIp, getRequestOrigin, hashIp, isValidCode, normalizeCode } from "@/lib/security";

// Piezas comunes de las tres rutas públicas de captura (register, visit, feedback).

export const NOT_RECEIVING_ERROR = "Esta placa no está recibiendo registros.";
export const SAVE_ERROR = "No pudimos guardar tu registro. Intenta de nuevo.";

const RATE_WINDOW_MS = 60 * 60 * 1000;

export function jsonError(error: string, status: number) {
  return NextResponse.json({ ok: false, error }, { status });
}

export type GuardResult = { ok: true; code: string; body: unknown } | { ok: false; response: NextResponse };

// Interruptor global (404), origen propio (403), código válido (404), límite por ruta e IP (429) y cuerpo JSON (400).
export async function guardRequest(
  request: NextRequest,
  route: string,
  rawCode: string,
  notFoundMessage: string,
): Promise<GuardResult> {
  if (!isProCaptureEnabled()) return { ok: false, response: jsonError("No disponible.", 404) };
  if (!getRequestOrigin(request)) return { ok: false, response: jsonError("Solicitud no permitida.", 403) };

  const code = normalizeCode(rawCode);
  if (!isValidCode(code)) return { ok: false, response: jsonError(notFoundMessage, 404) };

  // Sin IP no se limita (no hay a quién atribuirlo).
  const ipHash = hashIp(getClientIp(request));
  if (ipHash && !checkRateLimit(captureRateKey(route, code, ipHash), rateLimitFor(route), RATE_WINDOW_MS)) {
    return { ok: false, response: jsonError("Demasiados intentos. Prueba más tarde.", 429) };
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return { ok: false, response: NextResponse.json({ ok: false, errors: {} }, { status: 400 }) };
  }
  return { ok: true, code, body };
}

export function bodyField(body: unknown, key: string): unknown {
  return typeof body === "object" && body !== null && !Array.isArray(body)
    ? (body as Record<string, unknown>)[key]
    : undefined;
}
