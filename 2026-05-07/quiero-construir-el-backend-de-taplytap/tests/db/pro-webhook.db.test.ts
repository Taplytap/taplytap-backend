import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { MessageSender } from "@/lib/pro/sender";
import { handleWebhook, type InboundMessage, type ParsedWebhook } from "@/lib/pro/whatsapp-webhook";
import type { Database } from "@/lib/types";
import { createPlate, createUser, randomId, randomWhatsapp, serviceClient } from "./helpers";

const db = serviceClient();
const typed = db as unknown as SupabaseClient<Database>;
const userIds: string[] = [];
const plateCodes: string[] = [];
const NOW = new Date("2030-06-10T18:00:00Z");

afterEach(async () => {
  // qr_codes.owner_user_id no tiene cascade: las placas se borran antes que a sus dueños.
  if (plateCodes.length > 0) await db.from("qr_codes").delete().in("code", plateCodes.splice(0));
  while (userIds.length > 0) {
    const id = userIds.pop();
    if (id) await db.auth.admin.deleteUser(id);
  }
});

type TextInput = { to: string; body: string };
type Recorder = MessageSender & { texts: TextInput[] };

function recorder(withText = true): Recorder {
  const texts: TextInput[] = [];
  const sender: Recorder = {
    texts,
    async sendTemplate() {
      throw new Error("no se envían plantillas desde el webhook");
    },
  };
  if (withText) {
    sender.sendText = async (input) => {
      texts.push(input);
      return { ok: true, providerMessageId: randomId("wamid.") };
    };
  }
  return sender;
}

async function newBusiness(name = "Cafe Sol"): Promise<{ id: string; ownerId: string }> {
  const ownerId = await createUser(db);
  userIds.push(ownerId);
  const { data, error } = await db
    .from("businesses")
    .insert({ owner_user_id: ownerId, name, plan: "pro" })
    .select("id")
    .single();
  assert.equal(error, null, error?.message);
  return { id: data?.id as string, ownerId };
}

async function newContact(businessId: string, whatsapp: string): Promise<string> {
  const { data, error } = await db
    .from("contacts")
    .insert({ business_id: businessId, name: "Ana Prueba", whatsapp, opt_in: true })
    .select("id")
    .single();
  assert.equal(error, null, error?.message);
  return data?.id as string;
}

async function addOutbox(
  businessId: string,
  contactId: string,
  status: "sent" | "queued",
  extra: Record<string, unknown> = {},
): Promise<string> {
  const { data, error } = await db
    .from("outbox_messages")
    .insert({
      business_id: businessId,
      contact_id: contactId,
      kind: "welcome",
      template_name: "taplytap_bienvenida",
      dedupe_key: randomId("k"),
      status,
      ...extra,
    })
    .select("id")
    .single();
  assert.equal(error, null, error?.message);
  return data?.id as string;
}

function inbound(from: string, text: string, messageId = randomId("wamid.IN")): ParsedWebhook {
  const message: InboundMessage = { from, text, messageId };
  return { inbound: [message], statuses: [] };
}

async function contactOf(id: string) {
  const { data } = await db.from("contacts").select("opted_out_at").eq("id", id).single();
  return data as { opted_out_at: string | null };
}

async function outboxOf(id: string) {
  const { data } = await db.from("outbox_messages").select("status, skip_reason, last_error, attempts").eq("id", id).single();
  return data as { status: string; skip_reason: string | null; last_error: string | null; attempts: number };
}

describe("webhook entrante de WhatsApp", () => {
  it("una baja detiene lo encolado y marca solo al negocio que escribió por última vez", async () => {
    const phone = randomWhatsapp();
    const a = await newBusiness("Cafe Sol");
    const b = await newBusiness("Gym Norte");
    const contactA = await newContact(a.id, phone);
    const contactB = await newContact(b.id, phone);
    await addOutbox(a.id, contactA, "sent", { sent_at: "2030-06-01T10:00:00Z", provider_message_id: randomId("w") });
    await addOutbox(b.id, contactB, "sent", { sent_at: "2030-06-05T10:00:00Z", provider_message_id: randomId("w") });
    const queuedA = await addOutbox(a.id, contactA, "queued");
    const queuedB = await addOutbox(b.id, contactB, "queued");

    const sender = recorder();
    const counts = await handleWebhook(typed, sender, inbound(phone, "BAJA"), NOW);

    assert.equal(counts.optOuts, 1);
    assert.equal(counts.replies, 1);
    assert.equal((await contactOf(contactB)).opted_out_at !== null, true);
    assert.equal((await contactOf(contactA)).opted_out_at, null);
    assert.deepEqual(await outboxOf(queuedB), { status: "skipped", skip_reason: "opted_out", last_error: null, attempts: 0 });
    assert.equal((await outboxOf(queuedA)).status, "queued");
    assert.deepEqual(sender.texts, [{ to: phone, body: "Listo, ya no recibirás mensajes de Gym Norte." }]);
  });

  it("sin mensajes previos, la baja aplica a todos los negocios con ese número", async () => {
    const phone = randomWhatsapp();
    const a = await newBusiness("Cafe Sol");
    const b = await newBusiness("Gym Norte");
    const contactA = await newContact(a.id, phone);
    const contactB = await newContact(b.id, phone);
    const queuedA = await addOutbox(a.id, contactA, "queued");

    const sender = recorder();
    await handleWebhook(typed, sender, inbound(phone, "stop"), NOW);

    assert.notEqual((await contactOf(contactA)).opted_out_at, null);
    assert.notEqual((await contactOf(contactB)).opted_out_at, null);
    assert.equal((await outboxOf(queuedA)).skip_reason, "opted_out");
    assert.deepEqual(sender.texts, [{ to: phone, body: "Listo, ya no recibirás más mensajes." }]);
  });

  it("el mismo mensaje entrante procesado dos veces responde una sola vez y no cambia nada", async () => {
    const phone = randomWhatsapp();
    const a = await newBusiness();
    const contact = await newContact(a.id, phone);
    await addOutbox(a.id, contact, "sent", { sent_at: "2030-06-01T10:00:00Z", provider_message_id: randomId("w") });
    const payload = inbound(phone, "baja");

    const sender = recorder();
    const first = await handleWebhook(typed, sender, payload, NOW);
    const optedOutAt = (await contactOf(contact)).opted_out_at;
    const second = await handleWebhook(typed, sender, payload, new Date(NOW.getTime() + 3_600_000));

    assert.equal(first.replies, 1);
    assert.equal(second.duplicates, 1);
    assert.equal(second.replies, 0);
    assert.equal(sender.texts.length, 1);
    assert.equal((await contactOf(contact)).opted_out_at, optedOutAt);
  });

  it("un texto cualquiera recibe una respuesta con el enlace del negocio y la segunda en 24 horas no", async () => {
    const phone = randomWhatsapp();
    const a = await newBusiness("Cafe Sol");
    plateCodes.push(await createPlate(db, a.ownerId, { whatsapp: "33 1234 5678" }));
    const contact = await newContact(a.id, phone);
    await addOutbox(a.id, contact, "sent", { sent_at: "2030-06-01T10:00:00Z", provider_message_id: randomId("w") });

    const sender = recorder();
    const first = await handleWebhook(typed, sender, inbound(phone, "¿Hasta qué hora abren?"), NOW);
    const second = await handleWebhook(typed, sender, inbound(phone, "hola?"), new Date(NOW.getTime() + 3_600_000));
    const third = await handleWebhook(typed, sender, inbound(phone, "hola otra vez"), new Date(NOW.getTime() + 25 * 3_600_000));

    assert.equal(first.replies, 1);
    assert.equal(second.replies, 0);
    assert.equal(third.replies, 1);
    assert.deepEqual(sender.texts.map((t) => t.body), [
      "Este número solo envía avisos. Para escribirle a Cafe Sol: https://wa.me/523312345678",
      "Este número solo envía avisos. Para escribirle a Cafe Sol: https://wa.me/523312345678",
    ]);
    assert.equal((await contactOf(contact)).opted_out_at, null);
  });

  it("sin número usable del negocio, la respuesta ofrece responder BAJA", async () => {
    const phone = randomWhatsapp();
    const a = await newBusiness();
    plateCodes.push(await createPlate(db, a.ownerId, { whatsapp: "123" }));
    const contact = await newContact(a.id, phone);
    await addOutbox(a.id, contact, "sent", { sent_at: "2030-06-01T10:00:00Z", provider_message_id: randomId("w") });

    const sender = recorder();
    await handleWebhook(typed, sender, inbound(phone, "hola"), NOW);
    assert.deepEqual(sender.texts, [
      { to: phone, body: "Este número solo envía avisos. Si quieres dejar de recibirlos, responde BAJA." },
    ]);
  });

  it("un número desconocido no genera respuesta ni cambios", async () => {
    const phone = randomWhatsapp();
    const sender = recorder();
    const counts = await handleWebhook(typed, sender, inbound(phone, "BAJA"), NOW);
    await handleWebhook(typed, sender, inbound(phone, "hola"), NOW);
    assert.equal(sender.texts.length, 0);
    assert.equal(counts.optOuts, 0);
    const { data } = await db.from("inbound_autoreplies").select("whatsapp").eq("whatsapp", phone);
    assert.deepEqual(data, []);
  });

  it("un estado failed guarda el error saneado y no toca uso, estado ni intentos", async () => {
    const a = await newBusiness();
    const contact = await newContact(a.id, randomWhatsapp());
    const wamid = randomId("wamid.OUT");
    const outboxId = await addOutbox(a.id, contact, "sent", { sent_at: "2030-06-01T10:00:00Z", provider_message_id: wamid, attempts: 1 });
    await db.from("message_usage").insert({ business_id: a.id, month: "2030-06-01", sent: 7 });

    const parsed: ParsedWebhook = {
      inbound: [],
      statuses: [
        { providerMessageId: wamid, status: "delivered" },
        { providerMessageId: wamid, status: "failed", error: "Entrega fallida (code 131026)" },
      ],
    };
    const sender = recorder();
    const counts = await handleWebhook(typed, sender, parsed, NOW);
    const again = await handleWebhook(typed, sender, parsed, NOW);

    assert.equal(counts.statuses, 2);
    assert.equal(again.duplicates, 2);
    assert.deepEqual(await outboxOf(outboxId), { status: "sent", skip_reason: null, last_error: "Entrega fallida (code 131026)", attempts: 1 });
    const { data: usage } = await db.from("message_usage").select("sent").eq("business_id", a.id).single();
    assert.equal(usage?.sent, 7);
    assert.equal(sender.texts.length, 0);
  });

  it("sin sendText no se intenta responder, pero la baja sí se aplica y no se gasta el límite de 24 horas", async () => {
    const phone = randomWhatsapp();
    const a = await newBusiness();
    const contact = await newContact(a.id, phone);
    await addOutbox(a.id, contact, "sent", { sent_at: "2030-06-01T10:00:00Z", provider_message_id: randomId("w") });
    const quiet = recorder(false);

    const generic = await handleWebhook(typed, quiet, inbound(phone, "hola"), NOW);
    assert.equal(generic.replies, 0);
    const { data: touched } = await db.from("inbound_autoreplies").select("whatsapp").eq("whatsapp", phone);
    assert.deepEqual(touched, []);

    const optOut = await handleWebhook(typed, quiet, inbound(phone, "baja"), NOW);
    assert.equal(optOut.optOuts, 1);
    assert.equal(optOut.replies, 0);
    assert.notEqual((await contactOf(contact)).opted_out_at, null);

    const none = await handleWebhook(typed, null, inbound(phone, "hola"), NOW);
    assert.equal(none.replies, 0);
  });

  it("pro_touch_autoreply y pro_record_webhook_event son atómicas con llamadas simultáneas", async () => {
    const phone = randomWhatsapp();
    const touches = await Promise.all(
      Array.from({ length: 6 }, () => db.rpc("pro_touch_autoreply", { p_whatsapp: phone, p_now: NOW.toISOString() })),
    );
    assert.equal(touches.filter((r) => r.data === true).length, 1);

    const eventId = randomId("wamid.EV");
    const records = await Promise.all(
      Array.from({ length: 6 }, () => db.rpc("pro_record_webhook_event", { p_event_id: eventId, p_kind: "inbound" })),
    );
    assert.equal(records.filter((r) => r.data === true).length, 1);
  });

  it("anon no puede leer ni llamar las funciones del webhook", async () => {
    const { createClient } = await import("@supabase/supabase-js");
    const anon = createClient(process.env.SUPABASE_TEST_URL as string, process.env.SUPABASE_TEST_ANON_KEY as string, {
      auth: { persistSession: false },
    });
    const rpc = await anon.rpc("pro_record_webhook_event", { p_event_id: "x", p_kind: "inbound" });
    assert.notEqual(rpc.error, null);
    const read = await anon.from("webhook_events").select("*");
    assert.deepEqual(read.data ?? [], []);
  });
});
