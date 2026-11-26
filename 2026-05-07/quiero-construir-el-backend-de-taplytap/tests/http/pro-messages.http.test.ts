import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { after, before, describe, it } from "node:test";
import { createPlate, createUser, quietPreexistingBusinesses, randomId, randomWhatsapp, serviceClient } from "../db/helpers";

// Mensajes de punta a punta contra la app corriendo con la base LOCAL en modo `log` (nunca se llama a WhatsApp).
// Primero: `npm run db:start` y `npm run dev:local` (exporta CRON_SECRET, WHATSAPP_APP_SECRET y el token de
// verificación locales). Luego: `npm run test:http`.
const APP_URL = (process.env.APP_TEST_URL ?? "http://localhost:3110").replace(/\/$/, "");
const CRON_SECRET = "secreto-local-de-pruebas";
const APP_SECRET = "secreto-webhook-local";
const VERIFY_TOKEN = "token-local";
const db = serviceClient();
const userIds: string[] = [];
const codes: string[] = [];
const eventIds: string[] = [];
let restoreBusinesses: () => Promise<void> = async () => {};

type Setup = { businessId: string; code: string };
const setup: Partial<Setup> = {};
const state: { contactId?: string; outboxId?: string; phone: string } = { phone: randomWhatsapp() };

function runJob(secret?: string): Promise<Response> {
  return fetch(`${APP_URL}/api/jobs/pro-messages`, {
    method: "POST",
    headers: secret ? { Authorization: `Bearer ${secret}` } : {},
  });
}

function signed(body: string): Record<string, string> {
  const signature = `sha256=${createHmac("sha256", APP_SECRET).update(body).digest("hex")}`;
  return { "Content-Type": "application/json", "X-Hub-Signature-256": signature };
}

function currentMonthKey(): string {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/Mexico_City", year: "numeric", month: "2-digit" }).formatToParts(new Date());
  const pick = (type: string) => parts.find((p) => p.type === type)?.value;
  return `${pick("year")}-${pick("month")}-01`;
}

before(async () => {
  try {
    await fetch(`${APP_URL}/`, { redirect: "manual" });
  } catch {
    throw new Error(
      `No pude conectar con la app en ${APP_URL}. Corre \`npm run dev:local\` en otra terminal ` +
        "(o define APP_TEST_URL) y vuelve a lanzar `npm run test:http`.",
    );
  }
  // El trabajo drena la cola global: se silencian los negocios que ya existían (sembrado local).
  restoreBusinesses = await quietPreexistingBusinesses(db);

  const owner = await createUser(db);
  userIds.push(owner);
  const { data: business, error } = await db
    .from("businesses")
    .insert({ owner_user_id: owner, name: `Cafe ${randomId("m")}`, giro: "restaurante", plan: "intermedio" })
    .select("id")
    .single();
  assert.equal(error, null, error?.message);
  const businessId = business?.id as string;
  const settings = await db.from("message_settings").insert({ business_id: businessId, welcome_on: true, birthday_on: false, inactive_on: false });
  assert.equal(settings.error, null, settings.error?.message);
  const benefit = await db.from("benefits").insert({ business_id: businessId, kind: "wifi", title: "WiFi de prueba", value: randomId("wifi"), is_active: true });
  assert.equal(benefit.error, null, benefit.error?.message);
  const code = await createPlate(db, owner, { mode: "capture", business_id: businessId });
  codes.push(code);
  setup.businessId = businessId;
  setup.code = code;
});

// Borrar usuarios borra en cascada negocios, contactos, cola y uso; las placas y eventos se limpian aparte.
after(async () => {
  if (eventIds.length > 0) await db.from("webhook_events").delete().in("provider_event_id", eventIds);
  await db.from("inbound_autoreplies").delete().eq("whatsapp", state.phone);
  if (codes.length > 0) {
    await db.from("scan_events").delete().in("code", codes);
    await db.from("qr_codes").delete().in("code", codes);
  }
  for (const id of userIds) await db.auth.admin.deleteUser(id);
  await restoreBusinesses();
});

describe("mensajes de punta a punta (modo log)", () => {
  it("un registro nuevo en la placa encendida encola la bienvenida", async () => {
    const res = await fetch(`${APP_URL}/api/pro/capture/${setup.code}/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: APP_URL },
      body: JSON.stringify({ name: "Ana Prueba", whatsapp: state.phone, consent: true }),
    });
    const registered = (await res.json()) as { contactId: string };
    assert.equal(res.status, 200, JSON.stringify(registered));
    const { contactId } = registered;
    state.contactId = contactId;
    const { data, error } = await db.from("outbox_messages").select("id, kind, status").eq("contact_id", contactId);
    assert.equal(error, null, error?.message);
    assert.equal(data?.length, 1);
    assert.equal(data?.[0].kind, "welcome");
    assert.equal(data?.[0].status, "queued");
    state.outboxId = data?.[0].id as string;
  });

  it("el trabajo sin secreto responde 401 y con el secreto envía y suma el uso del mes", async () => {
    assert.equal((await runJob()).status, 401);
    assert.equal((await runJob("secreto-equivocado")).status, 401);
    const res = await runJob(CRON_SECRET);
    const jobBody = await res.text();
    assert.equal(res.status, 200, jobBody);
    const { data } = await db.from("outbox_messages").select("status").eq("id", state.outboxId as string).single();
    assert.equal(data?.status, "sent");
    const usage = await db.from("message_usage").select("sent").eq("business_id", setup.businessId as string).eq("month", currentMonthKey()).single();
    assert.equal(usage.data?.sent, 1);
  });

  it("llamar el trabajo otra vez no envía de nuevo", async () => {
    assert.equal((await runJob(CRON_SECRET)).status, 200);
    const usage = await db.from("message_usage").select("sent").eq("business_id", setup.businessId as string).eq("month", currentMonthKey()).single();
    assert.equal(usage.data?.sent, 1);
    const { data } = await db.from("outbox_messages").select("id").eq("contact_id", state.contactId as string).eq("status", "sent");
    assert.equal(data?.length, 1);
  });

  it("el webhook sin firma responde 401", async () => {
    const res = await fetch(`${APP_URL}/api/webhooks/whatsapp`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    assert.equal(res.status, 401);
    const wrong = await fetch(`${APP_URL}/api/webhooks/whatsapp`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Hub-Signature-256": `sha256=${"0".repeat(64)}` },
      body: "{}",
    });
    assert.equal(wrong.status, 401);
  });

  it("una baja firmada marca al contacto y detiene un mensaje encolado después", async () => {
    const messageId = randomId("wamid.IN");
    eventIds.push(messageId);
    const body = JSON.stringify({
      object: "whatsapp_business_account",
      entry: [{ changes: [{ field: "messages", value: { messages: [{ id: messageId, from: `52${state.phone}`, type: "text", text: { body: "BAJA" } }] } }] }],
    });
    const res = await fetch(`${APP_URL}/api/webhooks/whatsapp`, { method: "POST", headers: signed(body), body });
    const hookBody = await res.text();
    assert.equal(res.status, 200, hookBody);
    const contact = await db.from("contacts").select("opted_out_at").eq("id", state.contactId as string).single();
    assert.notEqual(contact.data?.opted_out_at, null);

    // Un mensaje encolado a mano para ese contacto ya no sale: el trabajo lo omite.
    const queued = await db
      .from("outbox_messages")
      .insert({
        business_id: setup.businessId,
        contact_id: state.contactId,
        kind: "welcome",
        template_name: "taplytap_bienvenida",
        dedupe_key: randomId("k"),
        status: "queued",
      })
      .select("id")
      .single();
    assert.equal(queued.error, null, queued.error?.message);
    assert.equal((await runJob(CRON_SECRET)).status, 200);
    const after = await db.from("outbox_messages").select("status").eq("id", queued.data?.id as string).single();
    assert.equal(after.data?.status, "skipped");
  });

  it("la verificación de Meta devuelve el reto con el token correcto", async () => {
    const ok = await fetch(`${APP_URL}/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=${VERIFY_TOKEN}&hub.challenge=123`);
    assert.equal(ok.status, 200);
    assert.equal(await ok.text(), "123");
    const bad = await fetch(`${APP_URL}/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=otro&hub.challenge=123`);
    assert.equal(bad.status, 403);
  });
});
