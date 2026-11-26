import { test } from "node:test";
import assert from "node:assert/strict";
import { runMessagesJob } from "@/lib/pro/job";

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
  const env = { CRON_SECRET: "s3cret", PRO_CAPTURE_ENABLED: "true", PRO_MESSAGING_MODE: " WhatsApp " };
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
