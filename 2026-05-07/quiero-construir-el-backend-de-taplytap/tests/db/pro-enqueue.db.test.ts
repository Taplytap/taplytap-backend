import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { registerContact } from "@/lib/pro/capture-server";
import { runMessagesJob } from "@/lib/pro/job";
import { canEnqueue, enqueueBirthdays, enqueueDueCampaigns, enqueueInactive, enqueueWelcome } from "@/lib/pro/enqueue";
import type { Database } from "@/lib/types";
import { createPlate, createUser, randomWhatsapp, serviceClient } from "./helpers";

const db = serviceClient();
const typed = db as unknown as SupabaseClient<Database>;
const userIds: string[] = [];
const LOG = { mode: "log" } as const;

// Fechas lejanas (2031) para que ningún otro archivo de pruebas reclame estos renglones.
// 15 jun 2031, 12:00 en Ciudad de México (UTC-6, sin horario de verano).
const NOON = new Date("2031-06-15T18:00:00Z");

afterEach(async () => {
  while (userIds.length > 0) {
    const id = userIds.pop();
    if (id) await db.auth.admin.deleteUser(id);
  }
});

type Settings = { welcome_on?: boolean; birthday_on?: boolean; inactive_on?: boolean };

async function newBusiness(plan: string | null = "pro", settings: Settings | null = {}): Promise<string> {
  const ownerId = await createUser(db);
  userIds.push(ownerId);
  const { data, error } = await db
    .from("businesses")
    .insert({ owner_user_id: ownerId, name: "Cafe Sol", plan })
    .select("id")
    .single();
  assert.equal(error, null, error?.message);
  const id = data?.id as string;
  if (settings) {
    const { error: settingsError } = await db.from("message_settings").insert({ business_id: id, ...settings });
    assert.equal(settingsError, null, settingsError?.message);
  }
  return id;
}

async function newContact(businessId: string, extra: Record<string, unknown> = {}): Promise<string> {
  const { data, error } = await db
    .from("contacts")
    .insert({ business_id: businessId, name: "Ana María Prueba", whatsapp: randomWhatsapp(), opt_in: true, ...extra })
    .select("id")
    .single();
  assert.equal(error, null, error?.message);
  return data?.id as string;
}

type Out = {
  id: string;
  kind: string;
  campaign_id: string | null;
  template_name: string;
  template_params: string[];
  dedupe_key: string;
  scheduled_for: string;
  status: string;
};

async function outboxFor(contactId: string): Promise<Out[]> {
  const { data, error } = await db.from("outbox_messages").select("*").eq("contact_id", contactId).order("created_at");
  assert.equal(error, null, error?.message);
  return (data ?? []) as Out[];
}

async function outboxOfBusiness(businessId: string): Promise<Out[]> {
  const { data, error } = await db.from("outbox_messages").select("*").eq("business_id", businessId);
  assert.equal(error, null, error?.message);
  return (data ?? []) as Out[];
}

async function newCampaign(businessId: string, segment: string, extra: Record<string, unknown> = {}): Promise<string> {
  const { data, error } = await db
    .from("campaigns")
    .insert({
      business_id: businessId,
      segment,
      text: "2x1 en cafés esta semana.",
      status: "scheduled",
      scheduled_for: new Date(NOON.getTime() - 60_000).toISOString(),
      ...extra,
    })
    .select("id")
    .single();
  assert.equal(error, null, error?.message);
  return data?.id as string;
}

async function campaignRow(id: string): Promise<{ status: string; recipients_count: number | null }> {
  const { data, error } = await db.from("campaigns").select("status, recipients_count").eq("id", id).single();
  assert.equal(error, null, error?.message);
  return data as { status: string; recipients_count: number | null };
}

describe("canEnqueue", () => {
  const on = { welcome_on: true, birthday_on: true, inactive_on: true };
  it("exige plan y ajuste; las campañas solo el plan", () => {
    assert.equal(canEnqueue({ plan: "pro" }, on, "welcome"), true);
    assert.equal(canEnqueue({ plan: "pro" }, { ...on, welcome_on: false }, "welcome"), false);
    assert.equal(canEnqueue({ plan: "pro" }, null, "birthday"), false);
    assert.equal(canEnqueue({ plan: "basico" }, on, "birthday"), true);
    assert.equal(canEnqueue({ plan: "basico" }, on, "welcome"), false);
    assert.equal(canEnqueue({ plan: null }, on, "inactive"), false);
    assert.equal(canEnqueue({ plan: "intermedio" }, null, "campaign"), true);
    assert.equal(canEnqueue({ plan: "basico" }, on, "campaign"), false);
  });
});

describe("modo off", () => {
  it("ningún encolador consulta ni inserta", async () => {
    const business = await newBusiness("pro", { welcome_on: true, birthday_on: true, inactive_on: true });
    const contact = await newContact(business, { birthday: "1990-06-15", last_visit_at: "2031-01-01T00:00:00Z" });
    const campaign = await newCampaign(business, "todos");
    const off = { mode: "off" } as const;

    assert.equal(await enqueueWelcome(typed, { businessId: business, contactId: contact, now: NOON }, off), false);
    assert.equal(await enqueueBirthdays(typed, NOON, off), 0);
    assert.equal(await enqueueInactive(typed, NOON, off), 0);
    assert.equal(await enqueueDueCampaigns(typed, NOON, off), 0);

    assert.deepEqual(await outboxFor(contact), []);
    assert.equal((await campaignRow(campaign)).status, "scheduled");
  });

  it("sin opts usa el entorno (apagado en estas pruebas)", async () => {
    assert.equal(process.env.PRO_MESSAGING_MODE, undefined);
    assert.equal(await enqueueBirthdays(typed, NOON), 0);
  });
});

describe("enqueueWelcome", () => {
  it("encola la bienvenida con plantilla, clave y fecha de ahora", async () => {
    const business = await newBusiness("pro", { welcome_on: true });
    const contact = await newContact(business);

    assert.equal(await enqueueWelcome(typed, { businessId: business, contactId: contact, now: NOON }, LOG), true);

    const [row] = await outboxFor(contact);
    assert.equal(row.kind, "welcome");
    assert.equal(row.template_name, "taplytap_bienvenida");
    assert.deepEqual(row.template_params, ["Ana", "Cafe Sol"]);
    assert.equal(row.dedupe_key, `welcome:${contact}`);
    assert.equal(new Date(row.scheduled_for).getTime(), NOON.getTime());
  });

  it("no encola sin plan, con plan básico, con el ajuste apagado o sin ajustes", async () => {
    for (const [plan, settings] of [
      [null, { welcome_on: true }],
      ["basico", { welcome_on: true }],
      ["pro", { welcome_on: false }],
      ["pro", null],
    ] as const) {
      const business = await newBusiness(plan, settings);
      const contact = await newContact(business);
      assert.equal(await enqueueWelcome(typed, { businessId: business, contactId: contact, now: NOON }, LOG), false);
      assert.deepEqual(await outboxFor(contact), []);
    }
  });

  it("no encola sin consentimiento, dado de baja ni para un contacto de otro negocio", async () => {
    const business = await newBusiness("pro", { welcome_on: true });
    const other = await newBusiness("pro", { welcome_on: true });
    const noConsent = await newContact(business, { opt_in: false });
    const optedOut = await newContact(business, { opted_out_at: NOON.toISOString() });
    const foreign = await newContact(other);

    for (const id of [noConsent, optedOut]) {
      assert.equal(await enqueueWelcome(typed, { businessId: business, contactId: id, now: NOON }, LOG), false);
    }
    assert.equal(await enqueueWelcome(typed, { businessId: business, contactId: foreign, now: NOON }, LOG), false);
    assert.deepEqual(await outboxOfBusiness(business), []);
  });

  it("llamarlo dos veces no duplica", async () => {
    const business = await newBusiness("pro", { welcome_on: true });
    const contact = await newContact(business);
    assert.equal(await enqueueWelcome(typed, { businessId: business, contactId: contact, now: NOON }, LOG), true);
    assert.equal(await enqueueWelcome(typed, { businessId: business, contactId: contact, now: NOON }, LOG), false);
    assert.equal((await outboxFor(contact)).length, 1);
  });
});

describe("enqueueBirthdays", () => {
  it("felicita a quien cumple hoy (hora de México) a las 10:00, o ahora si ya pasaron", async () => {
    const business = await newBusiness("pro", { birthday_on: true });
    const today = await newContact(business, { birthday: "1990-06-15" });
    const tomorrow = await newContact(business, { birthday: "1990-06-16" });
    const noBirthday = await newContact(business);

    const early = new Date("2031-06-15T14:00:00Z"); // 08:00 en México
    assert.ok((await enqueueBirthdays(typed, early, LOG)) >= 1);

    const [row] = await outboxFor(today);
    assert.equal(row.kind, "birthday");
    assert.equal(row.template_name, "taplytap_cumpleanos");
    assert.deepEqual(row.template_params, ["Ana", "Cafe Sol"]);
    assert.equal(row.dedupe_key, `birthday:${today}:2031`);
    assert.equal(row.scheduled_for, "2031-06-15T16:00:00+00:00"); // 10:00 en México
    assert.deepEqual(await outboxFor(tomorrow), []);
    assert.deepEqual(await outboxFor(noBirthday), []);

    // Ya pasadas las 10:00: se programa para ahora.
    const business2 = await newBusiness("pro", { birthday_on: true });
    const late = await newContact(business2, { birthday: "1985-06-15" });
    await enqueueBirthdays(typed, NOON, LOG);
    assert.equal(new Date((await outboxFor(late))[0].scheduled_for).getTime(), NOON.getTime());
  });

  it("a las 23:30 en México (ya es el día siguiente en UTC) sigue siendo el cumpleaños de hoy", async () => {
    const business = await newBusiness("pro", { birthday_on: true });
    const contact = await newContact(business, { birthday: "1990-06-15" });
    const lateNight = new Date("2031-06-16T05:30:00Z");

    await enqueueBirthdays(typed, lateNight, LOG);

    const [row] = await outboxFor(contact);
    assert.equal(row.dedupe_key, `birthday:${contact}:2031`);
    assert.equal(new Date(row.scheduled_for).getTime(), lateNight.getTime());
  });

  it("el 29 de febrero se felicita el 28 en años no bisiestos y el 29 en bisiestos", async () => {
    const business = await newBusiness("pro", { birthday_on: true });
    const leapling = await newContact(business, { birthday: "1992-02-29" });

    await enqueueBirthdays(typed, new Date("2031-03-01T18:00:00Z"), LOG);
    assert.deepEqual(await outboxFor(leapling), []);

    await enqueueBirthdays(typed, new Date("2031-02-28T18:00:00Z"), LOG);
    assert.equal((await outboxFor(leapling)).length, 1);

    const business2 = await newBusiness("pro", { birthday_on: true });
    const leapling2 = await newContact(business2, { birthday: "1992-02-29" });
    await enqueueBirthdays(typed, new Date("2032-02-28T18:00:00Z"), LOG);
    assert.deepEqual(await outboxFor(leapling2), []);
    await enqueueBirthdays(typed, new Date("2032-02-29T18:00:00Z"), LOG);
    assert.equal((await outboxFor(leapling2)).length, 1);
  });

  it("el plan básico también felicita; sin plan, con el ajuste apagado o sin ajustes no", async () => {
    const basic = await newBusiness("basico", { birthday_on: true });
    const basicContact = await newContact(basic, { birthday: "1990-06-15" });
    const blocked: string[] = [];
    for (const [plan, settings] of [
      [null, { birthday_on: true }],
      ["pro", { birthday_on: false }],
      ["pro", null],
    ] as const) {
      const business = await newBusiness(plan, settings);
      blocked.push(await newContact(business, { birthday: "1990-06-15" }));
    }

    await enqueueBirthdays(typed, NOON, LOG);

    assert.equal((await outboxFor(basicContact)).length, 1);
    for (const id of blocked) assert.deepEqual(await outboxFor(id), []);
  });

  it("no felicita a quien no dio consentimiento o se dio de baja", async () => {
    const business = await newBusiness("pro", { birthday_on: true });
    const noConsent = await newContact(business, { birthday: "1990-06-15", opt_in: false });
    const optedOut = await newContact(business, { birthday: "1990-06-15", opted_out_at: NOON.toISOString() });
    const ok = await newContact(business, { birthday: "1990-06-15" });

    await enqueueBirthdays(typed, NOON, LOG);

    assert.deepEqual(await outboxFor(noConsent), []);
    assert.deepEqual(await outboxFor(optedOut), []);
    assert.equal((await outboxFor(ok)).length, 1);
  });

  it("llamarlo dos veces no inserta nada la segunda vez", async () => {
    const business = await newBusiness("pro", { birthday_on: true });
    const contact = await newContact(business, { birthday: "1990-06-15" });
    assert.ok((await enqueueBirthdays(typed, NOON, LOG)) >= 1);
    assert.equal(await enqueueBirthdays(typed, NOON, LOG), 0);
    assert.equal((await outboxFor(contact)).length, 1);
  });
});

describe("enqueueInactive", () => {
  const day = (iso: string) => new Date(iso).toISOString();

  it("avisa a quien lleva 30 días o más sin visitar, con la fecha de su última visita en la clave", async () => {
    const business = await newBusiness("pro", { inactive_on: true });
    const exactly30 = await newContact(business, { last_visit_at: day("2031-05-16T18:00:00Z") });
    const lapsed = await newContact(business, { last_visit_at: "2031-04-02T03:00:00Z" }); // 1 abr en México
    const recent = await newContact(business, { last_visit_at: day("2031-06-10T18:00:00Z") });
    const justUnder = await newContact(business, { last_visit_at: day("2031-05-16T18:00:01Z") });

    assert.ok((await enqueueInactive(typed, NOON, LOG)) >= 2);

    const [row] = await outboxFor(lapsed);
    assert.equal(row.kind, "inactive");
    assert.equal(row.template_name, "taplytap_te_extranamos");
    assert.deepEqual(row.template_params, ["Ana", "Cafe Sol"]);
    assert.equal(row.dedupe_key, `inactive:${lapsed}:2031-04-01`);
    assert.equal(new Date(row.scheduled_for).getTime(), NOON.getTime());
    assert.equal((await outboxFor(exactly30)).length, 1);
    assert.deepEqual(await outboxFor(recent), []);
    assert.deepEqual(await outboxFor(justUnder), []);
  });

  it("fuera de 10:00 a 19:00 en México lo deja para el siguiente 10:00", async () => {
    const business = await newBusiness("pro", { inactive_on: true });
    const contact = await newContact(business, { last_visit_at: "2031-03-01T18:00:00Z" });

    await enqueueInactive(typed, new Date("2031-06-15T03:00:00Z"), LOG); // 21:00 del 14 jun en México
    assert.equal(new Date((await outboxFor(contact))[0].scheduled_for).getTime(), new Date("2031-06-15T16:00:00Z").getTime());

    const business2 = await newBusiness("pro", { inactive_on: true });
    const contact2 = await newContact(business2, { last_visit_at: "2031-03-01T18:00:00Z" });
    await enqueueInactive(typed, new Date("2031-06-15T10:00:00Z"), LOG); // 04:00 del 15 jun en México
    assert.equal(new Date((await outboxFor(contact2))[0].scheduled_for).getTime(), new Date("2031-06-15T16:00:00Z").getTime());
  });

  it("no avisa sin plan, con el ajuste apagado, sin consentimiento ni a quien se dio de baja", async () => {
    const old = { last_visit_at: "2031-01-01T18:00:00Z" };
    const blocked: string[] = [];
    for (const [plan, settings] of [
      [null, { inactive_on: true }],
      ["basico", { inactive_on: true }],
      ["pro", { inactive_on: false }],
      ["pro", null],
    ] as const) {
      blocked.push(await newContact(await newBusiness(plan, settings), old));
    }
    const business = await newBusiness("pro", { inactive_on: true });
    blocked.push(await newContact(business, { ...old, opt_in: false }));
    blocked.push(await newContact(business, { ...old, opted_out_at: NOON.toISOString() }));
    const ok = await newContact(business, old);

    await enqueueInactive(typed, NOON, LOG);

    for (const id of blocked) assert.deepEqual(await outboxFor(id), []);
    assert.equal((await outboxFor(ok)).length, 1);
  });

  it("dos llamadas no duplican; si vuelve a visitar y se vuelve inactivo, recibe otro con otra clave", async () => {
    const business = await newBusiness("pro", { inactive_on: true });
    const contact = await newContact(business, { last_visit_at: "2031-03-01T18:00:00Z" });

    assert.ok((await enqueueInactive(typed, NOON, LOG)) >= 1);
    assert.equal(await enqueueInactive(typed, NOON, LOG), 0);
    assert.equal((await outboxFor(contact)).length, 1);

    // Vuelve a visitar (otro periodo de inactividad) y pasados 30 días vuelve a lapsar.
    await db.from("contacts").update({ last_visit_at: "2031-06-20T18:00:00Z" }).eq("id", contact);
    assert.equal(await enqueueInactive(typed, new Date("2031-07-10T18:00:00Z"), LOG), 0);
    const later = new Date("2031-08-05T18:00:00Z");
    assert.ok((await enqueueInactive(typed, later, LOG)) >= 1);

    const rows = await outboxFor(contact);
    assert.equal(rows.length, 2);
    assert.deepEqual(rows.map((r) => r.dedupe_key).sort(), [`inactive:${contact}:2031-03-01`, `inactive:${contact}:2031-06-20`]);
  });
});

describe("enqueueDueCampaigns", () => {
  async function audience(businessId: string) {
    return {
      frequent: await newContact(businessId, { visit_count: 3, last_visit_at: "2031-06-10T18:00:00Z", birthday: "1990-06-20" }),
      lapsed: await newContact(businessId, { visit_count: 1, last_visit_at: "2031-03-01T18:00:00Z" }),
      recent: await newContact(businessId, { visit_count: 1, last_visit_at: "2031-06-10T18:00:00Z" }),
      optedOut: await newContact(businessId, { visit_count: 5, last_visit_at: "2031-03-01T18:00:00Z", birthday: "1990-06-21", opted_out_at: NOON.toISOString() }),
      noConsent: await newContact(businessId, { visit_count: 5, last_visit_at: "2031-03-01T18:00:00Z", birthday: "1990-06-22", opt_in: false }),
    };
  }

  const expected: Record<string, (a: Awaited<ReturnType<typeof audience>>) => string[]> = {
    todos: (a) => [a.frequent, a.lapsed, a.recent],
    frecuentes: (a) => [a.frequent],
    inactivos: (a) => [a.lapsed],
    "cumple-mes": (a) => [a.frequent],
  };

  for (const segment of Object.keys(expected)) {
    it(`segmento ${segment}: solo contactos con consentimiento y sin baja, con la plantilla de aviso`, async () => {
      const business = await newBusiness("intermedio", null); // las campañas solo dependen del plan
      const a = await audience(business);
      const campaign = await newCampaign(business, segment);

      const inserted = await enqueueDueCampaigns(typed, NOON, LOG);

      const want = expected[segment](a).sort();
      assert.ok(inserted >= want.length);
      const rows = await outboxOfBusiness(business);
      assert.deepEqual(rows.map((r) => r.dedupe_key).sort(), want.map((id) => `campaign:${campaign}:${id}`).sort());
      for (const row of rows) {
        assert.equal(row.kind, "campaign");
        assert.equal(row.campaign_id, campaign);
        assert.equal(row.template_name, "taplytap_aviso");
        assert.deepEqual(row.template_params, ["Ana", "Cafe Sol", "2x1 en cafés esta semana."]);
        assert.equal(new Date(row.scheduled_for).getTime(), NOON.getTime());
      }
      assert.deepEqual(await campaignRow(campaign), { status: "queued", recipients_count: want.length });
    });
  }

  it("no toca campañas futuras ni ya procesadas; una segunda llamada no inserta nada", async () => {
    const business = await newBusiness("pro", null);
    await newContact(business);
    const future = await newCampaign(business, "todos", { scheduled_for: new Date(NOON.getTime() + 3_600_000).toISOString() });
    const cancelled = await newCampaign(business, "todos", { status: "cancelled" });
    const due = await newCampaign(business, "todos");

    assert.ok((await enqueueDueCampaigns(typed, NOON, LOG)) >= 1);
    assert.equal(await enqueueDueCampaigns(typed, NOON, LOG), 0);

    assert.equal((await campaignRow(future)).status, "scheduled");
    assert.equal((await campaignRow(cancelled)).status, "cancelled");
    assert.equal((await campaignRow(due)).status, "queued");
    assert.equal((await outboxOfBusiness(business)).length, 1);
  });

  it("un negocio que perdió el plan (o con plan básico) cancela la campaña sin encolar", async () => {
    for (const plan of [null, "basico"]) {
      const business = await newBusiness(plan, null);
      await newContact(business);
      const campaign = await newCampaign(business, "todos");
      await enqueueDueCampaigns(typed, NOON, LOG);
      assert.deepEqual(await campaignRow(campaign), { status: "cancelled", recipients_count: null });
      assert.deepEqual(await outboxOfBusiness(business), []);
    }
  });

  it("dos corridas en paralelo expanden la campaña una sola vez", async () => {
    const business = await newBusiness("pro", null);
    for (let i = 0; i < 12; i += 1) await newContact(business);
    const campaign = await newCampaign(business, "todos");

    const [a, b] = await Promise.all([enqueueDueCampaigns(typed, NOON, LOG), enqueueDueCampaigns(typed, NOON, LOG)]);

    assert.ok(a + b >= 12);
    assert.equal((await outboxOfBusiness(business)).length, 12);
    assert.deepEqual(await campaignRow(campaign), { status: "queued", recipients_count: 12 });
  });
});

describe("bienvenida al registrarse", () => {
  async function shop() {
    const owner = await createUser(db);
    userIds.push(owner);
    const code = await createPlate(db, owner);
    const { data, error } = await db.rpc("pro_set_plate_mode", { p_user_id: owner, p_code: code, p_mode: "capture" });
    assert.equal(error, null);
    const businessId = (data as { business_id: string }[])[0].business_id;
    await db.from("benefits").insert({ business_id: businessId, kind: "wifi", title: "WiFi", value: "clave" });
    await db.from("businesses").update({ plan: "pro" }).eq("id", businessId);
    await db.from("message_settings").insert({ business_id: businessId, welcome_on: true });
    return { code, businessId };
  }

  const person = (whatsapp: string) => ({ name: "Ana Prueba", whatsapp, email: null, birthday: null });

  async function withMode<T>(fn: () => Promise<T>): Promise<T> {
    process.env.PRO_MESSAGING_MODE = "log";
    try {
      return await fn();
    } finally {
      delete process.env.PRO_MESSAGING_MODE;
    }
  }

  it("un contacto nuevo recibe la bienvenida; uno que ya existía no", async () => {
    const { code, businessId } = await shop();
    const whatsapp = randomWhatsapp();

    const first = await withMode(() => registerContact(typed, code, person(whatsapp)));
    assert.ok(first.ok);
    const rows = await outboxOfBusiness(businessId);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].dedupe_key, `welcome:${first.contactId}`);

    // Si el renglón desaparece, volver a registrarse (is_new = false) no lo vuelve a crear.
    await db.from("outbox_messages").delete().eq("business_id", businessId);
    const second = await withMode(() => registerContact(typed, code, person(whatsapp)));
    assert.ok(second.ok);
    assert.equal(second.contactId, first.contactId);
    assert.deepEqual(await outboxOfBusiness(businessId), []);
  });

  it("con el modo apagado no encola nada", async () => {
    const { code, businessId } = await shop();
    const result = await registerContact(typed, code, person(randomWhatsapp()));
    assert.ok(result.ok);
    assert.deepEqual(await outboxOfBusiness(businessId), []);
  });

  it("si encolar falla, el registro sigue siendo exitoso y no se escribe ningún dato personal", async () => {
    const { code, businessId } = await shop();
    const whatsapp = randomWhatsapp();
    const broken = new Proxy(typed, {
      get(target, prop, receiver) {
        if (prop !== "rpc") return Reflect.get(target, prop, receiver);
        return (fn: string, args: unknown) =>
          fn === "pro_enqueue_message"
            ? Promise.resolve({ data: null, error: { message: `boom ${whatsapp}` } })
            : (target.rpc as (f: string, a: unknown) => unknown).call(target, fn, args);
      },
    });
    const logged: string[] = [];
    const original = console.error;
    console.error = (...args: unknown[]) => void logged.push(JSON.stringify(args));
    let result;
    try {
      result = await withMode(() => registerContact(broken, code, person(whatsapp)));
    } finally {
      console.error = original;
    }

    assert.ok(result.ok);
    assert.deepEqual(result.benefits.map((b) => b.title), ["WiFi"]);
    assert.deepEqual(await outboxOfBusiness(businessId), []);
    assert.ok(logged.length >= 1);
    assert.ok(!logged.some((line) => line.includes(whatsapp) || line.includes("Ana")));
  });
});

describe("runMessagesJob con encoladores", () => {
  it("encola cumpleaños, inactivos y campañas, y luego drena (modo log)", async () => {
    const business = await newBusiness("pro", { birthday_on: true, inactive_on: true });
    const birthday = await newContact(business, { birthday: "1990-06-15", last_visit_at: "2031-06-14T18:00:00Z" });
    const lapsed = await newContact(business, { last_visit_at: "2031-03-01T18:00:00Z" });
    await newCampaign(business, "inactivos");

    const env: Record<string, string | undefined> = { CRON_SECRET: "s3cret", PRO_CAPTURE_ENABLED: "true", PRO_MESSAGING_MODE: "log" };
    const result = await runMessagesJob({
      env: env as NodeJS.ProcessEnv,
      authorization: "Bearer s3cret",
      getDb: () => typed,
      now: NOON,
    });

    assert.equal(result.status, 200);
    const body = result.body as { ok: boolean; mode: string; enqueued: Record<string, number>; drained: { sent: number } };
    assert.equal(body.ok, true);
    assert.equal(body.mode, "log");
    assert.ok(body.enqueued.birthdays >= 1 && body.enqueued.inactive >= 1 && body.enqueued.campaigns >= 1);
    assert.ok(body.drained.sent >= 3);
    assert.equal((await outboxFor(birthday))[0].status, "sent");
    assert.equal((await outboxFor(lapsed)).length, 2); // aviso de inactivo + campaña
  });
});
