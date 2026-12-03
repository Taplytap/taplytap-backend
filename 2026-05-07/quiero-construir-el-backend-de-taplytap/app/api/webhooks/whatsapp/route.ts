import { createHash, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { isOptOutText, messagingMode } from "@/lib/pro/messaging";
import { senderFromEnv } from "@/lib/pro/sender";
import { parseWebhook, processWebhook, verifySignature } from "@/lib/pro/whatsapp-webhook";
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

  // Bytes exactos del cuerpo ANTES de interpretarlos: la firma se calcula sobre ellos, no sobre un texto
  // decodificado y vuelto a codificar.
  const raw = Buffer.from(await request.arrayBuffer());
  if (raw.byteLength > MAX_BODY_BYTES) {
    return NextResponse.json({ ok: false }, { status: 413 });
  }
  if (!verifySignature(raw, request.headers.get("x-hub-signature-256"), secret)) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  // Meta reintenta todo lo que no sea 200: la basura firmada nunca debe provocar reintentos.
  let body: unknown;
  try {
    body = JSON.parse(raw.toString("utf8"));
  } catch {
    return NextResponse.json({ ok: true });
  }

  // Con los mensajes apagados la baja se aplica igual (nunca se pierde), pero no se responde nada.
  const mode = messagingMode(process.env);
  const parsed = parseWebhook(body, { phoneNumberId: process.env.WHATSAPP_CLOUD_PHONE_NUMBER_ID?.trim() || undefined });
  if (mode === "off" && !parsed.inbound.some((message) => isOptOutText(message.text))) {
    return NextResponse.json({ ok: true });
  }

  // Los errores de base se registran sin datos personales: 500 para que Meta reintente (handleWebhook
  // borra el registro de idempotencia al fallar, así que el reintento sí se procesa), salvo cuando faltan
  // las tablas de mensajes (migraciones sin aplicar): ahí 200.
  try {
    const outcome = await processWebhook(createSupabaseAdminClient(), senderFromEnv(process.env), parsed, new Date(), {
      repliesEnabled: mode !== "off",
    });
    return NextResponse.json({ ok: outcome.status === 200 }, { status: outcome.status });
  } catch (error) {
    logServerError("POST /api/webhooks/whatsapp", error);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
