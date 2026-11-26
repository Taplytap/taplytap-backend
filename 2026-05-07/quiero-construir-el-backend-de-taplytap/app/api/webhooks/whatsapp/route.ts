import { createHash, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { messagingMode } from "@/lib/pro/messaging";
import { senderFromEnv } from "@/lib/pro/sender";
import { handleWebhook, parseWebhook, verifySignature } from "@/lib/pro/whatsapp-webhook";
import { logServerError } from "@/lib/server-log";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 256 * 1024;

// Se comparan hashes SHA-256: mismas longitudes siempre, sin filtrar la del token.
function sameSecret(given: string, expected: string): boolean {
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

// Verificación de Meta al registrar el webhook.
export async function GET(request: NextRequest) {
  const expected = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN?.trim();
  if (!expected) return new NextResponse("No configurado.", { status: 503 });

  const params = request.nextUrl.searchParams;
  const token = params.get("hub.verify_token");
  const challenge = params.get("hub.challenge");
  if (params.get("hub.mode") !== "subscribe" || token === null || challenge === null || !sameSecret(token, expected)) {
    return new NextResponse("Prohibido.", { status: 403 });
  }
  return new NextResponse(challenge, { status: 200, headers: { "Content-Type": "text/plain" } });
}

export async function POST(request: NextRequest) {
  const secret = process.env.WHATSAPP_APP_SECRET?.trim();
  if (!secret) return NextResponse.json({ ok: false }, { status: 503 });

  // Rechazo temprano: si el tamaño declarado ya excede el límite, ni se lee el cuerpo.
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    return NextResponse.json({ ok: false }, { status: 413 });
  }

  // Cuerpo crudo ANTES de interpretarlo: la firma se calcula sobre los bytes exactos.
  const rawBody = await request.text();
  if (Buffer.byteLength(rawBody, "utf8") > MAX_BODY_BYTES) {
    return NextResponse.json({ ok: false }, { status: 413 });
  }
  if (!verifySignature(rawBody, request.headers.get("x-hub-signature-256"), secret)) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  // Meta reintenta todo lo que no sea 200: la basura firmada nunca debe provocar reintentos.
  let body: unknown;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ ok: true });
  }

  if (messagingMode(process.env) === "off") return NextResponse.json({ ok: true });

  // Los errores de proceso se registran sin datos personales y se responde 200, salvo cuando la
  // base impidió procesar el evento: ahí 500 para que Meta reintente (handleWebhook borra el
  // registro de idempotencia al fallar, así que el reintento sí se procesa).
  try {
    await handleWebhook(createSupabaseAdminClient(), senderFromEnv(process.env), parseWebhook(body), new Date());
  } catch (error) {
    logServerError("POST /api/webhooks/whatsapp", error);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
