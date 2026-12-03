import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import {
  getCapturePreview,
  recordVisit,
  registerContact,
  saveFeedback,
} from "@/lib/pro/capture-server";
import { createPlate, createUser, randomWhatsapp, serviceClient, deleteTrackedPlates } from "./helpers";

const db = serviceClient();
const userIds: string[] = [];

async function newUser(): Promise<string> {
  const id = await createUser(db);
  userIds.push(id);
  return id;
}

// Borrar usuarios borra en cascada negocios, beneficios, contactos y feedback.
after(async () => {
  await deleteTrackedPlates(db);
  for (const id of userIds) await db.auth.admin.deleteUser(id);
});

async function setMode(userId: string, code: string, mode: "review" | "capture") {
  const { data, error } = await db.rpc("pro_set_plate_mode", { p_user_id: userId, p_code: code, p_mode: mode });
  assert.equal(error, null);
  return (data as { business_id: string }[])[0].business_id;
}

async function addBenefit(businessId: string, title: string, value: string, extra: Record<string, unknown> = {}) {
  const { error } = await db.from("benefits").insert({ business_id: businessId, kind: "wifi", title, value, ...extra });
  assert.equal(error, null);
}

// Placa en captura con dos beneficios activos (uno inactivo que nunca debe salir).
async function captureShop() {
  const owner = await newUser();
  const code = await createPlate(db, owner);
  const businessId = await setMode(owner, code, "capture");
  await addBenefit(businessId, "Segundo", "valor-segundo", { sort_order: 2 });
  await addBenefit(businessId, "Primero", "valor-primero", { sort_order: 1 });
  await addBenefit(businessId, "Oculto", "valor-oculto", { is_active: false, sort_order: 0 });
  return { owner, code, businessId };
}

const person = (whatsapp = randomWhatsapp()) => ({ name: "Ana Prueba", whatsapp, email: null, birthday: null });

describe("getCapturePreview", () => {
  it("devuelve nombre, giro y beneficios activos sin ningún value", async () => {
    const { code } = await captureShop();
    const preview = await getCapturePreview(db, code);
    assert.ok(preview);
    assert.equal(preview.businessName, "Cafe de Prueba");
    assert.equal(preview.giro, "otro");
    assert.deepEqual(preview.benefits.map((b) => b.title), ["Primero", "Segundo"]);
    const serialized = JSON.stringify(preview);
    assert.ok(!serialized.includes("value"));
    assert.ok(!serialized.includes("valor-"));
  });

  it("null: placa en review, inactiva, desconocida o sin beneficios activos", async () => {
    const owner = await newUser();
    const review = await createPlate(db, owner);
    assert.equal(await getCapturePreview(db, review), null);

    const { code } = await captureShop();
    await db.from("qr_codes").update({ status: "blocked" }).eq("code", code);
    assert.equal(await getCapturePreview(db, code), null);

    assert.equal(await getCapturePreview(db, "noexiste0000"), null);

    const emptyOwner = await newUser();
    const emptyCode = await createPlate(db, emptyOwner);
    await setMode(emptyOwner, emptyCode, "capture");
    assert.equal(await getCapturePreview(db, emptyCode), null);
  });
});

describe("registerContact", () => {
  it("placa en review: not_found", async () => {
    const owner = await newUser();
    const code = await createPlate(db, owner);
    assert.deepEqual(await registerContact(db, code, person()), { ok: false, reason: "not_found" });
  });

  it("captura: devuelve el contacto y solo los beneficios activos, con value y en orden", async () => {
    const { code } = await captureShop();
    const result = await registerContact(db, code, person());
    assert.ok(result.ok);
    assert.match(result.contactId, /^[0-9a-f-]{36}$/);
    assert.deepEqual(
      result.benefits.map((b) => [b.title, b.value]),
      [
        ["Primero", "valor-primero"],
        ["Segundo", "valor-segundo"],
      ],
    );
  });

  it("captura sin beneficios activos: not_found y no crea contacto", async () => {
    const owner = await newUser();
    const code = await createPlate(db, owner);
    const businessId = await setMode(owner, code, "capture");
    const whatsapp = randomWhatsapp();
    assert.deepEqual(await registerContact(db, code, person(whatsapp)), { ok: false, reason: "not_found" });
    const { count } = await db.from("contacts").select("id", { count: "exact", head: true }).eq("business_id", businessId);
    assert.equal(count, 0);
  });

  it("apagar la placa después de la vista previa: not_found", async () => {
    const { owner, code } = await captureShop();
    assert.ok(await getCapturePreview(db, code));
    await setMode(owner, code, "review");
    assert.deepEqual(await registerContact(db, code, person()), { ok: false, reason: "not_found" });
  });
});

describe("recordVisit", () => {
  it("contacto de otro negocio: not_found y sin beneficios", async () => {
    const a = await captureShop();
    const b = await captureShop();
    const registered = await registerContact(db, a.code, person());
    assert.ok(registered.ok);
    const result = await recordVisit(db, b.code, registered.contactId);
    assert.deepEqual(result, { ok: false, reason: "not_found" });
  });

  it("id que no es uuid: not_found sin tocar la base", async () => {
    const { code } = await captureShop();
    assert.deepEqual(await recordVisit(db, code, "no-es-uuid"), { ok: false, reason: "not_found" });
  });

  it("devuelve beneficios con value y enlace de reseña, sin nombre ni datos de contacto", async () => {
    const { code } = await captureShop();
    const registered = await registerContact(db, code, person());
    assert.ok(registered.ok);
    const result = await recordVisit(db, code, registered.contactId);
    assert.ok(result.ok);
    const serialized = JSON.stringify(result);
    const whatsapp = randomWhatsapp();
    const withEmail = await registerContact(db, code, {
      ...person(whatsapp),
      name: "Beatriz Secreta",
      email: "beatriz.secreta@ejemplo.com",
    });
    assert.ok(withEmail.ok);
    const other = await recordVisit(db, code, withEmail.contactId);
    assert.ok(other.ok);
    const otherSerialized = JSON.stringify(other);
    for (const leaked of ["Beatriz", "Secreta", whatsapp, "beatriz.secreta@ejemplo.com"]) {
      assert.ok(!otherSerialized.includes(leaked), `recordVisit filtró ${leaked}`);
    }
    assert.ok(!serialized.includes("Ana Prueba"));
    assert.ok(!("name" in result));
    assert.equal(result.googleReviewUrl, "https://g.page/r/ejemplo/review");
    assert.deepEqual(result.benefits.map((b) => b.value), ["valor-primero", "valor-segundo"]);
  });

  it("cinco visitas seguidas suman como máximo una", async () => {
    const { code } = await captureShop();
    const registered = await registerContact(db, code, person());
    assert.ok(registered.ok);
    const past = new Date(Date.now() - 2 * 3_600_000).toISOString();
    await db.from("contacts").update({ last_visit_at: past }).eq("id", registered.contactId);
    for (let i = 0; i < 5; i += 1) {
      const result = await recordVisit(db, code, registered.contactId);
      assert.ok(result.ok);
    }
    const { data } = await db.from("contacts").select("visit_count").eq("id", registered.contactId).single();
    assert.equal(data?.visit_count, 2);
  });
});

describe("saveFeedback", () => {
  it("guarda con el contacto propio", async () => {
    const { code, businessId } = await captureShop();
    const registered = await registerContact(db, code, person());
    assert.ok(registered.ok);
    const saved = await saveFeedback(db, code, { contactId: registered.contactId, rating: 4, message: "Todo bien" });
    assert.deepEqual(saved, { ok: true });
    const { data } = await db.from("visit_feedback").select("contact_id, rating, message").eq("business_id", businessId);
    assert.deepEqual(data, [{ contact_id: registered.contactId, rating: 4, message: "Todo bien" }]);
  });

  it("contacto de otro negocio o sin contacto: guarda con contact_id null", async () => {
    const a = await captureShop();
    const b = await captureShop();
    const foreign = await registerContact(db, a.code, person());
    assert.ok(foreign.ok);
    assert.deepEqual(await saveFeedback(db, b.code, { contactId: foreign.contactId, rating: 5, message: null }), { ok: true });
    assert.deepEqual(await saveFeedback(db, b.code, { contactId: "basura", rating: 2, message: null }), { ok: true });
    assert.deepEqual(await saveFeedback(db, b.code, { contactId: null, rating: 3, message: null }), { ok: true });
    const { data } = await db.from("visit_feedback").select("contact_id, business_id").eq("business_id", b.businessId);
    assert.equal(data?.length, 3);
    assert.ok((data ?? []).every((row) => row.contact_id === null));
    const none = await db.from("visit_feedback").select("id", { count: "exact", head: true }).eq("business_id", a.businessId);
    assert.equal(none.count, 0);
  });

  it("placa en review: not_found", async () => {
    const owner = await newUser();
    const code = await createPlate(db, owner);
    assert.deepEqual(await saveFeedback(db, code, { contactId: null, rating: 3, message: null }), {
      ok: false,
      reason: "not_found",
    });
  });
});
