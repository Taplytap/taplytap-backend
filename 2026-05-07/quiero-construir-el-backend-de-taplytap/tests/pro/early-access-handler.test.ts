import assert from "node:assert/strict";
import test from "node:test";
import {
  handleEarlyAccess,
  type EarlyAccessDeps,
  type EarlyAccessRow,
} from "@/lib/pro/early-access-handler";

function fakeDeps(over: Partial<EarlyAccessDeps> = {}) {
  const rows: EarlyAccessRow[] = [];
  const deps: EarlyAccessDeps = {
    now: () => new Date("2026-11-22T18:00:00Z"),
    countRecentByIp: async () => 0,
    existsRecentByWhatsapp: async () => false,
    insert: async (row) => {
      rows.push(row);
    },
    ...over,
  };
  return { deps, rows };
}

const good = { businessName: "Café Roma", whatsapp: "3312345678", plan: "intermedio", goal: "inactivos", source: "base" };
const meta = { ipHash: "h1", userAgent: "ua" };

test("guarda un registro válido", async () => {
  const { deps, rows } = fakeDeps();
  assert.deepEqual(await handleEarlyAccess(good, meta, deps), { status: 200, body: { ok: true } });
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0], {
    business_name: "Café Roma",
    whatsapp: "3312345678",
    plate_code: null,
    goal: "inactivos",
    plan: "intermedio",
    source: "base",
    has_plate: true,
    utm: {},
    user_agent: "ua",
    ip_hash: "h1",
  });
});

test("guarda has_plate false para quien aún no tiene placa", async () => {
  const { deps, rows } = fakeDeps();
  await handleEarlyAccess({ ...good, hasPlate: false, plateCode: "yt2hzp9c" }, meta, deps);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].has_plate, false);
  assert.equal(rows[0].plate_code, null);
});

test("inválido responde 400 y no guarda", async () => {
  const { deps, rows } = fakeDeps();
  const r = await handleEarlyAccess({ ...good, whatsapp: "1" }, meta, deps);
  assert.equal(r.status, 400);
  assert.equal(rows.length, 0);
});

test("inválido con campo trampa responde 400", async () => {
  const { deps, rows } = fakeDeps();
  const r = await handleEarlyAccess({ ...good, whatsapp: "1", website: "x" }, meta, deps);
  assert.equal(r.status, 400);
  assert.equal(rows.length, 0);
});

test("campo trampa responde 200 sin guardar", async () => {
  const { deps, rows } = fakeDeps();
  assert.equal((await handleEarlyAccess({ ...good, website: "x" }, meta, deps)).status, 200);
  assert.equal(rows.length, 0);
});

test("más de 5 por IP en una hora responde 429", async () => {
  let since = "";
  const { deps, rows } = fakeDeps({
    countRecentByIp: async (_h, s) => {
      since = s;
      return 6;
    },
  });
  assert.equal((await handleEarlyAccess(good, meta, deps)).status, 429);
  assert.equal(since, "2026-11-22T17:00:00.000Z");
  assert.equal(rows.length, 0);
});

test("5 por IP todavía pasa", async () => {
  const { deps, rows } = fakeDeps({ countRecentByIp: async () => 5 });
  assert.equal((await handleEarlyAccess(good, meta, deps)).status, 200);
  assert.equal(rows.length, 1);
});

test("mismo WhatsApp en 10 minutos no duplica", async () => {
  let since = "";
  const { deps, rows } = fakeDeps({
    existsRecentByWhatsapp: async (_w, s) => {
      since = s;
      return true;
    },
  });
  assert.deepEqual(await handleEarlyAccess(good, meta, deps), { status: 200, body: { ok: true } });
  assert.equal(since, "2026-11-22T17:50:00.000Z");
  assert.equal(rows.length, 0);
});

test("sin IP no consulta el límite", async () => {
  const { deps, rows } = fakeDeps({
    countRecentByIp: async () => {
      throw new Error("no debe llamarse");
    },
  });
  assert.equal((await handleEarlyAccess(good, { ipHash: null, userAgent: null }, deps)).status, 200);
  assert.equal(rows.length, 1);
});
