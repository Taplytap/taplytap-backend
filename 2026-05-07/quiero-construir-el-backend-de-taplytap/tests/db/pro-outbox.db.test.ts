import assert from "node:assert/strict";
import { after, afterEach, before, describe, it } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { drainOutbox } from "@/lib/pro/outbox";
import type { MessageSender, SendResult } from "@/lib/pro/sender";
import type { Database } from "@/lib/types";
import { createUser, quietPreexistingBusinesses, randomId, randomWhatsapp, serviceClient } from "./helpers";

const db = serviceClient();
const typed = db as unknown as SupabaseClient<Database>;
const userIds: string[] = [];

// La cola es global. Estas pruebas viven en una fecha futura lejana (marzo 2030) para que sus
// renglones nunca estén vencidos para las pruebas de pro-messaging (que reclaman en 2034).
// Al revés no hay aislamiento posible: correr test:db con --test-concurrency=1 (ver reporte).
const NOW = new Date("2030-03-10T18:00:00Z");

// Pruebas globales: los negocios que ya existían (sembrado local) se silencian mientras corre este archivo.
let restoreBusinesses: () => Promise<void> = async () => {};
before(async () => {
  restoreBusinesses = await quietPreexistingBusinesses(db);
});
after(async () => {
  await restoreBusinesses();
});

afterEach(async () => {
  while (userIds.length > 0) {
    const id = userIds.pop();
    if (id) await db.auth.admin.deleteUser(id);
  }
});

type SendInput = Parameters<MessageSender["sendTemplate"]>[0];
type Recorder = MessageSender & { calls: SendInput[] };

function recorder(behave: (input: SendInput, index: number) => SendResult | Promise<SendResult>): Recorder {
  const calls: SendInput[] = [];
  return {
    calls,
    async sendTemplate(input) {
      calls.push(input);
      return behave(input, calls.length - 1);
    },
  };
}

const okSender = () => recorder(() => ({ ok: true, providerMessageId: randomId("wamid.") }));

async function newBusiness(): Promise<string> {
  const ownerId = await createUser(db);
  userIds.push(ownerId);
  const { data, error } = await db
    .from("businesses")
    .insert({ owner_user_id: ownerId, name: "Negocio de Prueba", plan: "pro" })
    .select("id")
    .single();
  assert.equal(error, null, error?.message);
  // pro_begin_send respeta los ajustes del dueño: sin renglón de ajustes los avisos automáticos se omiten.
  const { error: settingsError } = await db
    .from("message_settings")
    .insert({ business_id: data?.id, welcome_on: true, birthday_on: true, inactive_on: true });
  assert.equal(settingsError, null, settingsError?.message);
  return data?.id as string;
}

type Queued = { contactId: string; whatsapp: string; key: string; outboxId: string };

async function queueOne(businessId: string, whatsapp: string = randomWhatsapp()): Promise<Queued> {
  const { data: contact, error } = await db
    .from("contacts")
    .insert({ business_id: businessId, name: "Ana Prueba", whatsapp, opt_in: true })
    .select("id")
    .single();
  assert.equal(error, null, error?.message);
  const key = randomId("k");
  const { error: rpcError } = await db.rpc("pro_enqueue_message", {
    p_business_id: businessId,
    p_contact_id: contact?.id,
    p_kind: "welcome",
    p_campaign_id: null,
    p_template_name: "taplytap_bienvenida",
    p_template_params: ["Ana", "Negocio de Prueba"],
    p_dedupe_key: key,
    p_scheduled_for: new Date(NOW.getTime() - 60_000).toISOString(),
  });
  assert.equal(rpcError, null, rpcError?.message);
  const row = await outboxByKey(key);
  return { contactId: contact?.id as string, whatsapp, key, outboxId: row.id };
}

type Row = { id: string; status: string; attempts: number; last_error: string | null; provider_message_id: string | null; sent_at: string | null };

async function outboxByKey(key: string): Promise<Row> {
  const { data, error } = await db.from("outbox_messages").select("*").eq("dedupe_key", key).single();
  assert.equal(error, null, error?.message);
  return data as Row;
}

async function usageSum(businessId: string): Promise<number> {
  const { data } = await db.from("message_usage").select("sent").eq("business_id", businessId);
  return (data ?? []).reduce((sum, row) => sum + (row.sent as number), 0);
}

const opts = () => ({ limit: 50, dailyCap: 1000, now: NOW });

describe("drainOutbox", () => {
  it("envía, marca enviado, guarda el id del proveedor y suma el uso", async () => {
    const business = await newBusiness();
    const item = await queueOne(business);
    const sender = okSender();

    const summary = await drainOutbox(typed, sender, opts());

    assert.deepEqual(summary, { claimed: 1, sent: 1, failed: 0, retried: 0, skipped: 0, released: 0, errored: 0 });
    assert.equal(sender.calls.length, 1);
    assert.deepEqual(sender.calls[0], {
      to: item.whatsapp,
      templateName: "taplytap_bienvenida",
      languageCode: "es_MX",
      params: ["Ana", "Negocio de Prueba"],
    });
    const row = await outboxByKey(item.key);
    assert.equal(row.status, "sent");
    assert.equal(row.attempts, 1);
    assert.ok(row.provider_message_id?.startsWith("wamid."));
    // El drenado usa el reloj que se le dio, no el de la máquina.
    assert.equal(new Date(row.sent_at as string).toISOString(), NOW.toISOString());
    assert.equal(await usageSum(business), 1);
  });

  it("un fallo reintentable vuelve a la cola y no cuenta uso", async () => {
    const business = await newBusiness();
    const item = await queueOne(business);
    const sender = recorder(() => ({ ok: false, kind: "retryable", retryable: true, error: "WhatsApp 503" }));

    const summary = await drainOutbox(typed, sender, opts());

    assert.deepEqual(summary, { claimed: 1, sent: 0, failed: 0, retried: 1, skipped: 0, released: 0, errored: 0 });
    const row = await outboxByKey(item.key);
    assert.equal(row.status, "queued");
    assert.equal(row.last_error, "WhatsApp 503");
    assert.equal(await usageSum(business), 0);
  });

  it("un fallo definitivo queda en failed sin uso", async () => {
    const business = await newBusiness();
    const item = await queueOne(business);
    const sender = recorder(() => ({ ok: false, kind: "permanent", retryable: false, error: "WhatsApp 400 (code 131026)" }));

    const summary = await drainOutbox(typed, sender, opts());

    assert.deepEqual(summary, { claimed: 1, sent: 0, failed: 1, retried: 0, skipped: 0, released: 0, errored: 0 });
    const row = await outboxByKey(item.key);
    assert.equal(row.status, "failed");
    assert.equal(row.last_error, "WhatsApp 400 (code 131026)");
    assert.equal(await usageSum(business), 0);
  });

  it("un proveedor que lanza error no detiene a los demás", async () => {
    const business = await newBusiness();
    const items = [await queueOne(business), await queueOne(business), await queueOne(business)];
    const explodeFor = items[1].whatsapp;
    const sender = recorder((input) => {
      if (input.to === explodeFor) throw new Error(`boom ${input.to}`);
      return { ok: true, providerMessageId: randomId("wamid.") };
    });

    const summary = await drainOutbox(typed, sender, opts());

    assert.deepEqual(summary, { claimed: 3, sent: 2, failed: 0, retried: 1, skipped: 0, released: 0, errored: 0 });
    assert.equal(sender.calls.length, 3);
    const thrown = await outboxByKey(items[1].key);
    assert.equal(thrown.status, "queued");
    assert.equal(thrown.last_error, "Error inesperado del proveedor.");
    assert.equal((await outboxByKey(items[0].key)).status, "sent");
    assert.equal((await outboxByKey(items[2].key)).status, "sent");
  });

  it("un error fatal en el segundo de cinco detiene la corrida: el primero sale y los demás vuelven a la cola intactos", async () => {
    const business = await newBusiness();
    const items: Queued[] = [];
    for (let i = 0; i < 5; i += 1) items.push(await queueOne(business));
    const sender = recorder((_input, index) =>
      index === 1
        ? { ok: false, kind: "fatal", retryable: false, error: "WhatsApp 401 (code 190)" }
        : { ok: true, providerMessageId: randomId("wamid.") },
    );

    const summary = await drainOutbox(typed, sender, opts());

    assert.equal(summary.halted, true);
    assert.equal(summary.sent, 1);
    assert.equal(summary.released, 4);
    assert.equal(summary.failed, 0);
    assert.equal(sender.calls.length, 2);
    assert.equal((await outboxByKey(items[0].key)).status, "sent");
    for (const item of items.slice(1)) {
      const row = await outboxByKey(item.key);
      assert.equal(row.status, "queued", item.key);
      assert.equal(row.attempts, 0, item.key);
    }
    assert.equal(await usageSum(business), 1);
  });

  it("opted_out del proveedor: da de baja al contacto en el negocio y omite el renglón", async () => {
    const business = await newBusiness();
    const item = await queueOne(business);
    const other = await queueOne(business);
    const sender = recorder((input) =>
      input.to === item.whatsapp
        ? { ok: false, kind: "opted_out", retryable: false, error: "WhatsApp 400 (code 131050)" }
        : { ok: true, providerMessageId: randomId("wamid.") },
    );

    const summary = await drainOutbox(typed, sender, opts());

    assert.equal(summary.halted, undefined);
    assert.equal(summary.skipped, 1);
    assert.equal(summary.sent, 1);
    const row = await outboxByKey(item.key);
    assert.equal(row.status, "skipped");
    const { data } = await db.from("contacts").select("opted_out_at").eq("id", item.contactId).single();
    assert.ok(data?.opted_out_at);
    const { data: untouched } = await db.from("contacts").select("opted_out_at").eq("id", other.contactId).single();
    assert.equal(untouched?.opted_out_at, null);
  });

  it("sin presupuesto para el tiempo de un envío (tiempo del remitente + 2 s) libera el resto", async () => {
    const business = await newBusiness();
    const items = [await queueOne(business), await queueOne(business)];
    let clockMs = 0;
    const sender = recorder(() => {
      clockMs = 29_000; // quedan 11 s de 40: menos que 10 s + 2 s
      return { ok: true, providerMessageId: randomId("wamid.") };
    });
    const summary = await drainOutbox(typed, sender, { ...opts(), budgetMs: 40_000, clock: () => clockMs });
    assert.equal(summary.sent, 1);
    assert.equal(summary.released, 1);
    assert.equal((await outboxByKey(items[1].key)).status, "queued");

    // Con un tiempo de envío corto, el mismo presupuesto alcanza.
    clockMs = 0;
    const fast = recorder(() => {
      clockMs = 29_000;
      return { ok: true, providerMessageId: randomId("wamid.") };
    });
    const again = await drainOutbox(typed, fast, { ...opts(), budgetMs: 40_000, clock: () => clockMs, senderTimeoutMs: 5_000 });
    assert.equal(again.sent, 1);
  });

  it("dos drainOutbox en paralelo envían una sola vez cada dedupe_key", async () => {
    const business = await newBusiness();
    const items: Queued[] = [];
    for (let i = 0; i < 6; i += 1) items.push(await queueOne(business));
    const byWhatsapp = new Map(items.map((item) => [item.whatsapp, item.key]));
    const sentPerKey = new Map<string, number>();
    const make = () =>
      recorder((input) => {
        const key = byWhatsapp.get(input.to);
        assert.ok(key);
        sentPerKey.set(key, (sentPerKey.get(key) ?? 0) + 1);
        return { ok: true, providerMessageId: randomId("wamid.") };
      });

    const [a, b] = await Promise.all([drainOutbox(typed, make(), opts()), drainOutbox(typed, make(), opts())]);

    assert.equal(a.claimed + b.claimed, 6);
    assert.equal(a.sent + b.sent, 6);
    for (const item of items) assert.equal(sentPerKey.get(item.key), 1, item.key);
    assert.equal(await usageSum(business), 6);
  });

  it("con dailyCap 2 y cuatro destinatarios distintos solo se envían dos", async () => {
    const business = await newBusiness();
    const items: Queued[] = [];
    for (let i = 0; i < 4; i += 1) items.push(await queueOne(business));
    const sender = okSender();

    const summary = await drainOutbox(typed, sender, { limit: 50, dailyCap: 2, now: NOW });

    assert.deepEqual(summary, { claimed: 2, sent: 2, failed: 0, retried: 0, skipped: 0, released: 0, errored: 0 });
    assert.equal(sender.calls.length, 2);
    const statuses = await Promise.all(items.map(async (item) => (await outboxByKey(item.key)).status));
    assert.equal(statuses.filter((s) => s === "sent").length, 2);
    assert.equal(statuses.filter((s) => s === "queued").length, 2);
  });

  it("sin nada en la cola devuelve ceros y no llama al proveedor", async () => {
    const sender = okSender();
    const summary = await drainOutbox(typed, sender, { limit: 50, dailyCap: 1000, now: new Date("2029-01-01T00:00:00Z") });
    assert.deepEqual(summary, { claimed: 0, sent: 0, failed: 0, retried: 0, skipped: 0, released: 0, errored: 0 });
    assert.equal(sender.calls.length, 0);
  });

  it("un contacto que se da de baja entre el claim y el envío no se pasa al proveedor", async () => {
    const business = await newBusiness();
    const first = await queueOne(business);
    const second = await queueOne(business);
    const sender = recorder(async (input) => {
      if (input.to === first.whatsapp) {
        await db.from("contacts").update({ opted_out_at: new Date().toISOString() }).eq("id", second.contactId);
      }
      return { ok: true, providerMessageId: randomId("wamid.") };
    });

    const summary = await drainOutbox(typed, sender, opts());

    assert.deepEqual(summary, { claimed: 2, sent: 1, failed: 0, retried: 0, skipped: 1, released: 0, errored: 0 });
    assert.deepEqual(
      sender.calls.map((call) => call.to),
      [first.whatsapp],
    );
    const skipped = await outboxByKey(second.key);
    assert.equal(skipped.status, "skipped");
    assert.equal(await usageSum(business), 1);
  });

  it("al pasar el presupuesto de tiempo envía lo ya empezado y libera el resto sin gastar intentos", async () => {
    const business = await newBusiness();
    const items = [await queueOne(business), await queueOne(business), await queueOne(business)];
    let clockMs = 0;
    const sender = recorder(() => {
      clockMs = 50_000;
      return { ok: true, providerMessageId: randomId("wamid.") };
    });

    const summary = await drainOutbox(typed, sender, { ...opts(), budgetMs: 40_000, clock: () => clockMs });

    assert.deepEqual(summary, { claimed: 3, sent: 1, failed: 0, retried: 0, skipped: 0, released: 2, errored: 0 });
    assert.equal(sender.calls.length, 1);
    assert.equal((await outboxByKey(items[0].key)).status, "sent");
    for (const item of items.slice(1)) {
      const row = await outboxByKey(item.key);
      assert.equal(row.status, "queued");
      assert.equal(row.attempts, 0);
    }

    // Quedan listos para reclamarse de inmediato.
    const next = okSender();
    const again = await drainOutbox(typed, next, opts());
    assert.deepEqual(again, { claimed: 2, sent: 2, failed: 0, retried: 0, skipped: 0, released: 0, errored: 0 });
    assert.equal(await usageSum(business), 3);
  });
  // Envuelve el cliente para que una función RPC concreta falle (las primeras `times` llamadas).
  function failing(name: string, times: number): { client: SupabaseClient<Database>; calls: () => number } {
    let calls = 0;
    const client = new Proxy(typed, {
      get(target, prop, receiver) {
        if (prop !== "rpc") return Reflect.get(target, prop, receiver);
        return (fn: string, args: unknown) => {
          if (fn !== name) return (target.rpc as (f: string, a: unknown) => unknown).call(target, fn, args);
          calls += 1;
          if (calls <= times) return Promise.resolve({ data: null, error: { message: "boom" }, count: null, status: 500, statusText: "" });
          return (target.rpc as (f: string, a: unknown) => unknown).call(target, fn, args);
        };
      },
    });
    return { client, calls: () => calls };
  }

  it("si pro_begin_send falla por la base no envía ni marca failed: libera el renglón y cuenta errored", async () => {
    const business = await newBusiness();
    const item = await queueOne(business);
    const sender = okSender();
    const wrapped = failing("pro_begin_send", 99);

    const summary = await drainOutbox(wrapped.client, sender, opts());

    assert.deepEqual(summary, { claimed: 1, sent: 0, failed: 0, retried: 0, skipped: 0, released: 0, errored: 1 });
    assert.equal(sender.calls.length, 0);
    const row = await outboxByKey(item.key);
    assert.equal(row.status, "queued");
    assert.equal(row.attempts, 0);

    // La siguiente corrida sí lo envía.
    const again = await drainOutbox(typed, okSender(), opts());
    assert.deepEqual(again, { claimed: 1, sent: 1, failed: 0, retried: 0, skipped: 0, released: 0, errored: 0 });
  });

  it("si pro_mark_sent falla dos veces y a la tercera funciona, cuenta enviado con esperas de 100 y 300 ms", async () => {
    const business = await newBusiness();
    const item = await queueOne(business);
    const sender = okSender();
    const wrapped = failing("pro_mark_sent", 2);
    const sleeps: number[] = [];

    const summary = await drainOutbox(wrapped.client, sender, {
      ...opts(),
      sleep: async (ms) => {
        sleeps.push(ms);
      },
    });

    assert.deepEqual(summary, { claimed: 1, sent: 1, failed: 0, retried: 0, skipped: 0, released: 0, errored: 0 });
    assert.equal(sender.calls.length, 1);
    assert.equal(wrapped.calls(), 3);
    assert.deepEqual(sleeps, [100, 300]);
    assert.equal((await outboxByKey(item.key)).status, "sent");
    assert.equal(await usageSum(business), 1);
  });

  it("si pro_mark_sent falla las 3 veces cuenta errored (no enviado) y registra solo un conteo", async () => {
    const business = await newBusiness();
    const item = await queueOne(business);
    const sender = recorder(() => ({ ok: true, providerMessageId: "wamid.fijo123" }));
    const wrapped = failing("pro_mark_sent", 99);
    const logged: string[] = [];
    const original = console.error;
    console.error = (...args: unknown[]) => void logged.push(JSON.stringify(args));
    let summary;
    try {
      summary = await drainOutbox(wrapped.client, sender, { ...opts(), sleep: async () => {} });
    } finally {
      console.error = original;
    }

    assert.deepEqual(summary, { claimed: 1, sent: 0, failed: 0, retried: 0, skipped: 0, released: 0, errored: 1 });
    assert.equal(sender.calls.length, 1);
    assert.equal(wrapped.calls(), 3);
    assert.ok(logged.length >= 1);
    assert.ok(!logged.some((line) => line.includes(item.whatsapp) || line.includes("boom")));
    // Para conciliar a mano: el id del renglón y el id del proveedor (no son datos personales).
    assert.ok(logged.some((line) => line.includes(item.outboxId) && line.includes("wamid.fijo123")), "falta el id del renglón y el del proveedor");
    assert.ok(!logged.some((line) => line.includes("Ana") || line.includes(item.contactId)));
    // El renglón queda en sending: el SQL acepta un mark_sent tardío tras el requeue.
    assert.equal((await outboxByKey(item.key)).status, "sending");
  });

  it("un proveedor que lanza error registra solo el nombre del error, nunca el mensaje", async () => {
    const business = await newBusiness();
    const item = await queueOne(business);
    const sender = recorder((input) => {
      throw new RangeError(`secreto ${input.to}`);
    });
    const logged: string[] = [];
    const original = console.error;
    console.error = (...args: unknown[]) => void logged.push(JSON.stringify(args));
    try {
      await drainOutbox(typed, sender, opts());
    } finally {
      console.error = original;
    }

    assert.ok(logged.some((line) => line.includes("RangeError")));
    assert.ok(!logged.some((line) => line.includes(item.whatsapp) || line.includes("secreto")));
  });
});
