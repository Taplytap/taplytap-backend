import assert from "node:assert/strict";
import { after, afterEach, before, describe, it } from "node:test";
import { planAllows, type MessageKind } from "@/lib/pro/messaging";
import { getPlans } from "@/lib/pro/plans";
import { anonClient, createUser, quietPreexistingBusinesses, randomId, randomWhatsapp, serviceClient } from "./helpers";

const db = serviceClient();
const userIds: string[] = [];

// Fecha fija para que las pruebas sean deterministas (15 nov 2034, 12:00 en Ciudad de México).
const T0 = new Date("2034-11-15T18:00:00Z");
const NOV = "2034-11-01";
const at = (minutes: number): string => new Date(T0.getTime() + minutes * 60_000).toISOString();

// Pruebas globales: los negocios que ya existían (sembrado local) se silencian mientras corre este archivo.
let restoreBusinesses: () => Promise<void> = async () => {};
before(async () => {
  restoreBusinesses = await quietPreexistingBusinesses(db);
});
after(async () => {
  await restoreBusinesses();
});

// Borrar usuarios borra en cascada negocios, contactos, campañas, cola y uso.
afterEach(async () => {
  while (userIds.length > 0) {
    const id = userIds.pop();
    if (id) await db.auth.admin.deleteUser(id);
  }
});

type Row = {
  id: string;
  business_id: string;
  contact_id: string;
  status: string;
  skip_reason: string | null;
  attempts: number;
  scheduled_for: string;
  claimed_at: string | null;
  sent_at: string | null;
  last_error: string | null;
};

async function newBusiness(plan: string | null = "pro"): Promise<string> {
  const ownerId = await createUser(db);
  userIds.push(ownerId);
  const { data, error } = await db
    .from("businesses")
    .insert({ owner_user_id: ownerId, name: "Negocio de Prueba", plan })
    .select("id")
    .single();
  assert.equal(error, null, error?.message);
  return data?.id as string;
}

async function newContact(
  businessId: string,
  extra: Record<string, unknown> = {},
): Promise<{ id: string; whatsapp: string }> {
  const whatsapp = (extra.whatsapp as string | undefined) ?? randomWhatsapp();
  const { data, error } = await db
    .from("contacts")
    .insert({ business_id: businessId, name: "Ana Prueba", whatsapp, opt_in: true, ...extra })
    .select("id, whatsapp")
    .single();
  assert.equal(error, null, error?.message);
  return { id: data?.id as string, whatsapp: data?.whatsapp as string };
}

async function enqueue(
  businessId: string,
  contactId: string,
  opts: { campaignId?: string | null; key?: string; scheduledFor?: string; kind?: string; expiresAt?: string | null } = {},
): Promise<boolean> {
  const { data, error } = await db.rpc("pro_enqueue_message", {
    p_business_id: businessId,
    p_contact_id: contactId,
    p_kind: opts.kind ?? (opts.campaignId ? "campaign" : "welcome"),
    p_campaign_id: opts.campaignId ?? null,
    p_template_name: "bienvenida",
    p_template_params: ["Ana"],
    p_dedupe_key: opts.key ?? randomId("k"),
    p_scheduled_for: opts.scheduledFor ?? at(-5),
    p_expires_at: opts.expiresAt ?? null,
  });
  assert.equal(error, null, error?.message);
  return data as boolean;
}

async function queueMany(businessId: string, count: number): Promise<{ id: string; whatsapp: string }[]> {
  const contacts: { id: string; whatsapp: string }[] = [];
  for (let i = 0; i < count; i += 1) {
    const contact = await newContact(businessId);
    assert.equal(await enqueue(businessId, contact.id), true);
    contacts.push(contact);
  }
  return contacts;
}

async function claim(limit: number, dailyCap: number, now: string = at(0)): Promise<Row[]> {
  const { data, error } = await db.rpc("pro_claim_outbox", { p_limit: limit, p_daily_cap: dailyCap, p_now: now });
  assert.equal(error, null, error?.message);
  return (data ?? []) as Row[];
}

async function outboxFor(contactId: string): Promise<Row> {
  const { data, error } = await db.from("outbox_messages").select("*").eq("contact_id", contactId).single();
  assert.equal(error, null, error?.message);
  return data as Row;
}

async function setUsage(businessId: string, sent: number): Promise<void> {
  const { error } = await db.from("message_usage").upsert({ business_id: businessId, month: NOV, sent });
  assert.equal(error, null, error?.message);
}

async function usageOf(businessId: string): Promise<number | null> {
  const { data } = await db.from("message_usage").select("sent").eq("business_id", businessId).eq("month", NOV);
  return data && data.length > 0 ? (data[0].sent as number) : null;
}

async function insertSent(businessId: string, contactId: string, sentAt: string): Promise<void> {
  const { error } = await db.from("outbox_messages").insert({
    business_id: businessId,
    contact_id: contactId,
    kind: "welcome",
    template_name: "bienvenida",
    status: "sent",
    sent_at: sentAt,
    scheduled_for: sentAt,
    dedupe_key: randomId("k"),
  });
  assert.equal(error, null, error?.message);
}

describe("pro_enqueue_message", () => {
  it("encola con consentimiento y repetir la dedupe_key no duplica", async () => {
    const business = await newBusiness();
    const contact = await newContact(business);
    const key = randomId("k");
    assert.equal(await enqueue(business, contact.id, { key }), true);
    assert.equal(await enqueue(business, contact.id, { key }), false);
    const { data } = await db.from("outbox_messages").select("id, status").eq("contact_id", contact.id);
    assert.equal(data?.length, 1);
    assert.equal(data?.[0].status, "queued");
  });

  it("sin opt_in o con baja no encola", async () => {
    const business = await newBusiness();
    const noConsent = await newContact(business, { opt_in: false });
    const optedOut = await newContact(business, { opted_out_at: at(-60) });
    assert.equal(await enqueue(business, noConsent.id), false);
    assert.equal(await enqueue(business, optedOut.id), false);
    const { data } = await db.from("outbox_messages").select("id").eq("business_id", business);
    assert.equal(data?.length, 0);
  });

  it("contacto de otro negocio o campaña de otro negocio: no encola", async () => {
    const mine = await newBusiness();
    const other = await newBusiness();
    const strangerContact = await newContact(other);
    assert.equal(await enqueue(mine, strangerContact.id), false);

    const ownContact = await newContact(mine);
    const { data: campaign, error } = await db
      .from("campaigns")
      .insert({ business_id: other, segment: "todos", text: "Hola", status: "queued", scheduled_for: at(0) })
      .select("id")
      .single();
    assert.equal(error, null, error?.message);
    assert.equal(await enqueue(mine, ownContact.id, { campaignId: campaign?.id as string }), false);

    const { data: mineCampaign } = await db
      .from("campaigns")
      .insert({ business_id: mine, segment: "todos", text: "Hola", status: "queued", scheduled_for: at(0) })
      .select("id")
      .single();
    assert.equal(await enqueue(mine, ownContact.id, { campaignId: mineCampaign?.id as string }), true);
  });
});

describe("pro_claim_outbox", () => {
  it("tope diario: 5 destinatarios distintos con p_daily_cap = 3 salen 3", async () => {
    const business = await newBusiness("pro");
    await queueMany(business, 5);
    const first = await claim(10, 3);
    assert.equal(first.length, 3);
    assert.ok(first.every((row) => row.status === "sending" && row.attempts === 1 && row.claimed_at !== null));
    assert.equal((await claim(10, 3)).length, 0);
  });

  it("respeta p_limit y el orden scheduled_for, luego created_at", async () => {
    const business = await newBusiness("pro");
    const [a, b, c] = [await newContact(business), await newContact(business), await newContact(business)];
    await enqueue(business, a.id, { scheduledFor: at(-10) });
    await enqueue(business, b.id, { scheduledFor: at(-30) });
    await enqueue(business, c.id, { scheduledFor: at(-20) });
    const rows = await claim(2, 100);
    assert.deepEqual(
      rows.map((row) => row.contact_id),
      [b.id, c.id],
    );
  });

  it("no toma renglones programados para el futuro", async () => {
    const business = await newBusiness("pro");
    const contact = await newContact(business);
    await enqueue(business, contact.id, { scheduledFor: at(30) });
    assert.equal((await claim(10, 100)).length, 0);
    assert.equal((await outboxFor(contact.id)).status, "queued");
  });

  it("un destinatario que ya recibió en 24 h no gasta cupo nuevo; uno de hace más de 24 h tampoco cuenta", async () => {
    const business = await newBusiness("pro");
    const a = await newContact(business);
    const b = await newContact(business);
    const c = await newContact(business);
    const old = await newContact(business);
    await insertSent(business, a.id, at(-60));
    await insertSent(business, b.id, at(-120));
    await insertSent(business, old.id, at(-25 * 60));
    assert.equal(await enqueue(business, a.id, { key: randomId("k") }), true);
    assert.equal(await enqueue(business, c.id), true);
    const rows = await claim(10, 2);
    assert.deepEqual(
      rows.map((row) => row.contact_id),
      [a.id],
    );
    // Con cupo para uno más (a y b ya cuentan; old no), c sale.
    const more = await claim(10, 3);
    assert.deepEqual(
      more.map((row) => row.contact_id),
      [c.id],
    );
  });

  it("tope mensual por plan, contando lo que ya está en sending", async () => {
    const business = await newBusiness("basico");
    await setUsage(business, 99);
    const contacts = await queueMany(business, 3);
    const first = await claim(10, 100);
    assert.equal(first.length, 1);
    assert.equal((await claim(10, 100)).length, 0);
    const queued = await Promise.all(contacts.map((contact) => outboxFor(contact.id)));
    assert.equal(queued.filter((row) => row.status === "queued").length, 2);
    assert.equal(queued.filter((row) => row.status === "skipped").length, 0);
  });

  it("negocio con el tope mensual alcanzado: skipped / plan_cap", async () => {
    const business = await newBusiness("basico");
    await setUsage(business, 100);
    const [contact] = await queueMany(business, 1);
    assert.equal((await claim(10, 100)).length, 0);
    const row = await outboxFor(contact.id);
    assert.equal(row.status, "skipped");
    assert.equal(row.skip_reason, "plan_cap");
  });

  it("negocio sin plan: skipped / no_plan", async () => {
    const business = await newBusiness(null);
    const [contact] = await queueMany(business, 1);
    assert.equal((await claim(10, 100)).length, 0);
    const row = await outboxFor(contact.id);
    assert.equal(row.status, "skipped");
    assert.equal(row.skip_reason, "no_plan");
  });

  it("contacto que se dio de baja después de encolar: skipped / opted_out", async () => {
    const business = await newBusiness("pro");
    const [contact] = await queueMany(business, 1);
    await db.from("contacts").update({ opted_out_at: at(-1) }).eq("id", contact.id);
    assert.equal((await claim(10, 100)).length, 0);
    const row = await outboxFor(contact.id);
    assert.equal(row.status, "skipped");
    assert.equal(row.skip_reason, "opted_out");
  });

  it("renglón atorado en sending vuelve a la cola a los 10 minutos", async () => {
    const business = await newBusiness("pro");
    const [contact] = await queueMany(business, 1);
    assert.equal((await claim(10, 100, at(0))).length, 1);
    assert.equal((await claim(10, 100, at(9))).length, 0);
    assert.equal((await outboxFor(contact.id)).status, "sending");
    const again = await claim(10, 100, at(11));
    assert.equal(again.length, 1);
    assert.equal(again[0].contact_id, contact.id);
    assert.equal(again[0].attempts, 2);
  });

  it("p_daily_cap nulo es capacidad cero: no toma nada", async () => {
    const business = await newBusiness("pro");
    const [contact] = await queueMany(business, 1);
    const { data, error } = await db.rpc("pro_claim_outbox", { p_limit: 10, p_daily_cap: null, p_now: at(0) });
    assert.equal(error, null, error?.message);
    assert.equal((data ?? []).length, 0);
    assert.equal((await outboxFor(contact.id)).status, "queued");
  });

  it("el tope mensual del claim se evalúa en hora de Ciudad de México", async () => {
    const full = await newBusiness("basico");
    const room = await newBusiness("basico");
    await setUsage(full, 100);
    await setUsage(room, 99);
    const [fullContact] = await queueMany(full, 1);
    const [roomContact] = await queueMany(room, 1);
    // 1 dic 03:00 UTC sigue siendo 30 nov 21:00 en México: cuenta el uso de noviembre.
    const rows = await claim(10, 100, "2034-12-01T03:00:00Z");
    assert.deepEqual(
      rows.map((row) => row.contact_id),
      [roomContact.id],
    );
    const skipped = await outboxFor(fullContact.id);
    assert.equal(skipped.status, "skipped");
    assert.equal(skipped.skip_reason, "plan_cap");
  });

  it("pasada la medianoche de México ya cuenta diciembre, sin uso", async () => {
    const business = await newBusiness("basico");
    await setUsage(business, 100);
    const [contact] = await queueMany(business, 1);
    const rows = await claim(10, 100, "2034-12-01T07:00:00Z");
    assert.deepEqual(
      rows.map((row) => row.contact_id),
      [contact.id],
    );
  });

  it("dos claims en paralelo no entregan el mismo renglón ni pasan el tope diario", async () => {
    const business = await newBusiness("pro");
    await queueMany(business, 8);
    const [one, two] = await Promise.all([claim(10, 5), claim(10, 5)]);
    const ids = [...one, ...two].map((row) => row.id);
    assert.equal(new Set(ids).size, ids.length);
    assert.equal(ids.length, 5);
  });

  it("dos claims en paralelo no pasan el tope mensual de un negocio", async () => {
    const business = await newBusiness("basico");
    await setUsage(business, 97);
    await queueMany(business, 6);
    const [one, two] = await Promise.all([claim(10, 100), claim(10, 100)]);
    const ids = [...one, ...two].map((row) => row.id);
    assert.equal(new Set(ids).size, ids.length);
    assert.equal(ids.length, 3);
  });
});

describe("pro_mark_sent", () => {
  it("pasa a sent y suma el uso una sola vez aunque se llame dos veces", async () => {
    const business = await newBusiness("pro");
    const [contact] = await queueMany(business, 1);
    const [row] = await claim(10, 100);
    const args = { p_id: row.id, p_provider_message_id: "wamid.PRUEBA", p_now: at(1) };
    assert.equal((await db.rpc("pro_mark_sent", args)).data, true);
    assert.equal((await db.rpc("pro_mark_sent", args)).data, false);
    const sent = await outboxFor(contact.id);
    assert.equal(sent.status, "sent");
    assert.equal(new Date(sent.sent_at as string).toISOString(), at(1));
    assert.equal(await usageOf(business), 1);
  });

  it("solo marca desde sending", async () => {
    const business = await newBusiness("pro");
    const [contact] = await queueMany(business, 1);
    const queued = await outboxFor(contact.id);
    const { data } = await db.rpc("pro_mark_sent", { p_id: queued.id, p_provider_message_id: "x", p_now: at(1) });
    assert.equal(data, false);
    assert.equal(await usageOf(business), null);
  });

  it("un renglón reencolado por atasco (con claimed_at) acepta el envío tardío una sola vez", async () => {
    const business = await newBusiness("pro");
    const [contact] = await queueMany(business, 1);
    const [row] = await claim(10, 100, at(0));
    // Sin cupo diario el renglón atorado vuelve a la cola pero no se reclama de nuevo.
    assert.equal((await claim(10, 0, at(11))).length, 0);
    const requeued = await outboxFor(contact.id);
    assert.equal(requeued.status, "queued");
    assert.notEqual(requeued.claimed_at, null);

    const late = { p_id: row.id, p_provider_message_id: "wamid.TARDE", p_now: at(12) };
    assert.equal((await db.rpc("pro_mark_sent", late)).data, true);
    assert.equal((await db.rpc("pro_mark_sent", late)).data, false);
    assert.equal((await outboxFor(contact.id)).status, "sent");
    assert.equal(await usageOf(business), 1);
    assert.equal((await claim(10, 100, at(13))).length, 0);
  });

  it("si el atascado ya se reclamó, el envío tardío del primero cuenta y el segundo no suma", async () => {
    const business = await newBusiness("pro");
    const [contact] = await queueMany(business, 1);
    const [first] = await claim(10, 100, at(0));
    const [second] = await claim(10, 100, at(11));
    assert.equal(second.id, first.id);
    const args = { p_id: first.id, p_provider_message_id: "wamid.X", p_now: at(12) };
    assert.equal((await db.rpc("pro_mark_sent", args)).data, true);
    assert.equal((await db.rpc("pro_mark_sent", args)).data, false);
    assert.equal((await outboxFor(contact.id)).status, "sent");
    assert.equal(await usageOf(business), 1);
  });

  it("un renglón en queued que nunca se reclamó no se marca como enviado", async () => {
    const business = await newBusiness("pro");
    const [contact] = await queueMany(business, 1);
    const queued = await outboxFor(contact.id);
    assert.equal(queued.claimed_at, null);
    const { data } = await db.rpc("pro_mark_sent", { p_id: queued.id, p_provider_message_id: "x", p_now: at(1) });
    assert.equal(data, false);
    assert.equal((await outboxFor(contact.id)).status, "queued");
    assert.equal(await usageOf(business), null);
  });

  it("el mes se cuenta en hora de Ciudad de México", async () => {
    const business = await newBusiness("pro");
    await queueMany(business, 1);
    const [row] = await claim(10, 100);
    // 1 dic 03:00 UTC sigue siendo 30 nov en México.
    const { data } = await db.rpc("pro_mark_sent", {
      p_id: row.id,
      p_provider_message_id: "x",
      p_now: "2034-12-01T03:00:00Z",
    });
    assert.equal(data, true);
    assert.equal(await usageOf(business), 1);
  });
});

describe("pro_mark_failed", () => {
  it("reintenta dos veces y a la tercera falla, sin tocar el uso", async () => {
    const business = await newBusiness("pro");
    const [contact] = await queueMany(business, 1);
    const longError = "e".repeat(500);

    let [row] = await claim(10, 100, at(0));
    let res = await db.rpc("pro_mark_failed", { p_id: row.id, p_error: longError, p_retry: true, p_now: at(0) });
    assert.equal(res.data, "queued");
    let current = await outboxFor(contact.id);
    assert.equal(new Date(current.scheduled_for).toISOString(), at(15));
    assert.equal(current.last_error?.length, 300);
    assert.equal((await claim(10, 100, at(14))).length, 0);

    [row] = await claim(10, 100, at(15));
    assert.equal(row.attempts, 2);
    res = await db.rpc("pro_mark_failed", { p_id: row.id, p_error: "otra vez", p_retry: true, p_now: at(15) });
    assert.equal(res.data, "queued");

    [row] = await claim(10, 100, at(30));
    assert.equal(row.attempts, 3);
    res = await db.rpc("pro_mark_failed", { p_id: row.id, p_error: "ya no", p_retry: true, p_now: at(30) });
    assert.equal(res.data, "failed");
    current = await outboxFor(contact.id);
    assert.equal(current.status, "failed");
    assert.equal(current.last_error, "ya no");
    assert.equal(await usageOf(business), null);
  });

  it("sin reintento falla de inmediato; fuera de sending devuelve nulo", async () => {
    const business = await newBusiness("pro");
    const [contact] = await queueMany(business, 1);
    const queued = await outboxFor(contact.id);
    const idle = await db.rpc("pro_mark_failed", { p_id: queued.id, p_error: "x", p_retry: true, p_now: at(0) });
    assert.equal(idle.data, null);
    const [row] = await claim(10, 100);
    const res = await db.rpc("pro_mark_failed", { p_id: row.id, p_error: "x", p_retry: false, p_now: at(0) });
    assert.equal(res.data, "failed");
  });
});

describe("pro_opt_out", () => {
  it("marca el contacto, detiene lo encolado y no cuenta dos veces", async () => {
    const business = await newBusiness("pro");
    const other = await newBusiness("pro");
    const contact = await newContact(business);
    const sameNumberElsewhere = await newContact(other, { whatsapp: contact.whatsapp });
    assert.equal(await enqueue(business, contact.id), true);
    assert.equal(await enqueue(other, sameNumberElsewhere.id), true);

    const first = await db.rpc("pro_opt_out", { p_business_id: business, p_whatsapp: contact.whatsapp, p_now: at(0) });
    assert.equal(first.data, 1);
    const second = await db.rpc("pro_opt_out", { p_business_id: business, p_whatsapp: contact.whatsapp, p_now: at(1) });
    assert.equal(second.data, 0);

    const stopped = await outboxFor(contact.id);
    assert.equal(stopped.status, "skipped");
    assert.equal(stopped.skip_reason, "opted_out");
    assert.equal((await outboxFor(sameNumberElsewhere.id)).status, "queued");
    assert.equal(await enqueue(business, contact.id), false);
    assert.equal((await claim(10, 100)).filter((row) => row.contact_id === contact.id).length, 0);
  });

  it("número desconocido: 0", async () => {
    const business = await newBusiness("pro");
    const res = await db.rpc("pro_opt_out", { p_business_id: business, p_whatsapp: "0000000000", p_now: at(0) });
    assert.equal(res.data, 0);
  });
});

describe("pro_plan_cap", () => {
  it("coincide con monthlySendCap de lib/pro/plans.ts", async () => {
    for (const plan of getPlans()) {
      const { data, error } = await db.rpc("pro_plan_cap", { p_plan: plan.id });
      assert.equal(error, null, error?.message);
      assert.equal(data, plan.monthlySendCap, plan.id);
    }
    assert.equal((await db.rpc("pro_plan_cap", { p_plan: null })).data, 0);
    assert.equal((await db.rpc("pro_plan_cap", { p_plan: "otro" })).data, 0);
  });
});

describe("pro_begin_send", () => {
  const begin = (id: string) => db.rpc("pro_begin_send", { p_id: id, p_now: at(1) });

  it("con el consentimiento, el plan y el ajuste vigentes devuelve el WhatsApp", async () => {
    const business = await newBusiness("pro");
    await db.from("message_settings").insert({ business_id: business, welcome_on: true });
    const [contact] = await queueMany(business, 1);
    const [row] = await claim(10, 100);
    const { data, error } = await begin(row.id);
    assert.equal(error, null, error?.message);
    assert.deepEqual(data, [{ whatsapp: contact.whatsapp }]);
    assert.equal((await outboxFor(contact.id)).status, "sending");
  });

  it("si el contacto se da de baja después del claim: skipped / opted_out y no devuelve nada", async () => {
    const business = await newBusiness("pro");
    const [contact] = await queueMany(business, 1);
    const [row] = await claim(10, 100);
    await db.from("contacts").update({ opted_out_at: at(0) }).eq("id", contact.id);
    const { data, error } = await begin(row.id);
    assert.equal(error, null, error?.message);
    assert.deepEqual(data, []);
    const after = await outboxFor(contact.id);
    assert.equal(after.status, "skipped");
    assert.equal(after.skip_reason, "opted_out");
  });

  it("si el contacto retira el opt_in después del claim: skipped / opted_out", async () => {
    const business = await newBusiness("pro");
    const [contact] = await queueMany(business, 1);
    const [row] = await claim(10, 100);
    await db.from("contacts").update({ opt_in: false }).eq("id", contact.id);
    assert.deepEqual((await begin(row.id)).data, []);
    assert.equal((await outboxFor(contact.id)).skip_reason, "opted_out");
  });

  it("si el negocio pierde el plan después del claim: skipped / no_plan", async () => {
    const business = await newBusiness("pro");
    const [contact] = await queueMany(business, 1);
    const [row] = await claim(10, 100);
    await db.from("businesses").update({ plan: null }).eq("id", business);
    assert.deepEqual((await begin(row.id)).data, []);
    const after = await outboxFor(contact.id);
    assert.equal(after.status, "skipped");
    assert.equal(after.skip_reason, "no_plan");
  });

  it("fuera de sending no devuelve nada ni cambia el renglón", async () => {
    const business = await newBusiness("pro");
    const [contact] = await queueMany(business, 1);
    const queued = await outboxFor(contact.id);
    await db.from("contacts").update({ opted_out_at: at(0) }).eq("id", contact.id);
    assert.deepEqual((await begin(queued.id)).data, []);
    const same = await outboxFor(contact.id);
    assert.equal(same.status, "queued");
    assert.equal(same.skip_reason, null);
  });
});

describe("pro_begin_send: lo que el dueño apaga o el plan ya no permite", () => {
  const begin = (id: string) => db.rpc("pro_begin_send", { p_id: id, p_now: at(1) });
  const ON = { welcome_on: true, birthday_on: true, inactive_on: true };

  async function queueKind(
    businessId: string,
    kind: MessageKind,
    campaignId: string | null = null,
  ): Promise<{ contact: { id: string; whatsapp: string }; row: Row }> {
    const contact = await newContact(businessId);
    const { data, error } = await db.rpc("pro_enqueue_message", {
      p_business_id: businessId,
      p_contact_id: contact.id,
      p_kind: kind,
      p_campaign_id: campaignId,
      p_template_name: "plantilla",
      p_template_params: ["Ana"],
      p_dedupe_key: randomId("k"),
      p_scheduled_for: at(-5),
    });
    assert.equal(error, null, error?.message);
    assert.equal(data, true);
    const [row] = await claim(10, 100);
    assert.equal(row.contact_id, contact.id);
    return { contact, row };
  }

  async function newCampaignRow(businessId: string, status: string): Promise<string> {
    const { data, error } = await db
      .from("campaigns")
      .insert({ business_id: businessId, segment: "todos", text: "Hola", status, scheduled_for: at(-10) })
      .select("id")
      .single();
    assert.equal(error, null, error?.message);
    return data?.id as string;
  }

  it("con el ajuste del tipo encendido se envía; apagado o sin renglón de ajustes: skipped / disabled", async () => {
    for (const kind of ["welcome", "birthday", "inactive"] as const) {
      const on = await newBusiness("pro");
      await db.from("message_settings").insert({ business_id: on, ...ON });
      const sent = await queueKind(on, kind);
      assert.deepEqual((await begin(sent.row.id)).data, [{ whatsapp: sent.contact.whatsapp }], `${kind} encendido`);

      for (const settings of [{ ...ON, [`${kind}_on`]: false }, null]) {
        const business = await newBusiness("pro");
        if (settings) await db.from("message_settings").insert({ business_id: business, ...settings });
        const { contact, row } = await queueKind(business, kind);
        assert.deepEqual((await begin(row.id)).data, [], `${kind} ${settings ? "apagado" : "sin ajustes"}`);
        const after = await outboxFor(contact.id);
        assert.equal(after.status, "skipped");
        assert.equal(after.skip_reason, "disabled");
      }
    }
  });

  it("un ajuste apagado de otro tipo no detiene este tipo", async () => {
    const business = await newBusiness("pro");
    await db.from("message_settings").insert({ business_id: business, welcome_on: false, birthday_on: true, inactive_on: false });
    const { contact, row } = await queueKind(business, "birthday");
    assert.deepEqual((await begin(row.id)).data, [{ whatsapp: contact.whatsapp }]);
  });

  it("si el plan actual ya no permite el tipo (pro a básico): skipped / disabled; cumpleaños sigue permitido", async () => {
    const business = await newBusiness("pro");
    await db.from("message_settings").insert({ business_id: business, ...ON });
    const welcome = await queueKind(business, "welcome");
    await db.from("businesses").update({ plan: "basico" }).eq("id", business);
    assert.deepEqual((await begin(welcome.row.id)).data, []);
    const after = await outboxFor(welcome.contact.id);
    assert.equal(after.status, "skipped");
    assert.equal(after.skip_reason, "disabled");

    const birthday = await queueKind(business, "birthday");
    assert.deepEqual((await begin(birthday.row.id)).data, [{ whatsapp: birthday.contact.whatsapp }]);
  });

  it("una campaña cancelada después del claim: skipped / disabled; programada o en cola se envía", async () => {
    const business = await newBusiness("pro");
    const cancelled = await newCampaignRow(business, "cancelled");
    const live = await newCampaignRow(business, "queued");

    const stopped = await queueKind(business, "campaign", cancelled);
    assert.deepEqual((await begin(stopped.row.id)).data, []);
    const after = await outboxFor(stopped.contact.id);
    assert.equal(after.status, "skipped");
    assert.equal(after.skip_reason, "disabled");

    const ok = await queueKind(business, "campaign", live);
    assert.deepEqual((await begin(ok.row.id)).data, [{ whatsapp: ok.contact.whatsapp }]);
  });

  it("opted_out y no_plan conservan la prioridad sobre disabled", async () => {
    const business = await newBusiness("pro"); // sin renglón de ajustes: también sería disabled
    const optedOut = await queueKind(business, "welcome");
    await db.from("contacts").update({ opted_out_at: at(0) }).eq("id", optedOut.contact.id);
    await begin(optedOut.row.id);
    assert.equal((await outboxFor(optedOut.contact.id)).skip_reason, "opted_out");

    const noPlan = await queueKind(business, "welcome");
    await db.from("businesses").update({ plan: null }).eq("id", business);
    await begin(noPlan.row.id);
    assert.equal((await outboxFor(noPlan.contact.id)).skip_reason, "no_plan");
  });
});

describe("pro_plan_allows", () => {
  it("coincide con planAllows de TypeScript para cada plan y tipo, incluido sin plan", async () => {
    const kinds: MessageKind[] = ["welcome", "birthday", "inactive", "campaign"];
    for (const plan of [null, "basico", "intermedio", "pro"] as const) {
      for (const kind of kinds) {
        const { data, error } = await db.rpc("pro_plan_allows", { p_plan: plan, p_kind: kind });
        assert.equal(error, null, error?.message);
        assert.equal(data, planAllows(plan, kind), `${plan} / ${kind}`);
      }
    }
  });

  it("un plan o un tipo desconocidos no permiten nada", async () => {
    assert.equal((await db.rpc("pro_plan_allows", { p_plan: "otro", p_kind: "welcome" })).data, false);
    assert.equal((await db.rpc("pro_plan_allows", { p_plan: "pro", p_kind: "otro" })).data, false);
    assert.equal((await db.rpc("pro_plan_allows", { p_plan: "pro", p_kind: null })).data, false);
  });
});

describe("pro_release_claim", () => {
  it("devuelve un renglón en sending a la cola con un intento menos y sin claimed_at", async () => {
    const business = await newBusiness("pro");
    const [contact] = await queueMany(business, 1);
    const before = await outboxFor(contact.id);
    const [row] = await claim(10, 100);
    assert.equal(row.attempts, 1);
    const { data, error } = await db.rpc("pro_release_claim", { p_id: row.id });
    assert.equal(error, null, error?.message);
    assert.equal(data, true);
    const after = await outboxFor(contact.id);
    assert.equal(after.status, "queued");
    assert.equal(after.attempts, 0);
    assert.equal(after.claimed_at, null);
    assert.equal(new Date(after.scheduled_for).toISOString(), new Date(before.scheduled_for).toISOString());
    assert.equal((await claim(10, 100)).length, 1);
  });

  it("fuera de sending devuelve false y no cambia nada", async () => {
    const business = await newBusiness("pro");
    const [contact] = await queueMany(business, 1);
    const queued = await outboxFor(contact.id);
    assert.equal((await db.rpc("pro_release_claim", { p_id: queued.id })).data, false);
    const [row] = await claim(10, 100);
    await db.rpc("pro_mark_sent", { p_id: row.id, p_provider_message_id: "x", p_now: at(1) });
    assert.equal((await db.rpc("pro_release_claim", { p_id: row.id })).data, false);
    const sent = await outboxFor(contact.id);
    assert.equal(sent.status, "sent");
    assert.equal(sent.attempts, 1);
  });
});

describe("permisos", () => {
  it("anon no lee ni escribe las tablas nuevas aunque existan filas", async () => {
    const business = await newBusiness("pro");
    await queueMany(business, 1);
    await setUsage(business, 5);
    await db.from("message_settings").insert({ business_id: business });
    await db
      .from("campaigns")
      .insert({ business_id: business, segment: "todos", text: "Hola", status: "queued", scheduled_for: at(0) });

    const anon = anonClient();
    for (const table of ["message_settings", "campaigns", "outbox_messages", "message_usage"]) {
      const res = await anon.from(table).select("*");
      assert.ok(res.error !== null || (res.data ?? []).length === 0, `anon leyó ${table}`);
    }
    const insert = await anon.from("message_usage").insert({ business_id: business, month: "2026-10-01", sent: 1 });
    assert.notEqual(insert.error, null);
  });

  it("anon no puede ejecutar ninguna función", async () => {
    const anon = anonClient();
    const zero = "00000000-0000-0000-0000-000000000000";
    const calls: [string, Record<string, unknown>][] = [
      ["pro_plan_cap", { p_plan: "pro" }],
      [
        "pro_enqueue_message",
        {
          p_business_id: zero,
          p_contact_id: zero,
          p_kind: "welcome",
          p_campaign_id: null,
          p_template_name: "x",
          p_template_params: [],
          p_dedupe_key: randomId("k"),
          p_scheduled_for: at(0),
        },
      ],
      ["pro_claim_outbox", { p_limit: 1, p_daily_cap: 1, p_now: at(0) }],
      ["pro_mark_sent", { p_id: zero, p_provider_message_id: "x", p_now: at(0) }],
      ["pro_mark_failed", { p_id: zero, p_error: "x", p_retry: false, p_now: at(0) }],
      ["pro_opt_out", { p_business_id: zero, p_whatsapp: "0000000000", p_now: at(0) }],
      ["pro_begin_send", { p_id: zero, p_now: at(0) }],
      ["pro_release_claim", { p_id: zero }],
      ["pro_skip_claimed", { p_id: zero, p_reason: "x" }],
    ];
    for (const [fn, args] of calls) {
      const { error } = await anon.rpc(fn, args);
      assert.notEqual(error, null, `anon ejecutó ${fn}`);
    }
  });

  it("un usuario con sesión (authenticated) no lee la cola ni el uso y no ejecuta las funciones", async () => {
    const business = await newBusiness("pro");
    await queueMany(business, 1);
    await setUsage(business, 5);

    const email = `${randomId("t")}@example.test`;
    const password = randomId("pw");
    const created = await db.auth.admin.createUser({ email, password, email_confirm: true });
    assert.equal(created.error, null, created.error?.message);
    userIds.push(created.data.user?.id as string);
    const client = anonClient();
    const signedIn = await client.auth.signInWithPassword({ email, password });
    assert.equal(signedIn.error, null, signedIn.error?.message);
    assert.ok(signedIn.data.session);

    for (const table of ["outbox_messages", "message_usage"]) {
      const res = await client.from(table).select("*");
      assert.ok(res.error !== null || (res.data ?? []).length === 0, `authenticated leyó ${table}`);
    }
    const zero = "00000000-0000-0000-0000-000000000000";
    const claimRes = await client.rpc("pro_claim_outbox", { p_limit: 10, p_daily_cap: 100, p_now: at(0) });
    assert.notEqual(claimRes.error, null, "authenticated ejecutó pro_claim_outbox");
    const beginRes = await client.rpc("pro_begin_send", { p_id: zero, p_now: at(0) });
    assert.notEqual(beginRes.error, null, "authenticated ejecutó pro_begin_send");
  });
});

describe("expiración y prioridad (R13)", () => {
  it("un renglón vencido se omite como expired y nunca se toma; uno vigente sí", async () => {
    const business = await newBusiness("pro");
    const old = await newContact(business);
    const fresh = await newContact(business);
    await enqueue(business, old.id, { kind: "birthday", expiresAt: at(-1) });
    await enqueue(business, fresh.id, { kind: "birthday", expiresAt: at(60) });
    const rows = await claim(10, 100);
    assert.deepEqual(rows.map((row) => row.contact_id), [fresh.id]);
    const expired = await outboxFor(old.id);
    assert.equal(expired.status, "skipped");
    assert.equal((expired as Row & { skip_reason: string }).skip_reason, "expired");
  });

  it("pro_begin_send también rechaza un renglón ya vencido", async () => {
    const business = await newBusiness("pro");
    await db.from("message_settings").insert({ business_id: business, welcome_on: true });
    const contact = await newContact(business);
    await enqueue(business, contact.id, { expiresAt: at(30) });
    const [row] = await claim(10, 100, at(0));
    const { data, error } = await db.rpc("pro_begin_send", { p_id: row.id, p_now: at(31) });
    assert.equal(error, null, error?.message);
    assert.deepEqual(data, []);
    const after = await outboxFor(contact.id);
    assert.equal(after.status, "skipped");
    assert.equal(after.skip_reason, "expired");
  });

  it("una bienvenida encolada después de una campaña grande sale antes que los renglones de la campaña", async () => {
    const business = await newBusiness("pro");
    const { data: campaign } = await db
      .from("campaigns")
      .insert({ business_id: business, segment: "todos", text: "Promo", status: "queued", scheduled_for: at(-60) })
      .select("id")
      .single();
    const campaignContacts = [await newContact(business), await newContact(business), await newContact(business)];
    for (const contact of campaignContacts) {
      await enqueue(business, contact.id, { campaignId: campaign?.id as string, scheduledFor: at(-30) });
    }
    const welcome = await newContact(business);
    await enqueue(business, welcome.id, { kind: "welcome", scheduledFor: at(-1) });
    const rows = await claim(2, 100);
    assert.equal(rows[0].contact_id, welcome.id);
    assert.equal(rows.length, 2);
  });

  it("orden por tipo: bienvenida, cumpleaños, inactivo, campaña", async () => {
    const business = await newBusiness("pro");
    const kinds = ["campaign", "inactive", "birthday", "welcome"] as const;
    const byKind = new Map<string, string>();
    for (const kind of kinds) {
      const contact = await newContact(business);
      byKind.set(contact.id, kind);
      let campaignId: string | null = null;
      if (kind === "campaign") {
        const { data } = await db
          .from("campaigns")
          .insert({ business_id: business, segment: "todos", text: "Promo", status: "queued", scheduled_for: at(-60) })
          .select("id")
          .single();
        campaignId = data?.id as string;
      }
      await enqueue(business, contact.id, { kind, campaignId, scheduledFor: at(-10) });
    }
    const rows = await claim(10, 100);
    assert.deepEqual(rows.map((row) => byKind.get(row.contact_id)), ["welcome", "birthday", "inactive", "campaign"]);
  });

  it("atorado en sending: con menos de 3 intentos vuelve a la cola; con 3 pasa a failed / stale", async () => {
    const business = await newBusiness("pro");
    const [contact] = await queueMany(business, 1);
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      const rows = await claim(10, 100, at(attempt * 20));
      assert.equal(rows.length, 1, `intento ${attempt}`);
      assert.equal(rows[0].attempts, attempt);
    }
    assert.equal((await claim(10, 100, at(100))).length, 0);
    const final = await outboxFor(contact.id);
    assert.equal(final.status, "failed");
    assert.equal(final.last_error, "stale");
  });

  it("pro_skip_claimed solo actúa desde sending", async () => {
    const business = await newBusiness("pro");
    const [contact] = await queueMany(business, 1);
    const row0 = await outboxFor(contact.id);
    assert.equal((await db.rpc("pro_skip_claimed", { p_id: row0.id, p_reason: "opted_out" })).data, false);
    const [row] = await claim(10, 100);
    assert.equal((await db.rpc("pro_skip_claimed", { p_id: row.id, p_reason: "opted_out" })).data, true);
    const after = await outboxFor(contact.id);
    assert.equal(after.status, "skipped");
    assert.equal(after.skip_reason, "opted_out");
  });
});
