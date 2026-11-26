import { createHmac, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizeWhatsapp } from "@/lib/pro/early-access";
import { isOptOutText } from "@/lib/pro/messaging";
import type { MessageSender } from "@/lib/pro/sender";
import type { Database } from "@/lib/types";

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
const STATUS_VALUES = new Set(["sent", "delivered", "read", "failed"]);
const AUTOREPLY_FALLBACK = "Este número solo envía avisos. Si quieres dejar de recibirlos, responde BAJA.";

// HMAC-SHA256 del cuerpo crudo, cabecera "sha256=<hex>". Comparación en tiempo constante.
export function verifySignature(rawBody: string, header: string | null, secret: string): boolean {
  if (!header || !secret || !header.startsWith(SIGNATURE_PREFIX)) return false;
  const hex = header.slice(SIGNATURE_PREFIX.length);
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) return false;
  const given = Buffer.from(hex, "hex");
  const expected = createHmac("sha256", secret).update(Buffer.from(rawBody, "utf8")).digest();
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
export function parseWebhook(body: unknown): ParsedWebhook {
  const result: ParsedWebhook = { inbound: [], statuses: [] };
  if (!isRecord(body)) return result;

  for (const entry of asArray(body.entry)) {
    if (!isRecord(entry)) continue;
    for (const change of asArray(entry.changes)) {
      if (!isRecord(change) || !isRecord(change.value)) continue;
      const value = change.value;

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
  if (error) throw new Error("webhook: no se pudo registrar el evento");
  return data === true;
}

// Si algo falla después de registrar el evento, se borra para que el reintento de Meta lo procese.
async function forgetEvent(db: Db, eventId: string): Promise<void> {
  try {
    await db.from("webhook_events").delete().eq("provider_event_id", eventId);
  } catch {
    // Sin más recurso: el error original ya se propaga.
  }
}

function fail(context: string): never {
  throw new Error(`webhook: ${context}`);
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
  if (error) fail("outbox");
  return data?.[0]?.business_id ?? null;
}

async function businessNames(db: Db, ids: string[]): Promise<Map<string, { name: string; owner: string }>> {
  const { data, error } = await db.from("businesses").select("id, name, owner_user_id").in("id", ids);
  if (error) fail("businesses");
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
  if (error) fail("plates");
  for (const row of data ?? []) {
    const phone = row.whatsapp ? normalizeWhatsapp(row.whatsapp) : null;
    if (phone) return phone;
  }
  return null;
}

async function reply(sender: MessageSender | null, to: string, body: string): Promise<boolean> {
  if (!sender?.sendText) return false;
  const result = await sender.sendText({ to, body });
  return result.ok;
}

async function handleInbound(
  db: Db,
  sender: MessageSender | null,
  message: InboundMessage,
  now: Date,
  counts: WebhookCounts,
): Promise<void> {
  const { data: contacts, error } = await db.from("contacts").select("id, business_id").eq("whatsapp", message.from);
  if (error) fail("contacts");
  const refs: ContactRef[] = contacts ?? [];
  if (refs.length === 0) return;

  const lastBusiness = await lastBusinessFor(db, refs.map((c) => c.id));

  if (isOptOutText(message.text)) {
    const targets = lastBusiness ? [lastBusiness] : Array.from(new Set(refs.map((c) => c.business_id)));
    for (const businessId of targets) {
      const { error: rpcError } = await db.rpc("pro_opt_out", {
        p_business_id: businessId,
        p_whatsapp: message.from,
        p_now: now.toISOString(),
      });
      if (rpcError) fail("opt-out");
    }
    counts.optOuts += 1;

    let text = "Listo, ya no recibirás más mensajes.";
    if (targets.length === 1) {
      const names = await businessNames(db, targets);
      const name = names.get(targets[0])?.name;
      if (name) text = `Listo, ya no recibirás mensajes de ${name}.`;
    }
    if (await reply(sender, message.from, text)) counts.replies += 1;
    return;
  }

  // Respuesta automática genérica: una cada 24 horas por número.
  if (!sender?.sendText) return;
  const { data: allowed, error: touchError } = await db.rpc("pro_touch_autoreply", {
    p_whatsapp: message.from,
    p_now: now.toISOString(),
  });
  if (touchError) fail("autoreply");
  if (allowed !== true) return;

  let text = AUTOREPLY_FALLBACK;
  if (lastBusiness) {
    const business = (await businessNames(db, [lastBusiness])).get(lastBusiness);
    const phone = business ? await businessWhatsapp(db, business.owner) : null;
    if (business && phone) {
      text = `Este número solo envía avisos. Para escribirle a ${business.name}: https://wa.me/52${phone}`;
    }
  }
  if (await reply(sender, message.from, text)) counts.replies += 1;
}

async function handleStatus(db: Db, status: StatusUpdate): Promise<void> {
  if (status.status !== "failed") return;
  const { error } = await db
    .from("outbox_messages")
    .update({ last_error: status.error ?? "Entrega fallida" })
    .eq("provider_message_id", status.providerMessageId)
    .eq("status", "sent");
  if (error) fail("status");
}

// Procesa cada mensaje y estado una sola vez. Lanza si la base impidió procesarlo (Meta reintenta).
export async function handleWebhook(
  db: Db,
  sender: MessageSender | null,
  parsed: ParsedWebhook,
  now: Date,
): Promise<WebhookCounts> {
  const counts: WebhookCounts = { inbound: 0, duplicates: 0, optOuts: 0, replies: 0, statuses: 0 };

  for (const message of parsed.inbound) {
    const eventId = message.messageId;
    if (!(await recordEvent(db, eventId, "inbound"))) {
      counts.duplicates += 1;
      continue;
    }
    try {
      await handleInbound(db, sender, message, now, counts);
      counts.inbound += 1;
    } catch (error) {
      await forgetEvent(db, eventId);
      throw error;
    }
  }

  for (const status of parsed.statuses) {
    const eventId = `status:${status.providerMessageId}:${status.status}`;
    if (!(await recordEvent(db, eventId, "status"))) {
      counts.duplicates += 1;
      continue;
    }
    try {
      await handleStatus(db, status);
      counts.statuses += 1;
    } catch (error) {
      await forgetEvent(db, eventId);
      throw error;
    }
  }

  return counts;
}
