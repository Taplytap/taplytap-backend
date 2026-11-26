import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  cancelCampaign,
  createCampaign as createCampaignWithMode,
  getMessagingOverview,
  updateSettings,
} from "@/lib/pro/messages-owner";
import type { Database } from "@/lib/types";
import { createUser, randomWhatsapp, serviceClient } from "./helpers";

const db = serviceClient();

// Las pruebas ejercitan el camino con los mensajes encendidos (modo log), salvo la que prueba el apagado.
const createCampaign = (
  client: SupabaseClient<Database>,
  userId: string,
  input: Parameters<typeof createCampaignWithMode>[2],
  now: Date,
) => createCampaignWithMode(client, userId, input, now, "log");
const typed = db as unknown as SupabaseClient<Database>;
const userIds: string[] = [];

// Fechas lejanas (2033) para que ningún encolador de otro archivo de pruebas tome estas campañas.
// 15 mar 2033, 12:00 en Ciudad de México.
const NOW = new Date("2033-03-15T18:00:00Z");
const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const daysAgo = (n: number) => new Date(NOW.getTime() - n * DAY).toISOString();

after(async () => {
  for (const id of userIds) await db.auth.admin.deleteUser(id);
});

type Owner = { userId: string; businessId: string };

async function newOwner(plan: string | null, name = "Cafe Sol"): Promise<Owner> {
  const userId = await createUser(db);
  userIds.push(userId);
  const { data, error } = await db.from("businesses").insert({ owner_user_id: userId, name, plan }).select("id").single();
  if (error || !data) throw new Error(`newOwner falló: ${error?.message}`);
  return { userId, businessId: data.id as string };
}

async function addContact(businessId: string, over: Record<string, unknown> = {}): Promise<string> {
  const { data, error } = await db
    .from("contacts")
    .insert({ business_id: businessId, name: "Ana Pérez", whatsapp: randomWhatsapp(), opt_in: true, last_visit_at: daysAgo(1), ...over })
    .select("id")
    .single();
  if (error || !data) throw new Error(`addContact falló: ${error?.message}`);
  return data.id as string;
}

async function withContacts(plan: string | null): Promise<Owner> {
  const owner = await newOwner(plan);
  await addContact(owner.businessId);
  await addContact(owner.businessId, { visit_count: 3 });
  return owner;
}

async function campaignStatus(id: string): Promise<string | null> {
  const { data } = await db.from("campaigns").select("status").eq("id", id).maybeSingle();
  return (data?.status as string | undefined) ?? null;
}

const sendNow = (text = "Hoy 2x1 en cafés.") => ({ segment: "todos", text, scheduledFor: null });

describe("aislamiento entre dueños", () => {
  it("el dueño B no lee, cambia, crea ni cancela nada de A", async () => {
    const a = await withContacts("pro");
    const b = await withContacts("pro");
    await db.from("message_settings").insert({ business_id: a.businessId, birthday_on: true });

    const created = await createCampaign(typed, a.userId, sendNow("Promo de A."), NOW);
    assert.ok(created.ok);
    const aCampaign = created.campaign.id;

    const overviewB = await getMessagingOverview(typed, b.userId, NOW);
    assert.ok(overviewB);
    assert.equal(overviewB.business.id, b.businessId);
    assert.equal(overviewB.campaigns.length, 0);
    assert.equal(overviewB.settings.birthdayOn, false);
    assert.equal(overviewB.campaignsThisMonth.used, 0);

    const changed = await updateSettings(typed, b.userId, { birthdayOn: false, welcomeOn: true });
    assert.ok(changed.ok);
    const { data: aSettings } = await db.from("message_settings").select("*").eq("business_id", a.businessId).single();
    assert.equal(aSettings?.birthday_on, true);
    assert.equal(aSettings?.welcome_on, false);

    const byB = await createCampaign(typed, b.userId, sendNow("Promo de B."), NOW);
    assert.ok(byB.ok);
    const { data: bRow } = await db.from("campaigns").select("business_id").eq("id", byB.campaign.id).single();
    assert.equal(bRow?.business_id, b.businessId);

    const cancelled = await cancelCampaign(typed, b.userId, aCampaign);
    assert.deepEqual(cancelled, { ok: false, reason: "not_found" });
    assert.equal(await campaignStatus(aCampaign), "scheduled");

    const overviewA = await getMessagingOverview(typed, a.userId, NOW);
    assert.deepEqual(overviewA?.campaigns.map((c) => c.id), [aCampaign]);
  });

  it("sin negocio: sin resumen y sin cambios", async () => {
    const userId = await createUser(db);
    userIds.push(userId);
    assert.equal(await getMessagingOverview(typed, userId, NOW), null);
    assert.deepEqual(await updateSettings(typed, userId, { birthdayOn: true }), { ok: false, reason: "not_found" });
    const created = await createCampaign(typed, userId, sendNow(), NOW);
    assert.deepEqual(created, { ok: false, reason: "not_found" });
  });
});

describe("cupo de campañas por plan", () => {
  it("intermedio: 1 al mes", async () => {
    const o = await withContacts("intermedio");
    assert.ok((await createCampaign(typed, o.userId, sendNow(), NOW)).ok);
    const second = await createCampaign(typed, o.userId, sendNow("Otra promo."), NOW);
    assert.deepEqual(second, { ok: false, reason: "invalid", error: "Ya usaste tus campañas de este mes." });
    const overview = await getMessagingOverview(typed, o.userId, NOW);
    assert.deepEqual(overview?.campaignsThisMonth, { used: 1, allowed: 1 });
  });

  it("pro: 4 al mes", async () => {
    const o = await withContacts("pro");
    for (let i = 0; i < 4; i += 1) {
      assert.ok((await createCampaign(typed, o.userId, sendNow(`Promo ${i}.`), NOW)).ok, `campaña ${i}`);
    }
    const fifth = await createCampaign(typed, o.userId, sendNow("Una más."), NOW);
    assert.equal(fifth.ok, false);
    assert.equal(!fifth.ok && fifth.reason === "invalid" ? fifth.error : "", "Ya usaste tus campañas de este mes.");
  });

  it("básico y sin plan: ninguna", async () => {
    for (const plan of ["basico", null]) {
      const o = await withContacts(plan);
      const result = await createCampaign(typed, o.userId, sendNow(), NOW);
      assert.deepEqual(result, { ok: false, reason: "invalid", error: "Las campañas están disponibles desde el plan Intermedio." });
    }
  });

  it("las canceladas no cuentan, y el mes siguiente vuelve a haber cupo", async () => {
    const o = await withContacts("intermedio");
    const first = await createCampaign(typed, o.userId, sendNow(), NOW);
    assert.ok(first.ok);
    assert.deepEqual(await cancelCampaign(typed, o.userId, first.campaign.id), { ok: true });
    assert.equal(await campaignStatus(first.campaign.id), "cancelled");
    assert.ok((await createCampaign(typed, o.userId, sendNow("De nuevo."), NOW)).ok);
    const nextMonth = new Date("2033-04-01T06:30:00Z"); // 1 abr 00:30 en Ciudad de México
    assert.ok((await createCampaign(typed, o.userId, sendNow("Abril."), nextMonth)).ok);
  });

  it("dos envíos al mismo tiempo nunca pasan el cupo", async () => {
    const o = await withContacts("intermedio");
    const results = await Promise.all([
      createCampaign(typed, o.userId, sendNow("Uno."), NOW),
      createCampaign(typed, o.userId, sendNow("Dos."), NOW),
    ]);
    const { count } = await db.from("campaigns").select("id", { count: "exact", head: true }).eq("business_id", o.businessId);
    assert.ok((count ?? 0) <= 1);
    assert.equal(results.filter((r) => r.ok).length, count);
  });
});

describe("programar", () => {
  it("solo en pro", async () => {
    const o = await withContacts("intermedio");
    const result = await createCampaign(typed, o.userId, { ...sendNow(), scheduledFor: new Date(NOW.getTime() + DAY) }, NOW);
    assert.deepEqual(result, { ok: false, reason: "invalid", error: "Programar campañas está disponible en el plan Pro." });
  });

  it("entre 10 minutos y 60 días", async () => {
    const o = await withContacts("pro");
    const window = "Elige una fecha dentro de los próximos 60 días.";
    for (const offset of [5 * MIN, -DAY, 61 * DAY]) {
      const result = await createCampaign(typed, o.userId, { ...sendNow(), scheduledFor: new Date(NOW.getTime() + offset) }, NOW);
      assert.deepEqual(result, { ok: false, reason: "invalid", error: window }, `offset ${offset}`);
    }
    const when = new Date(NOW.getTime() + 2 * DAY);
    const ok = await createCampaign(typed, o.userId, { ...sendNow(), scheduledFor: when }, NOW);
    assert.ok(ok.ok);
    assert.equal(ok.campaign.status, "scheduled");
    assert.equal(new Date(ok.campaign.scheduledFor).getTime(), when.getTime());
    assert.ok((await createCampaign(typed, o.userId, { ...sendNow(), scheduledFor: new Date(NOW.getTime() + 10 * MIN) }, NOW)).ok);
  });

  it("enviar ahora queda programada para este instante", async () => {
    const o = await withContacts("pro");
    const result = await createCampaign(typed, o.userId, sendNow(), NOW);
    assert.ok(result.ok);
    assert.equal(new Date(result.campaign.scheduledFor).getTime(), NOW.getTime());
    assert.equal(result.campaign.status, "scheduled");
  });
});

describe("texto, segmento y destinatarios", () => {
  it("valida el texto y el segmento", async () => {
    const o = await withContacts("pro");
    assert.deepEqual(await createCampaign(typed, o.userId, sendNow(""), NOW), { ok: false, reason: "invalid", error: "Escribe tu mensaje." });
    assert.deepEqual(await createCampaign(typed, o.userId, sendNow("Ve www.promo.mx"), NOW), {
      ok: false,
      reason: "invalid",
      error: "No incluyas enlaces en el mensaje.",
    });
    const badSegment = await createCampaign(typed, o.userId, { ...sendNow(), segment: "vip" }, NOW);
    assert.equal(badSegment.ok, false);
  });

  it("un grupo vacío se rechaza; los que se dieron de baja no cuentan", async () => {
    const o = await newOwner("pro");
    await addContact(o.businessId, { birthday: "1990-07-02" });
    await addContact(o.businessId, { birthday: "1990-03-20", opt_in: false });
    await addContact(o.businessId, { birthday: "1991-03-21", opted_out_at: daysAgo(2) });
    const result = await createCampaign(typed, o.userId, { ...sendNow(), segment: "cumple-mes" }, NOW);
    assert.deepEqual(result, { ok: false, reason: "invalid", error: "No hay clientes en ese grupo." });
  });

  it("cuenta cada segmento con las mismas reglas que el envío", async () => {
    const o = await newOwner("pro");
    await addContact(o.businessId, { visit_count: 1, last_visit_at: daysAgo(2), birthday: "1990-03-02" });
    await addContact(o.businessId, { visit_count: 4, last_visit_at: daysAgo(40) });
    await addContact(o.businessId, { visit_count: 2, last_visit_at: daysAgo(3), birthday: "1988-11-30" });
    await addContact(o.businessId, { visit_count: 5, opt_in: false, birthday: "1990-03-09" });
    await db.from("message_usage").insert({ business_id: o.businessId, month: "2033-03-01", sent: 37 });
    const overview = await getMessagingOverview(typed, o.userId, NOW);
    assert.deepEqual(overview?.segmentCounts, { todos: 3, frecuentes: 2, inactivos: 1, "cumple-mes": 1 });
    assert.deepEqual(overview?.usage, { sent: 37, cap: 1000, month: "2033-03-01" });
    assert.deepEqual(overview?.business, { id: o.businessId, name: "Cafe Sol", plan: "pro" });
  });
});

describe("ajustes de mensajes automáticos", () => {
  it("encender lo que el plan no incluye se rechaza; apagar siempre se puede", async () => {
    const o = await newOwner("basico");
    const welcome = await updateSettings(typed, o.userId, { welcomeOn: true });
    assert.deepEqual(welcome, { ok: false, reason: "invalid", error: "Tu plan no incluye este mensaje." });
    const birthday = await updateSettings(typed, o.userId, { birthdayOn: true });
    assert.deepEqual(birthday, { ok: true, settings: { welcomeOn: false, birthdayOn: true, inactiveOn: false } });
    const off = await updateSettings(typed, o.userId, { welcomeOn: false, inactiveOn: false });
    assert.deepEqual(off, { ok: true, settings: { welcomeOn: false, birthdayOn: true, inactiveOn: false } });
  });

  it("sin plan: crea el renglón al apagar y rechaza encender", async () => {
    const o = await newOwner(null);
    assert.equal((await updateSettings(typed, o.userId, { birthdayOn: true })).ok, false);
    assert.deepEqual(await updateSettings(typed, o.userId, { birthdayOn: false }), {
      ok: true,
      settings: { welcomeOn: false, birthdayOn: false, inactiveOn: false },
    });
    const { count } = await db.from("message_settings").select("business_id", { count: "exact", head: true }).eq("business_id", o.businessId);
    assert.equal(count, 1);
  });
});

describe("cancelar", () => {
  it("solo campañas programadas", async () => {
    const o = await withContacts("pro");
    const created = await createCampaign(typed, o.userId, { ...sendNow(), scheduledFor: new Date(NOW.getTime() + DAY) }, NOW);
    assert.ok(created.ok);
    await db.from("campaigns").update({ status: "sent" }).eq("id", created.campaign.id);
    assert.deepEqual(await cancelCampaign(typed, o.userId, created.campaign.id), { ok: false, reason: "not_found" });
    assert.equal(await campaignStatus(created.campaign.id), "sent");
    assert.deepEqual(await cancelCampaign(typed, o.userId, "no-es-un-id"), { ok: false, reason: "not_found" });
  });
});

describe("mensajes apagados y envíos restantes", () => {
  it("con el modo apagado createCampaign se rechaza y no crea nada", async () => {
    const o = await withContacts("pro");
    const result = await createCampaignWithMode(typed, o.userId, sendNow(), NOW, "off");
    assert.deepEqual(result, { ok: false, reason: "invalid", error: "Los mensajes aún no están activos en tu cuenta." });
    const { data } = await db.from("campaigns").select("id").eq("business_id", o.businessId);
    assert.deepEqual(data, []);
  });

  it("remainingSends: tope completo, a la mitad y en cero (nunca negativo)", async () => {
    const o = await withContacts("intermedio"); // tope 400
    assert.equal((await getMessagingOverview(typed, o.userId, NOW))?.remainingSends, 400);
    await db.from("message_usage").insert({ business_id: o.businessId, month: "2033-03-01", sent: 150 });
    assert.equal((await getMessagingOverview(typed, o.userId, NOW))?.remainingSends, 250);
    await db.from("message_usage").update({ sent: 400 }).eq("business_id", o.businessId);
    assert.equal((await getMessagingOverview(typed, o.userId, NOW))?.remainingSends, 0);
    await db.from("message_usage").update({ sent: 450 }).eq("business_id", o.businessId);
    assert.equal((await getMessagingOverview(typed, o.userId, NOW))?.remainingSends, 0);
    const noPlan = await newOwner(null);
    assert.equal((await getMessagingOverview(typed, noPlan.userId, NOW))?.remainingSends, 0);
  });
});
