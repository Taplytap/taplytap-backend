import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { anonClient, createPlate, createUser, randomWhatsapp, serviceClient, deleteTrackedPlates } from "./helpers";

const db = serviceClient();
const userIds: string[] = [];

async function newUser(): Promise<string> {
  const id = await createUser(db);
  userIds.push(id);
  return id;
}

async function rpcRows<T>(client: SupabaseClient, fn: string, args: Record<string, unknown>): Promise<T[]> {
  const { data, error } = await client.rpc(fn, args);
  assert.equal(error, null, `${fn}: ${error?.message}`);
  return (data ?? []) as T[];
}

type ModeRow = { code: string; mode: string; business_id: string };
type ContactRow = { contact_id: string; business_id: string; is_new: boolean };
type VisitRow = { visit_count: number; counted: boolean };

const setMode = (userId: string, code: string, mode: string) =>
  rpcRows<ModeRow>(db, "pro_set_plate_mode", { p_user_id: userId, p_code: code, p_mode: mode });
const register = (code: string, whatsapp: string, name = "Ana Prueba", email: string | null = null) =>
  rpcRows<ContactRow>(db, "pro_register_contact", {
    p_code: code,
    p_name: name,
    p_whatsapp: whatsapp,
    p_email: email,
    p_birthday: null,
  });
const visit = (code: string, contactId: string) =>
  rpcRows<VisitRow>(db, "pro_record_visit", { p_code: code, p_contact_id: contactId });

// Borrar usuarios borra en cascada negocios, beneficios, contactos y feedback.
after(async () => {
  await deleteTrackedPlates(db);
  for (const id of userIds) await db.auth.admin.deleteUser(id);
});

describe("pro_set_plate_mode", () => {
  it("otro usuario: sin filas y sin cambios", async () => {
    const owner = await newUser();
    const stranger = await newUser();
    const code = await createPlate(db, owner);
    assert.equal((await setMode(stranger, code, "capture")).length, 0);
    const { data } = await db.from("qr_codes").select("mode, business_id").eq("code", code).single();
    assert.equal(data?.mode, "review");
    assert.equal(data?.business_id, null);
  });

  it("placa no activa: sin filas", async () => {
    const owner = await newUser();
    const code = await createPlate(db, owner, { status: "blocked" });
    assert.equal((await setMode(owner, code, "capture")).length, 0);
  });

  it("dueño: crea el negocio y deja capture; dos veces no duplica", async () => {
    const owner = await newUser();
    const code = await createPlate(db, owner);
    const first = await setMode(owner, code, "capture");
    assert.equal(first.length, 1);
    assert.equal(first[0].mode, "capture");
    assert.ok(first[0].business_id);
    const second = await setMode(owner, code, "capture");
    assert.equal(second[0].business_id, first[0].business_id);
    const { data } = await db.from("businesses").select("id, name, google_review_url").eq("owner_user_id", owner);
    assert.equal(data?.length, 1);
    assert.equal(data?.[0].name, "Cafe de Prueba");
    assert.equal(data?.[0].google_review_url, "https://g.page/r/ejemplo/review");
  });

  it("volver a review solo cambia el modo", async () => {
    const owner = await newUser();
    const code = await createPlate(db, owner);
    const on = await setMode(owner, code, "capture");
    const off = await setMode(owner, code, "review");
    assert.equal(off[0].mode, "review");
    assert.equal(off[0].business_id, on[0].business_id);
  });
});

describe("pro_register_contact", () => {
  it("placa en review: sin filas", async () => {
    const owner = await newUser();
    const code = await createPlate(db, owner);
    assert.equal((await register(code, randomWhatsapp())).length, 0);
  });

  it("capture: nuevo, y el mismo WhatsApp devuelve el mismo contacto", async () => {
    const owner = await newUser();
    const code = await createPlate(db, owner);
    await setMode(owner, code, "capture");
    const whatsapp = randomWhatsapp();
    const first = await register(code, whatsapp);
    assert.equal(first.length, 1);
    assert.equal(first[0].is_new, true);
    const again = await register(code, whatsapp, "Ana Renombrada");
    assert.equal(again[0].contact_id, first[0].contact_id);
    assert.equal(again[0].is_new, false);
    const { data } = await db.from("contacts").select("name, opt_in, visit_count").eq("id", first[0].contact_id).single();
    assert.equal(data?.name, "Ana Prueba");
    assert.equal(data?.opt_in, true);
    assert.equal(data?.visit_count, 1);
  });

  it("re-registrar con otro nombre o correo no pisa lo guardado; rellena un correo vacío", async () => {
    const owner = await newUser();
    const code = await createPlate(db, owner);
    await setMode(owner, code, "capture");
    const whatsapp = randomWhatsapp();
    const [{ contact_id }] = await register(code, whatsapp, "Ana Prueba");
    const past = new Date(Date.now() - 3_600_000).toISOString();
    await db.from("contacts").update({ last_visit_at: past }).eq("id", contact_id);

    await register(code, whatsapp, "Intruso Nuevo", "nuevo@example.test");
    const filled = await db
      .from("contacts")
      .select("name, email, opt_in, opt_in_at, last_visit_at")
      .eq("id", contact_id)
      .single();
    assert.equal(filled.data?.name, "Ana Prueba");
    assert.equal(filled.data?.email, "nuevo@example.test");
    assert.equal(filled.data?.opt_in, true);
    assert.ok(new Date(filled.data?.last_visit_at ?? 0).getTime() > new Date(past).getTime());

    await register(code, whatsapp, "Otro Nombre", "otro@example.test");
    const kept = await db.from("contacts").select("name, email, opt_in_at").eq("id", contact_id).single();
    assert.equal(kept.data?.name, "Ana Prueba");
    assert.equal(kept.data?.email, "nuevo@example.test");
    assert.equal(kept.data?.opt_in_at, filled.data?.opt_in_at);
  });

  it("diez llamadas en paralelo con el mismo WhatsApp: un solo renglón", async () => {
    const owner = await newUser();
    const code = await createPlate(db, owner);
    const [{ business_id }] = await setMode(owner, code, "capture");
    const whatsapp = randomWhatsapp();
    const results = await Promise.all(Array.from({ length: 10 }, () => register(code, whatsapp)));
    assert.equal(new Set(results.map((r) => r[0].contact_id)).size, 1);
    assert.equal(results.filter((r) => r[0].is_new).length, 1);
    const { count } = await db
      .from("contacts")
      .select("id", { count: "exact", head: true })
      .eq("business_id", business_id)
      .eq("whatsapp", whatsapp);
    assert.equal(count, 1);
  });
});

describe("pro_record_visit", () => {
  it("cuenta una vez por hora", async () => {
    const owner = await newUser();
    const code = await createPlate(db, owner);
    await setMode(owner, code, "capture");
    const [{ contact_id }] = await register(code, randomWhatsapp());
    // Recién registrado: la visita de hoy ya cuenta, no suma otra.
    assert.equal((await visit(code, contact_id))[0].counted, false);
    const past = new Date(Date.now() - 2 * 3_600_000).toISOString();
    await db.from("contacts").update({ last_visit_at: past }).eq("id", contact_id);
    const first = await visit(code, contact_id);
    assert.deepEqual(first[0], { visit_count: 2, counted: true });
    const second = await visit(code, contact_id);
    assert.deepEqual(second[0], { visit_count: 2, counted: false });
  });

  it("contacto de otro negocio: sin filas", async () => {
    const ownerA = await newUser();
    const ownerB = await newUser();
    const codeA = await createPlate(db, ownerA);
    const codeB = await createPlate(db, ownerB);
    await setMode(ownerA, codeA, "capture");
    await setMode(ownerB, codeB, "capture");
    const [{ contact_id }] = await register(codeA, randomWhatsapp());
    assert.equal((await visit(codeB, contact_id)).length, 0);
  });

  it("placa en review: sin filas", async () => {
    const owner = await newUser();
    const code = await createPlate(db, owner);
    await setMode(owner, code, "capture");
    const [{ contact_id }] = await register(code, randomWhatsapp());
    await setMode(owner, code, "review");
    assert.equal((await visit(code, contact_id)).length, 0);
  });
});

describe("permisos", () => {
  it("anon no ve contacts ni benefits aunque existan filas", async () => {
    const owner = await newUser();
    const code = await createPlate(db, owner);
    const [{ business_id }] = await setMode(owner, code, "capture");
    await register(code, randomWhatsapp());
    const { error } = await db
      .from("benefits")
      .insert({ business_id, kind: "wifi", title: "WiFi", value: "clave-secreta" });
    assert.equal(error, null);

    const anon = anonClient();
    for (const table of ["contacts", "benefits", "businesses", "visit_feedback"]) {
      const res = await anon.from(table).select("*");
      assert.ok(res.error !== null || (res.data ?? []).length === 0, `anon leyó ${table}`);
    }
    const insert = await anon
      .from("contacts")
      .insert({ business_id, name: "Intruso", whatsapp: randomWhatsapp(), opt_in: true });
    assert.notEqual(insert.error, null);
  });

  it("anon no puede ejecutar las funciones", async () => {
    const anon = anonClient();
    const { error } = await anon.rpc("pro_record_visit", {
      p_code: "nope0000",
      p_contact_id: "00000000-0000-0000-0000-000000000000",
    });
    assert.notEqual(error, null);
  });
});
