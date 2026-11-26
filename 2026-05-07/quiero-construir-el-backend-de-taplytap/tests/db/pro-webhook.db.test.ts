import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { MessageSender } from "@/lib/pro/sender";
import { handleWebhook, processWebhook, purgeOldWebhookData, type InboundMessage, type ParsedWebhook } from "@/lib/pro/whatsapp-webhook";
import type { Database } from "@/lib/types";
import { createPlate, createUser, randomId, randomWhatsapp, serviceClient } from "./helpers";

const db = serviceClient();
const typed = db as unknown as SupabaseClient<Database>;
const userIds: string[] = [];
const plateCodes: string[] = [];
const eventIds: string[] = [];
const phones: string[] = [];
const NOW = new Date("2030-06-10T18:00:00Z");

function newPhone(): string {
  const phone = randomWhatsapp();
  phones.push(phone);
  return phone;
}

afterEach(async () => {
  if (eventIds.length > 0) await db.from("webhook_events").delete().in("provider_event_id", eventIds.splice(0));
  if (phones.length > 0) await db.from("inbound_autoreplies").delete().in("whatsapp", phones.splice(0));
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

type Wrap = { failRpc?: string[]; failEventDelete?: boolean; code?: string };

// Cliente que falla donde se le pide: supabase-js devuelve { error }, no lanza.
function wrap(options: Wrap): SupabaseClient<Database> {
  const boom = { data: null, error: { message: "fallo simulado", code: options.code } };
  const proxy = new Proxy(typed, {
    get(target, prop) {
      if (prop === "rpc") {
        return (name: string, args?: unknown) =>
          options.failRpc?.includes(name)
            ? Promise.resolve(boom)
            : (target.rpc as unknown as (n: string, a?: unknown) => unknown).call(target, name, args);
      }
      if (prop === "from" && options.failEventDelete) {
        return (table: string) =>
          table === "webhook_events"
            ? { delete: () => ({ eq: () => Promise.resolve(boom) }) }
            : (target.from as unknown as (t: string) => unknown).call(target, table);
      }
      const value = Reflect.get(target, prop);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  return proxy as unknown as SupabaseClient<Database>;
}

function inbound(from: string, text: string, messageId = randomId("wamid.IN")): ParsedWebhook {
  eventIds.push(messageId);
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
  it("una baja con un solo negocio detiene lo encolado y responde con su nombre", async () => {
    const phone = newPhone();
    const a = await newBusiness("Cafe Sol");
    const contactA = await newContact(a.id, phone);
    await addOutbox(a.id, contactA, "sent", { sent_at: "2030-06-01T10:00:00Z", provider_message_id: randomId("w") });
    const queuedA = await addOutbox(a.id, contactA, "queued");

    const sender = recorder();
    const counts = await handleWebhook(typed, sender, inbound(phone, "BAJA"), NOW);

    assert.equal(counts.optOuts, 1);
    assert.equal(counts.replies, 1);
    assert.notEqual((await contactOf(contactA)).opted_out_at, null);
    assert.deepEqual(await outboxOf(queuedA), { status: "skipped", skip_reason: "opted_out", last_error: null, attempts: 0 });
    assert.deepEqual(sender.texts, [{ to: phone, body: "Listo, ya no recibirás mensajes de Cafe Sol." }]);
  });

  it("una baja aplica a todos los negocios con ese número aunque solo uno le haya escrito, y repetirla no responde", async () => {
    const phone = newPhone();
    const a = await newBusiness("Cafe Sol");
    const b = await newBusiness("Gym Norte");
    const c = await newBusiness("Salon Luna");
    const contactA = await newContact(a.id, phone);
    const contactB = await newContact(b.id, phone);
    const contactC = await newContact(c.id, phone);
    await addOutbox(b.id, contactB, "sent", { sent_at: "2030-06-05T10:00:00Z", provider_message_id: randomId("w") });
    const queued = [await addOutbox(a.id, contactA, "queued"), await addOutbox(c.id, contactC, "queued")];

    const sender = recorder();
    await handleWebhook(typed, sender, inbound(phone, "stop"), NOW);

    for (const id of [contactA, contactB, contactC]) assert.notEqual((await contactOf(id)).opted_out_at, null);
    for (const id of queued) assert.equal((await outboxOf(id)).skip_reason, "opted_out");
    assert.deepEqual(sender.texts, [{ to: phone, body: "Listo, ya no recibirás más mensajes." }]);

    const again = await handleWebhook(typed, sender, inbound(phone, "BAJA"), new Date(NOW.getTime() + 3_600_000));
    assert.equal(again.replies, 0);
    assert.equal(sender.texts.length, 1);
  });

  it("si falla el registro del evento la baja ya quedó aplicada; reintentar responde una sola vez", async () => {
    const phone = newPhone();
    const a = await newBusiness("Cafe Sol");
    const contact = await newContact(a.id, phone);
    const queued = await addOutbox(a.id, contact, "queued");
    const payload = inbound(phone, "BAJA");
    const messageId = payload.inbound[0].messageId;

    const sender = recorder();
    await assert.rejects(handleWebhook(wrap({ failRpc: ["pro_record_webhook_event"] }), sender, payload, NOW));
    assert.notEqual((await contactOf(contact)).opted_out_at, null);
    assert.equal((await outboxOf(queued)).skip_reason, "opted_out");
    assert.equal(sender.texts.length, 0);

    const retry = await handleWebhook(typed, sender, payload, new Date(NOW.getTime() + 60_000));
    assert.equal(retry.duplicates, 0);
    assert.equal(sender.texts.length, 1);
    const { data: rows } = await db.from("webhook_events").select("provider_event_id").eq("provider_event_id", messageId);
    assert.equal(rows?.length, 1);

    const replay = await handleWebhook(typed, sender, payload, new Date(NOW.getTime() + 120_000));
    assert.equal(replay.duplicates, 1);
    assert.equal(sender.texts.length, 1);
  });

  it("si procesar falla tras registrar el evento, el evento se borra; si el borrado también falla, se lanza", async () => {
    const phone = newPhone();
    const a = await newBusiness();
    await newContact(a.id, phone);
    const payload = inbound(phone, "hola");
    const messageId = payload.inbound[0].messageId;

    await assert.rejects(handleWebhook(wrap({ failRpc: ["pro_touch_autoreply"] }), recorder(), payload, NOW));
    const { data: gone } = await db.from("webhook_events").select("provider_event_id").eq("provider_event_id", messageId);
    assert.deepEqual(gone, []);

    await assert.rejects(
      handleWebhook(wrap({ failRpc: ["pro_touch_autoreply"], failEventDelete: true }), recorder(), payload, NOW),
      /no se pudo olvidar el evento/,
    );
    const { data: kept } = await db.from("webhook_events").select("provider_event_id").eq("provider_event_id", messageId);
    assert.equal(kept?.length, 1);
  });

  it("un envío fallido libera el turno: el siguiente texto sí se responde", async () => {
    const phone = newPhone();
    const a = await newBusiness();
    await newContact(a.id, phone);
    const texts: TextInput[] = [];
    let healthy = false;
    const sender: MessageSender = {
      async sendTemplate() {
        throw new Error("no se envían plantillas desde el webhook");
      },
      async sendText(input) {
        if (!healthy) return { ok: false, kind: "retryable", retryable: true, error: "WhatsApp 500" };
        texts.push(input);
        return { ok: true, providerMessageId: randomId("wamid.") };
      },
    };

    const first = await handleWebhook(typed, sender, inbound(phone, "hola"), NOW);
    assert.equal(first.replies, 0);
    healthy = true;
    const second = await handleWebhook(typed, sender, inbound(phone, "hola otra vez"), new Date(NOW.getTime() + 60_000));
    assert.equal(second.replies, 1);
    assert.equal(texts.length, 1);
  });

  it("el mismo mensaje entrante procesado dos veces responde una sola vez y no cambia nada", async () => {
    const phone = newPhone();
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
    const phone = newPhone();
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
    const phone = newPhone();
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
    const phone = newPhone();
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

    eventIds.push(`status:${wamid}:delivered`, `status:${wamid}:failed`);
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

    // Solo los fallos de entrega se procesan y se registran; delivered/sent/read se ignoran.
    assert.equal(counts.statuses, 1);
    assert.equal(again.duplicates, 1);
    const { data: recorded } = await db.from("webhook_events").select("provider_event_id").in("provider_event_id", [`status:${wamid}:delivered`, `status:${wamid}:failed`]);
    assert.deepEqual(recorded?.map((row) => row.provider_event_id), [`status:${wamid}:failed`]);
    assert.deepEqual(await outboxOf(outboxId), { status: "sent", skip_reason: null, last_error: "Entrega fallida (code 131026)", attempts: 1 });
    const { data: usage } = await db.from("message_usage").select("sent").eq("business_id", a.id).single();
    assert.equal(usage?.sent, 7);
    assert.equal(sender.texts.length, 0);
  });

  it("sin sendText no se intenta responder, pero la baja sí se aplica y no se gasta el límite de 24 horas", async () => {
    const phone = newPhone();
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
    const phone = newPhone();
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

describe("webhook con los mensajes apagados (repliesEnabled: false)", () => {
  const OFF = { repliesEnabled: false } as const;

  it("una baja firmada se aplica: contacto dado de baja, lo encolado se omite y nunca se llama al remitente", async () => {
    const phone = newPhone();
    const a = await newBusiness("Cafe Sol");
    const contact = await newContact(a.id, phone);
    await addOutbox(a.id, contact, "sent", { sent_at: "2030-06-01T10:00:00Z", provider_message_id: randomId("w") });
    const queued = await addOutbox(a.id, contact, "queued");
    const sender = recorder();

    const parsed = inbound(phone, "BAJA");
    const counts = await handleWebhook(typed, sender, parsed, NOW, OFF);

    assert.equal(counts.optOuts, 1);
    assert.equal(counts.replies, 0);
    assert.equal(sender.texts.length, 0);
    assert.notEqual((await contactOf(contact)).opted_out_at, null);
    assert.deepEqual(await outboxOf(queued), { status: "skipped", skip_reason: "opted_out", last_error: null, attempts: 0 });
    // El evento queda registrado: un reintento de Meta no lo procesa dos veces.
    const { data } = await db.from("webhook_events").select("provider_event_id").eq("provider_event_id", parsed.inbound[0].messageId);
    assert.equal(data?.length, 1);
    const { data: touched } = await db.from("inbound_autoreplies").select("whatsapp").eq("whatsapp", phone);
    assert.deepEqual(touched, []);
  });

  it("un texto cualquiera y los estados no hacen nada ni se registran", async () => {
    const phone = newPhone();
    const a = await newBusiness();
    const contact = await newContact(a.id, phone);
    const wamid = randomId("wamid.OUT");
    const outboxId = await addOutbox(a.id, contact, "sent", { sent_at: "2030-06-01T10:00:00Z", provider_message_id: wamid });
    const sender = recorder();
    const generic = inbound(phone, "hola");
    eventIds.push(`status:${wamid}:failed`);

    const counts = await handleWebhook(
      typed,
      sender,
      { inbound: generic.inbound, statuses: [{ providerMessageId: wamid, status: "failed", error: "Entrega fallida (code 131026)" }] },
      NOW,
      OFF,
    );

    assert.deepEqual(counts, { inbound: 0, duplicates: 0, optOuts: 0, replies: 0, statuses: 0 });
    assert.equal(sender.texts.length, 0);
    assert.equal((await outboxOf(outboxId)).last_error, null);
    const { data } = await db
      .from("webhook_events")
      .select("provider_event_id")
      .in("provider_event_id", [generic.inbound[0].messageId, `status:${wamid}:failed`]);
    assert.deepEqual(data, []);
  });

  it("si faltan las tablas de mensajes (código 42P01 / PGRST205 / PGRST202 / 42883) responde 200; otro error de base, 500", async () => {
    const payload = inbound(newPhone(), "BAJA");
    for (const code of ["42P01", "42883", "PGRST202", "PGRST205"]) {
      const outcome = await processWebhook(wrap({ failRpc: ["pro_record_webhook_event"], code }), recorder(), payload, NOW, OFF);
      assert.deepEqual(outcome, { status: 200 }, code);
    }
    const other = await processWebhook(wrap({ failRpc: ["pro_record_webhook_event"], code: "XX000" }), recorder(), payload, NOW, OFF);
    assert.deepEqual(other, { status: 500 });
    const none = await processWebhook(wrap({ failRpc: ["pro_record_webhook_event"] }), recorder(), payload, NOW, OFF);
    assert.deepEqual(none, { status: 500 });
  });
});

describe("purgeOldWebhookData", () => {
  it("borra eventos y turnos de respuesta de más de 30 días y conserva los recientes", async () => {
    const oldPhone = newPhone();
    const freshPhone = newPhone();
    const oldEvent = randomId("evt.old");
    const freshEvent = randomId("evt.new");
    eventIds.push(oldEvent, freshEvent);
    await db.from("webhook_events").insert([
      { provider_event_id: oldEvent, kind: "inbound", received_at: new Date(NOW.getTime() - 31 * 86_400_000).toISOString() },
      { provider_event_id: freshEvent, kind: "inbound", received_at: new Date(NOW.getTime() - 29 * 86_400_000).toISOString() },
    ]);
    await db.from("inbound_autoreplies").insert([
      { whatsapp: oldPhone, last_reply_at: new Date(NOW.getTime() - 31 * 86_400_000).toISOString() },
      { whatsapp: freshPhone, last_reply_at: new Date(NOW.getTime() - 29 * 86_400_000).toISOString() },
    ]);

    await purgeOldWebhookData(typed, NOW);

    const { data: events } = await db.from("webhook_events").select("provider_event_id").in("provider_event_id", [oldEvent, freshEvent]);
    assert.deepEqual(events?.map((row) => row.provider_event_id), [freshEvent]);
    const { data: replies } = await db.from("inbound_autoreplies").select("whatsapp").in("whatsapp", [oldPhone, freshPhone]);
    assert.deepEqual(replies?.map((row) => row.whatsapp), [freshPhone]);
  });
});
