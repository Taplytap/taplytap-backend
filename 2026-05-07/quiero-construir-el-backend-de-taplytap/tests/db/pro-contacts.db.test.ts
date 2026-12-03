import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { birthdaysToday, contactStats, exportContacts, getContact, listContacts } from "@/lib/pro/contacts-server";
import { createUser, randomWhatsapp, serviceClient } from "./helpers";

const db = serviceClient();
const userIds: string[] = [];
const NOW = new Date("2026-06-15T18:00:00Z"); // 15 de junio en Ciudad de México
const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (n: number) => new Date(NOW.getTime() - n * DAY).toISOString();

let ownerA = "";
let ownerB = "";
let ownerC = "";
const ids: Record<string, string> = {};

async function addContact(businessId: string, name: string, over: Record<string, unknown> = {}): Promise<string> {
  const { data, error } = await db
    .from("contacts")
    .insert({ business_id: businessId, name, whatsapp: randomWhatsapp(), opt_in: true, ...over })
    .select("id")
    .single();
  if (error || !data) throw new Error(`addContact falló: ${error?.message}`);
  return data.id as string;
}

async function createBusiness(ownerId: string, name: string): Promise<{ id: string }> {
  const { data, error } = await db.from("businesses").insert({ owner_user_id: ownerId, name }).select("id").single();
  if (error || !data) throw new Error(`createBusiness falló: ${error?.message}`);
  return data as { id: string };
}

before(async () => {
  ownerA = await createUser(db);
  ownerB = await createUser(db);
  ownerC = await createUser(db);
  userIds.push(ownerA, ownerB, ownerC);
  const a = await createBusiness(ownerA, "Negocio A");
  await createBusiness(ownerB, "Negocio B");
  const c = await createBusiness(ownerC, "Negocio C");

  ids.ana = await addContact(a.id, "Ana Pérez", { visit_count: 1, last_visit_at: daysAgo(1), birthday: "1990-06-15" });
  ids.beto = await addContact(a.id, "Beto Ruiz", { visit_count: 4, last_visit_at: daysAgo(2), birthday: "1985-06-30" });
  ids.cesar = await addContact(a.id, "César 100% _ok", { visit_count: 1, last_visit_at: daysAgo(40), birthday: "1980-12-01", whatsapp: "3312345678" });
  ids.dora = await addContact(a.id, "Dora, (la)", { visit_count: 2, last_visit_at: daysAgo(30) });
  const { error } = await db.from("visit_feedback").insert([
    { business_id: a.id, contact_id: ids.ana, rating: 5, message: "Excelente" },
    { business_id: a.id, contact_id: ids.beto, rating: 3, message: "Regular" },
  ]);
  if (error) throw new Error(error.message);

  for (let i = 0; i < 55; i += 1) {
    await addContact(c.id, `Cliente ${String(i).padStart(2, "0")}`, { last_visit_at: daysAgo(i % 20) });
  }
});

after(async () => {
  for (const id of userIds) await db.auth.admin.deleteUser(id);
});

const names = (rows: { name: string }[]) => rows.map((r) => r.name).sort();

describe("aislamiento entre dueños", () => {
  it("el dueño B no ve filas, ficha, estadísticas ni exportación de A", async () => {
    const list = await listContacts(db, ownerB, { now: NOW });
    assert.deepEqual(list, { rows: [], total: 0, pageSize: 50 });
    assert.equal(await getContact(db, ownerB, ids.ana), null);
    assert.deepEqual(await contactStats(db, ownerB, NOW), { total: 0, inactive: 0, birthdayThisMonth: 0 });
    assert.deepEqual(await exportContacts(db, ownerB, { now: NOW }), []);
    assert.deepEqual(await birthdaysToday(db, ownerB, NOW), []);
  });

  it("un id que no es UUID da null y un dueño sin negocio no ve nada", async () => {
    assert.equal(await getContact(db, ownerA, "no-es-uuid"), null);
    const loner = await createUser(db);
    userIds.push(loner);
    assert.equal((await listContacts(db, loner, {})).total, 0);
    assert.equal(await getContact(db, loner, ids.ana), null);
  });

  it("la ficha del dueño incluye sus comentarios", async () => {
    const detail = await getContact(db, ownerA, ids.ana);
    assert.equal(detail?.contact.name, "Ana Pérez");
    assert.deepEqual(detail?.feedback.map((f) => f.message), ["Excelente"]);
  });
});

describe("búsqueda", () => {
  it("por nombre sin importar mayúsculas y por parte del WhatsApp", async () => {
    assert.deepEqual(names((await listContacts(db, ownerA, { q: "pérez", now: NOW })).rows), ["Ana Pérez"]);
    assert.deepEqual(names((await listContacts(db, ownerA, { q: "1234 56", now: NOW })).rows), ["César 100% _ok"]);
  });

  it("%, _, coma, paréntesis, comillas y barra no rompen ni coinciden con todo", async () => {
    for (const q of ["%", "_", ",", ")", "(", '"', "\\", "a,b)", 'x"y', "%_%", "name.eq.x,or(id.not.is.null)"]) {
      const result = await listContacts(db, ownerA, { q, now: NOW });
      assert.ok(result.total < 4, `q=${q} coincidió con todo`);
    }
    // Sin caracteres usables (solo "*") se ignora la búsqueda y no falla.
    assert.equal((await listContacts(db, ownerA, { q: "*", now: NOW })).total, 4);
    assert.deepEqual(names((await listContacts(db, ownerA, { q: "100%", now: NOW })).rows), ["César 100% _ok"]);
    assert.deepEqual(names((await listContacts(db, ownerA, { q: "% _ok", now: NOW })).rows), ["César 100% _ok"]);
    assert.equal((await listContacts(db, ownerA, { q: "%_ok", now: NOW })).total, 0);
    assert.deepEqual(names((await listContacts(db, ownerA, { q: "Dora, (la)", now: NOW })).rows), ["Dora, (la)"]);
  });

  it("texto vacío o solo espacios se ignora", async () => {
    assert.equal((await listContacts(db, ownerA, { q: "   ", now: NOW })).total, 4);
  });
});

describe("segmentos", () => {
  it("frecuentes, inactivos (30 días) y cumple-mes", async () => {
    assert.deepEqual(names((await listContacts(db, ownerA, { segment: "frecuentes", now: NOW })).rows), ["Beto Ruiz", "Dora, (la)"]);
    assert.deepEqual(names((await listContacts(db, ownerA, { segment: "inactivos", now: NOW })).rows), ["César 100% _ok", "Dora, (la)"]);
    const month = await listContacts(db, ownerA, { segment: "cumple-mes", now: NOW });
    assert.deepEqual(names(month.rows), ["Ana Pérez", "Beto Ruiz"]);
    assert.equal(month.total, 2);
  });

  it("un segmento desconocido es todos, y se combina con la búsqueda", async () => {
    assert.equal((await listContacts(db, ownerA, { segment: "raro", now: NOW })).total, 4);
    assert.deepEqual(names((await listContacts(db, ownerA, { segment: "frecuentes", q: "beto", now: NOW })).rows), ["Beto Ruiz"]);
  });

  it("estadísticas y cumpleaños de hoy", async () => {
    assert.deepEqual(await contactStats(db, ownerA, NOW), { total: 4, inactive: 2, birthdayThisMonth: 2 });
    assert.deepEqual((await birthdaysToday(db, ownerA, NOW)).map((c) => c.name), ["Ana Pérez"]);
  });

  it("la exportación respeta búsqueda y segmento", async () => {
    assert.equal((await exportContacts(db, ownerA, { now: NOW })).length, 4);
    assert.deepEqual(names(await exportContacts(db, ownerA, { segment: "cumple-mes", now: NOW })), ["Ana Pérez", "Beto Ruiz"]);
    assert.deepEqual(names(await exportContacts(db, ownerA, { q: "dora", now: NOW })), ["Dora, (la)"]);
  });
});

describe("paginación", () => {
  it("50 en la primera página y el resto en la segunda, sin repetir", async () => {
    const one = await listContacts(db, ownerC, { page: 1, now: NOW });
    const two = await listContacts(db, ownerC, { page: 2, now: NOW });
    const three = await listContacts(db, ownerC, { page: 3, now: NOW });
    assert.equal(one.total, 55);
    assert.equal(one.rows.length, 50);
    assert.equal(two.rows.length, 5);
    assert.equal(three.rows.length, 0);
    assert.equal(new Set([...one.rows, ...two.rows].map((r) => r.id)).size, 55);
    assert.equal((await exportContacts(db, ownerC, { now: NOW })).length, 55);
  });

  it("una página inválida es la primera", async () => {
    assert.equal((await listContacts(db, ownerC, { page: -3, now: NOW })).rows.length, 50);
    assert.equal((await listContacts(db, ownerC, { page: Number.NaN, now: NOW })).rows.length, 50);
  });
});
