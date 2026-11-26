import { createHmac, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizeWhatsapp } from "@/lib/pro/early-access";
import { isOptOutText, safeBusinessName } from "@/lib/pro/messaging";
import { isMissingSchemaError } from "@/lib/pro/schema-guard";
import type { MessageSender } from "@/lib/pro/sender";
import { logServerError } from "@/lib/server-log";
import type { Database } from "@/lib/types";

export { safeBusinessName };

type Db = SupabaseClient<Database>;

export type InboundMessage = { from: string; text: string; messageId: string };
export type StatusUpdate = {
  providerMessageId: string;
  status: "sent" | "delivered" | "read" | "failed";
  error?: string;
};
export type ParsedWebhook = { inbound: InboundMessage[]; statuses: StatusUpdate[] };
export type WebhookCounts = {
  inbound: number;
  duplicates: number;
  optOuts: number;
  replies: number;
  statuses: number;
};

const SIGNATURE_PREFIX = "sha256=";
const MAX_TEXT = 1000;
const RETENTION_MS = 30 * 24 * 3_600_000;
const STATUS_VALUES = new Set(["sent", "delivered", "read", "failed"]);
const AUTOREPLY_FALLBACK = "Este número solo envía avisos. Si quieres dejar de recibirlos, responde BAJA.";

// HMAC-SHA256 de los bytes exactos del cuerpo (Buffer; un string se toma como UTF-8), cabecera "sha256=<hex>". Comparación en tiempo constante.
export function verifySignature(rawBody: Buffer | string, header: string | null, secret: string): boolean {
  if (!header || !secret || !header.startsWith(SIGNATURE_PREFIX)) return false;
  const hex = header.slice(SIGNATURE_PREFIX.length);
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) return false;
  const given = Buffer.from(hex, "hex");
  const expected = createHmac("sha256", secret).update(typeof rawBody === "string" ? Buffer.from(rawBody, "utf8") : rawBody).digest();
  return given.length === expected.length && timingSafeEqual(given, expected);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function str(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

// Texto de un mensaje entrante: "text", botones rápidos e interactivos con título.
function messageText(message: Record<string, unknown>): string | null {
  const type = message.type;
  if (type === "text") return isRecord(message.text) ? str(message.text.body) : null;
  if (type === "button") return isRecord(message.button) ? str(message.button.text) : null;
  if (type === "interactive" && isRecord(message.interactive)) {
    const { button_reply: button, list_reply: list } = message.interactive;
    if (isRecord(button) && str(button.title) !== null) return str(button.title);
    if (isRecord(list)) return str(list.title);
  }
  return null;
}

// Solo el código numérico del error: "message" y "error_data" pueden traer datos personales.
function statusError(status: Record<string, unknown>): string {
  const first = asArray(status.errors)[0];
  const code = isRecord(first) ? first.code : undefined;
  return typeof code === "number" && Number.isInteger(code) ? `Entrega fallida (code ${code})` : "Entrega fallida";
}

// Tolerante: lo que no entiende lo ignora. Nunca lanza.
export function parseWebhook(body: unknown, opts: { phoneNumberId?: string } = {}): ParsedWebhook {
  const result: ParsedWebhook = { inbound: [], statuses: [] };
  if (!isRecord(body)) return result;

  for (const entry of asArray(body.entry)) {
    if (!isRecord(entry)) continue;
    for (const change of asArray(entry.changes)) {
      if (!isRecord(change) || !isRecord(change.value)) continue;
      const value = change.value;
      // Un evento de otro número de WhatsApp (el mismo app puede tener varios) no es de este emisor.
      const metadata = isRecord(value.metadata) ? str(value.metadata.phone_number_id) : null;
      if (opts.phoneNumberId && metadata !== null && metadata !== opts.phoneNumberId) continue;

      for (const message of asArray(value.messages)) {
        if (!isRecord(message)) continue;
        const id = str(message.id);
        const from = str(message.from);
        const raw = messageText(message);
        if (!id || !from || raw === null) continue;
        const text = raw.trim().slice(0, MAX_TEXT);
        const phone = normalizeWhatsapp(from);
        if (!text || !phone) continue;
        result.inbound.push({ from: phone, text, messageId: id });
      }

      for (const status of asArray(value.statuses)) {
        if (!isRecord(status)) continue;
        const id = str(status.id);
        const state = str(status.status);
        if (!id || !state || !STATUS_VALUES.has(state)) continue;
        const update: StatusUpdate = { providerMessageId: id, status: state as StatusUpdate["status"] };
        if (state === "failed") update.error = statusError(status);
        result.statuses.push(update);
      }
    }
  }
  return result;
}

async function recordEvent(db: Db, eventId: string, kind: string): Promise<boolean> {
  const { data, error } = await db.rpc("pro_record_webhook_event", { p_event_id: eventId, p_kind: kind });
  if (error) fail("no se pudo registrar el evento", error);
  return data === true;
}

// Si algo falla después de registrar el evento, se borra para que el reintento de Meta lo procese.
// El borrado se revisa: si también falla, se lanza para que quede a la vista en los registros.
async function forgetEvent(db: Db, eventId: string): Promise<void> {
  const { error } = await db.from("webhook_events").delete().eq("provider_event_id", eventId);
  if (error) fail("no se pudo olvidar el evento", error);
}

// Registra el evento y luego actúa. Devuelve false si ya estaba registrado (duplicado).
async function recordThenAct(db: Db, eventId: string, kind: string, act: () => Promise<void>): Promise<boolean> {
  if (!(await recordEvent(db, eventId, kind))) return false;
  try {
    await act();
  } catch (error) {
    await forgetEvent(db, eventId);
    throw error;
  }
  return true;
}

// Error de base con el código de Postgres/PostgREST (sin mensaje original: podría traer datos personales).
export class WebhookDbError extends Error {
  readonly code: string | undefined;
  constructor(context: string, code?: string) {
    super(`webhook: ${context}`);
    this.name = "WebhookDbError";
    this.code = code;
  }
}

function fail(context: string, error?: { code?: string } | null): never {
  throw new WebhookDbError(context, error?.code);
}

type ContactRef = { id: string; business_id: string };

async function lastBusinessFor(db: Db, contactIds: string[]): Promise<string | null> {
  const { data, error } = await db
    .from("outbox_messages")
    .select("business_id")
    .eq("status", "sent")
    .in("contact_id", contactIds)
    .order("sent_at", { ascending: false })
    .limit(1);
  if (error) fail("outbox", error);
  return data?.[0]?.business_id ?? null;
}

async function businessNames(db: Db, ids: string[]): Promise<Map<string, { name: string; owner: string }>> {
  const { data, error } = await db.from("businesses").select("id, name, owner_user_id").in("id", ids);
  if (error) fail("businesses", error);
  return new Map((data ?? []).map((b) => [b.id, { name: b.name, owner: b.owner_user_id }]));
}

// WhatsApp del negocio: el de una de sus placas, a 10 dígitos.
async function businessWhatsapp(db: Db, ownerUserId: string): Promise<string | null> {
  const { data, error } = await db
    .from("qr_codes")
    .select("whatsapp")
    .eq("owner_user_id", ownerUserId)
    .not("whatsapp", "is", null)
    .order("created_at", { ascending: true });
  if (error) fail("plates", error);
  for (const row of data ?? []) {
    const phone = row.whatsapp ? normalizeWhatsapp(row.whatsapp) : null;
    if (phone) return phone;
  }
  return null;
}

async function contactsOf(db: Db, whatsapp: string): Promise<ContactRef[]> {
  const { data, error } = await db.from("contacts").select("id, business_id").eq("whatsapp", whatsapp);
  if (error) fail("contacts", error);
  return data ?? [];
}

// Pide el turno de respuesta (una cada 24 horas por número), envía y, si el envío falla, lo libera.
// Devuelve true solo si se envió. Con force, responde aunque el turno ya estuviera ocupado.
async function sendOnce(
  db: Db,
  sender: MessageSender | null,
  to: string,
  body: string,
  now: Date,
  force: boolean,
): Promise<boolean> {
  if (!sender?.sendText) return false;
  const { data: allowed, error } = await db.rpc("pro_touch_autoreply", { p_whatsapp: to, p_now: now.toISOString() });
  if (error) fail("autoreply", error);
  const mine = allowed === true;
  if (!mine && !force) return false;

  let sent = false;
  try {
    sent = (await sender.sendText({ to, body })).ok;
  } catch {
    sent = false;
  }
  if (!sent && mine) {
    const { error: releaseError } = await db.rpc("pro_release_autoreply", { p_whatsapp: to });
    if (releaseError) fail("release", releaseError);
  }
  return sent;
}

type OptOutResult = { newlyOptedOut: number; text: string };

// Baja: todos los negocios comparten un solo número emisor, así que aplica a todos los que tengan
// ese WhatsApp como contacto. Es idempotente. Devuelve null si el número no es contacto de nadie.
async function applyOptOut(db: Db, message: InboundMessage, now: Date): Promise<OptOutResult | null> {
  const refs = await contactsOf(db, message.from);
  if (refs.length === 0) return null;

  const businessIds = Array.from(new Set(refs.map((c) => c.business_id)));
  let newlyOptedOut = 0;
  for (const businessId of businessIds) {
    const { data, error } = await db.rpc("pro_opt_out", {
      p_business_id: businessId,
      p_whatsapp: message.from,
      p_now: now.toISOString(),
    });
    if (error) fail("opt-out", error);
    newlyOptedOut += typeof data === "number" ? data : 0;
  }

  let text = "Listo, ya no recibirás más mensajes.";
  if (businessIds.length === 1) {
    const name = safeBusinessName((await businessNames(db, businessIds)).get(businessIds[0])?.name ?? null);
    if (name) text = `Listo, ya no recibirás mensajes de ${name}.`;
  }
  return { newlyOptedOut, text };
}

// Respuesta automática genérica: una cada 24 horas por número.
async function autoReply(db: Db, sender: MessageSender | null, message: InboundMessage, now: Date): Promise<boolean> {
  if (!sender?.sendText) return false;
  const refs = await contactsOf(db, message.from);
  if (refs.length === 0) return false;

  // Primero se arma el texto; el turno solo se pide cuando ya hay algo que enviar.
  let text = AUTOREPLY_FALLBACK;
  const lastBusiness = await lastBusinessFor(db, refs.map((c) => c.id));
  if (lastBusiness) {
    const business = (await businessNames(db, [lastBusiness])).get(lastBusiness);
    const name = safeBusinessName(business?.name ?? null);
    const phone = business ? await businessWhatsapp(db, business.owner) : null;
    if (name && phone) text = `Este número solo envía avisos. Para escribirle a ${name}: https://wa.me/52${phone}`;
  }
  return sendOnce(db, sender, message.from, text, now, false);
}

async function handleStatus(db: Db, status: StatusUpdate): Promise<void> {
  if (status.status !== "failed") return;
  const { error } = await db
    .from("outbox_messages")
    .update({ last_error: status.error ?? "Entrega fallida" })
    .eq("provider_message_id", status.providerMessageId)
    .eq("status", "sent");
  if (error) fail("status", error);
}

async function handleInbound(
  db: Db,
  sender: MessageSender | null,
  message: InboundMessage,
  now: Date,
  counts: WebhookCounts,
): Promise<void> {
  if (isOptOutText(message.text)) {
    // La baja se aplica ANTES de registrar el evento: es idempotente y, si algo falla en medio,
    // el reintento de Meta no puede tomarla por duplicado y perderla.
    const result = await applyOptOut(db, message, now);
    const isNew = await recordEvent(db, message.messageId, "inbound");
    if (!isNew) {
      counts.duplicates += 1;
      return;
    }
    try {
      if (result) {
        counts.optOuts += 1;
        // Si todos ya estaban dados de baja, solo se responde si no se ha respondido en 24 horas
        // (cubre el reintento tras un fallo y evita bucles con BAJA repetida).
        if (await sendOnce(db, sender, message.from, result.text, now, result.newlyOptedOut > 0)) counts.replies += 1;
      }
    } catch (error) {
      await forgetEvent(db, message.messageId);
      throw error;
    }
    counts.inbound += 1;
    return;
  }

  const fresh = await recordThenAct(db, message.messageId, "inbound", async () => {
    if (await autoReply(db, sender, message, now)) counts.replies += 1;
  });
  if (fresh) counts.inbound += 1;
  else counts.duplicates += 1;
}

export type WebhookOptions = {
  // Falso con los mensajes apagados: la baja se aplica siempre, pero nunca se envía ninguna respuesta
  // y se ignoran los estados y los demás textos.
  repliesEnabled: boolean;
};

// Procesa cada mensaje y estado una sola vez. Lanza si la base impidió procesarlo (Meta reintenta).
export async function handleWebhook(
  db: Db,
  sender: MessageSender | null,
  parsed: ParsedWebhook,
  now: Date,
  options: WebhookOptions = { repliesEnabled: true },
): Promise<WebhookCounts> {
  const counts: WebhookCounts = { inbound: 0, duplicates: 0, optOuts: 0, replies: 0, statuses: 0 };
  const replySender = options.repliesEnabled ? sender : null;

  for (const message of parsed.inbound) {
    // Con las respuestas apagadas solo importan las bajas: un texto cualquiera no se registra ni se atiende.
    if (!options.repliesEnabled && !isOptOutText(message.text)) continue;
    await handleInbound(db, replySender, message, now, counts);
  }

  if (!options.repliesEnabled) return counts;

  for (const status of parsed.statuses) {
    // Solo los fallos de entrega importan (el resto no cambia nada y llenaría la tabla de eventos).
    if (status.status !== "failed") continue;
    const eventId = `status:${status.providerMessageId}:${status.status}`;
    if (await recordThenAct(db, eventId, "status", () => handleStatus(db, status))) counts.statuses += 1;
    else counts.duplicates += 1;
  }

  return counts;
}

// Borra lo que ya no hace falta para evitar duplicados: eventos y turnos de respuesta de más de 30 días.
export async function purgeOldWebhookData(db: Db, now: Date): Promise<void> {
  const cutoff = new Date(now.getTime() - RETENTION_MS).toISOString();
  const events = await db.from("webhook_events").delete().lt("received_at", cutoff);
  if (events.error) fail("purga de eventos", events.error);
  const replies = await db.from("inbound_autoreplies").delete().lt("last_reply_at", cutoff);
  if (replies.error) fail("purga de respuestas", replies.error);
}

export type WebhookOutcome = { status: 200 } | { status: 500 };

// Envuelve handleWebhook para la ruta: si la base todavía no tiene las tablas de mensajes (migraciones sin
// aplicar) se registra una sola línea sin datos personales y se responde 200 para que Meta no reintente
// para siempre; cualquier otro error de base responde 500 (Meta reintenta).
export async function processWebhook(
  db: Db,
  sender: MessageSender | null,
  parsed: ParsedWebhook,
  now: Date,
  options: WebhookOptions,
): Promise<WebhookOutcome> {
  try {
    await handleWebhook(db, sender, parsed, now, options);
    return { status: 200 };
  } catch (error) {
    if (isMissingSchemaError(error)) {
      logServerError("POST /api/webhooks/whatsapp", new Error("faltan las tablas de mensajes: aplica las migraciones"));
      return { status: 200 };
    }
    logServerError("POST /api/webhooks/whatsapp", error);
    return { status: 500 };
  }
}
