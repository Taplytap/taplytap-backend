import { test } from "node:test";
import assert from "node:assert/strict";
import type { SupabaseClient } from "@supabase/supabase-js";
import { runMessagesJob } from "@/lib/pro/job";
import type { Database } from "@/lib/types";

const NOW = new Date("2030-03-10T18:00:00Z");

function deps(env: Record<string, string | undefined>, authorization: string | null) {
  let dbCalls = 0;
  return {
    calls: () => dbCalls,
    value: {
      env: env as NodeJS.ProcessEnv,
      authorization,
      now: NOW,
      getDb: () => {
        dbCalls += 1;
        throw new Error("getDb no debe llamarse en estas pruebas");
      },
    },
  };
}

test("sin CRON_SECRET responde 503", async () => {
  const d = deps({}, "Bearer algo");
  assert.deepEqual(await runMessagesJob(d.value), { status: 503, body: { ok: false, error: "No configurado." } });
  assert.equal(d.calls(), 0);
});

test("CRON_SECRET vacío o solo espacios responde 503", async () => {
  for (const secret of ["", "   "]) {
    const d = deps({ CRON_SECRET: secret }, "Bearer ");
    assert.equal((await runMessagesJob(d.value)).status, 503);
  }
});

test("secreto incorrecto, de otra longitud o ausente responde 401", async () => {
  for (const header of ["Bearer incorrecto1", "Bearer x", "Bearer s3cret-mucho-mas-largo-que-el-real", "s3cret", null]) {
    const d = deps({ CRON_SECRET: "s3cret" }, header);
    assert.deepEqual(await runMessagesJob(d.value), { status: 401, body: { ok: false, error: "No autorizado." } });
    assert.equal(d.calls(), 0);
  }
});

test("secreto correcto con el modo apagado responde 200 y no toca la base", async () => {
  const d = deps({ CRON_SECRET: " s3cret " }, "Bearer s3cret");
  assert.deepEqual(await runMessagesJob(d.value), { status: 200, body: { ok: true, mode: "off" } });
  assert.equal(d.calls(), 0);
});

test("whatsapp sin credenciales responde mode off con la razón y no toca la base", async () => {
  const env = { CRON_SECRET: "s3cret", PRO_CAPTURE_ENABLED: "true", PRO_MESSAGING_MODE: " whatsapp " };
  const d = deps(env, "Bearer s3cret");
  const logged: unknown[][] = [];
  const original = console.error;
  console.error = (...args: unknown[]) => void logged.push(args);
  try {
    assert.deepEqual(await runMessagesJob(d.value), {
      status: 200,
      body: { ok: true, mode: "off", reason: "missing_credentials" },
    });
  } finally {
    console.error = original;
  }
  assert.equal(d.calls(), 0);
  assert.ok(logged.some((args) => String(args[0]).includes("PRO_MESSAGING_MODE=whatsapp sin credenciales")));
});

// --- Orden y presupuesto de tiempo, con una base de mentira que registra las llamadas -----------

type Reply = { data: unknown; error: null };

function fakeDb(onRpc: (fn: string, nth: number) => Reply | undefined, onFrom?: (table: string, nth: number) => void) {
  const log: string[] = [];
  const counts = new Map<string, number>();
  const bump = (key: string) => {
    const next = (counts.get(key) ?? 0) + 1;
    counts.set(key, next);
    return next;
  };
  const chain = (): unknown =>
    new Proxy(
      {},
      {
        get(_target, prop) {
          if (prop === "then") return (resolve: (value: unknown) => void) => resolve({ data: [], error: null, count: 0 });
          return () => chain();
        },
      },
    );
  const db = {
    from: (table: string) => {
      log.push(`from:${table}`);
      onFrom?.(table, bump(`from:${table}`));
      return chain();
    },
    rpc: (fn: string) => {
      log.push(`rpc:${fn}`);
      const reply = onRpc(fn, bump(`rpc:${fn}`));
      return Promise.resolve(reply ?? { data: fn === "pro_begin_send" ? [{ whatsapp: "5500000000" }] : fn === "pro_mark_sent" || fn === "pro_release_claim" ? true : [], error: null });
    },
  } as unknown as SupabaseClient<Database>;
  return { db, log, count: (key: string) => counts.get(key) ?? 0 };
}

const ENV: Record<string, string | undefined> = { CRON_SECRET: "s3cret", PRO_CAPTURE_ENABLED: "true", PRO_MESSAGING_MODE: "log" };
const row = (id: string) => ({ id, template_name: "plantilla", template_params: [] });

function run(db: SupabaseClient<Database>, clock: () => number) {
  return runMessagesJob({ env: ENV as NodeJS.ProcessEnv, authorization: "Bearer s3cret", getDb: () => db, now: NOW, clock });
}

test("primero envía, luego revisa y encola, y al final vuelve a enviar; suma los dos envíos", async () => {
  const fake = fakeDb((fn, nth) => (fn === "pro_claim_outbox" ? { data: [row(`r${nth}`)], error: null } : undefined));
  const result = await run(fake.db, () => 1_000);

  assert.equal(result.status, 200);
  const body = result.body as { enqueued: Record<string, number>; drained: Record<string, number>; campaignsCompleted: number };
  assert.deepEqual(body.enqueued, { birthdays: 0, inactive: 0, campaigns: 0 });
  assert.equal(body.campaignsCompleted, 0);
  assert.equal(body.drained.claimed, 2);
  assert.equal(body.drained.sent, 2);
  assert.equal(fake.count("rpc:pro_claim_outbox"), 2);
  const firstClaim = fake.log.indexOf("rpc:pro_claim_outbox");
  const lastClaim = fake.log.lastIndexOf("rpc:pro_claim_outbox");
  const firstScan = fake.log.indexOf("from:message_settings");
  assert.ok(firstClaim === 0, "el primer paso es enviar");
  assert.ok(firstScan > firstClaim && firstScan < lastClaim, "la revisión va entre los dos envíos");
  assert.ok(fake.log.lastIndexOf("from:campaigns") > lastClaim, "las campañas se completan después del último envío");
});

test("si al primer envío casi no queda presupuesto de 45 s, se salta el segundo envío", async () => {
  let t = 1_000;
  const fake = fakeDb((fn, nth) => {
    if (fn === "pro_claim_outbox" && nth === 1) t += 43_000; // quedan 2 s
    return undefined;
  });
  const result = await run(fake.db, () => t);
  assert.equal(result.status, 200);
  assert.equal(fake.count("rpc:pro_claim_outbox"), 1);
  assert.deepEqual((result.body as { drained: Record<string, number> }).drained, {
    claimed: 0, sent: 0, failed: 0, retried: 0, skipped: 0, released: 0, errored: 0,
  });
});

test("con presupuesto suficiente (25 s restantes) sí hace el segundo envío", async () => {
  let t = 1_000;
  const fake = fakeDb((fn, nth) => {
    if (fn === "pro_claim_outbox" && nth === 1) t += 20_000;
    return undefined;
  });
  await run(fake.db, () => t);
  assert.equal(fake.count("rpc:pro_claim_outbox"), 2);
});

test("los encoladores comparten un límite de 15 s: pasado el límite los demás no consultan nada", async () => {
  let t = 1_000;
  const fake = fakeDb(
    () => undefined,
    (table, nth) => {
      if (table === "message_settings" && nth === 1) t += 16_000; // la primera consulta (cumpleaños) agota los 15 s
    },
  );
  const result = await run(fake.db, () => t);
  assert.equal(result.status, 200);
  assert.equal(fake.count("from:message_settings"), 1, "inactivos no empieza con el límite vencido");
  assert.equal(fake.count("rpc:pro_claim_outbox"), 2, "quedan 29 s: el segundo envío corre");
});

test("si el primer envío se detiene por un error fatal no revisa a nadie ni vuelve a enviar y responde halted", async () => {
  const fake = fakeDb((fn, nth) => (fn === "pro_claim_outbox" ? { data: [row(`r${nth}`), row(`s${nth}`)], error: null } : undefined));
  const fatalSender = {
    sendTemplate: async () => ({ ok: false as const, kind: "fatal" as const, retryable: false, error: "WhatsApp 401 (code 190)" }),
  };
  const result = await runMessagesJob({
    env: ENV as NodeJS.ProcessEnv,
    authorization: "Bearer s3cret",
    getDb: () => fake.db,
    now: NOW,
    clock: () => 1_000,
    sender: fatalSender,
  });
  assert.equal(result.status, 200);
  const body = result.body as { halted?: boolean; drained: { released: number; halted?: boolean } };
  assert.equal(body.halted, true);
  assert.equal(body.drained.released, 2);
  assert.equal(fake.count("rpc:pro_claim_outbox"), 1, "no hay segundo envío");
  assert.equal(fake.count("from:message_settings"), 0, "no se revisa a nadie");
});
