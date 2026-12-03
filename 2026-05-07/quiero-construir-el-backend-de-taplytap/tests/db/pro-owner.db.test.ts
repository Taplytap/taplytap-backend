import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import {
  createBenefit,
  deleteBenefit,
  getOwnerBusiness,
  listBenefits,
  setPlateMode,
  updateBenefit,
  updateOwnerBusiness,
} from "@/lib/pro/owner";
import { createPlate, createUser, serviceClient, deleteTrackedPlates } from "./helpers";

const db = serviceClient();
const userIds: string[] = [];

async function newUser(): Promise<string> {
  const id = await createUser(db);
  userIds.push(id);
  return id;
}

const benefit = (title = "WiFi gratis") => ({ kind: "wifi" as const, title, value: "clave-123", isActive: true });

// Borrar usuarios borra en cascada negocios y beneficios.
after(async () => {
  await deleteTrackedPlates(db);
  for (const id of userIds) await db.auth.admin.deleteUser(id);
});

describe("negocio del dueño", () => {
  it("sin negocio todavía: null", async () => {
    const owner = await newUser();
    assert.equal(await getOwnerBusiness(db, owner), null);
  });

  it("otro dueño no lee ni modifica el negocio ajeno", async () => {
    const a = await newUser();
    const b = await newUser();
    const created = await createBenefit(db, a, benefit());
    assert.equal(created.ok, true);
    const businessA = await getOwnerBusiness(db, a);
    assert.ok(businessA);
    assert.equal(await getOwnerBusiness(db, b), null);

    const patched = await updateOwnerBusiness(db, b, { name: "Hackeado" });
    assert.equal(patched.ok, false);
    const after = await getOwnerBusiness(db, a);
    assert.equal(after?.name, businessA.name);
  });

  it("el dueño actualiza nombre, giro y enlace", async () => {
    const a = await newUser();
    await createBenefit(db, a, benefit());
    const result = await updateOwnerBusiness(db, a, {
      name: "Café Luna",
      giro: "restaurante",
      googleReviewUrl: "https://g.page/r/luna/review",
    });
    assert.equal(result.ok, true);
    const business = await getOwnerBusiness(db, a);
    assert.equal(business?.name, "Café Luna");
    assert.equal(business?.giro, "restaurante");
    assert.equal(business?.google_review_url, "https://g.page/r/luna/review");
    const cleared = await updateOwnerBusiness(db, a, { googleReviewUrl: null });
    assert.equal(cleared.ok, true);
    assert.equal((await getOwnerBusiness(db, a))?.google_review_url, null);
  });
});

describe("beneficios del dueño", () => {
  it("crear antes de encender crea el negocio con el nombre de la placa", async () => {
    const a = await newUser();
    await createPlate(db, a, { business_name: "Tacos Lupe" });
    const created = await createBenefit(db, a, benefit());
    assert.equal(created.ok, true);
    assert.equal((await getOwnerBusiness(db, a))?.name, "Tacos Lupe");
  });

  it("sin placa el negocio se llama Mi negocio", async () => {
    const a = await newUser();
    await createBenefit(db, a, benefit());
    assert.equal((await getOwnerBusiness(db, a))?.name, "Mi negocio");
  });

  it("la lista solo trae los beneficios propios", async () => {
    const a = await newUser();
    const b = await newUser();
    await createBenefit(db, a, benefit("De A"));
    await createBenefit(db, b, benefit("De B"));
    const listA = await listBenefits(db, a);
    assert.deepEqual(listA.map((x) => x.title), ["De A"]);
    assert.deepEqual((await listBenefits(db, await newUser())), []);
  });

  it("máximo 6 por negocio", async () => {
    const a = await newUser();
    for (let i = 0; i < 6; i += 1) {
      const result = await createBenefit(db, a, benefit(`Beneficio ${i}`));
      assert.equal(result.ok, true);
    }
    const seventh = await createBenefit(db, a, benefit("Séptimo"));
    assert.deepEqual(seventh, { ok: false, reason: "limit" });
    assert.equal((await listBenefits(db, a)).length, 6);
  });

  it("10 altas en paralelo: exactamente 6 entran, 6 sort_order distintos y un solo negocio", async () => {
    const a = await newUser();
    const results = await Promise.all(
      Array.from({ length: 10 }, (_, i) => createBenefit(db, a, benefit(`Paralelo ${i}`))),
    );
    assert.equal(results.filter((r) => r.ok).length, 6);
    assert.equal(results.filter((r) => !r.ok && r.reason === "limit").length, 4);
    const rows = await listBenefits(db, a);
    assert.equal(rows.length, 6);
    assert.equal(new Set(rows.map((r) => r.sort_order)).size, 6);
    const { count } = await db.from("businesses").select("id", { count: "exact", head: true }).eq("owner_user_id", a);
    assert.equal(count, 1);
  });

  it("al crear el negocio copia el enlace https de la placa como enlace de reseñas", async () => {
    const a = await newUser();
    await createPlate(db, a, { destination_url: "https://g.page/r/tacos/review" });
    await createBenefit(db, a, benefit());
    assert.equal((await getOwnerBusiness(db, a))?.google_review_url, "https://g.page/r/tacos/review");
  });

  it("otro dueño no puede editar ni borrar un beneficio ajeno", async () => {
    const a = await newUser();
    const b = await newUser();
    await createBenefit(db, b, benefit("De B"));
    const created = await createBenefit(db, a, benefit("De A"));
    assert.ok(created.ok);
    const id = created.benefit.id;

    const edited = await updateBenefit(db, b, id, { ...benefit("Robado") });
    assert.deepEqual(edited, { ok: false, reason: "not_found" });
    const removed = await deleteBenefit(db, b, id);
    assert.deepEqual(removed, { ok: false, reason: "not_found" });
    const listA = await listBenefits(db, a);
    assert.equal(listA.length, 1);
    assert.equal(listA[0].title, "De A");
  });

  it("el dueño edita y borra el suyo", async () => {
    const a = await newUser();
    const created = await createBenefit(db, a, benefit("Uno"));
    assert.ok(created.ok);
    const edited = await updateBenefit(db, a, created.benefit.id, {
      kind: "cupon",
      title: "Dos",
      value: "10%",
      isActive: false,
    });
    assert.ok(edited.ok);
    const [row] = await listBenefits(db, a);
    assert.equal(row.title, "Dos");
    assert.equal(row.is_active, false);
    assert.deepEqual(await deleteBenefit(db, a, created.benefit.id), { ok: true });
    assert.equal((await listBenefits(db, a)).length, 0);
  });
});

describe("encender y apagar la placa", () => {
  it("otro dueño no puede cambiar el modo de una placa ajena", async () => {
    const a = await newUser();
    const b = await newUser();
    const code = await createPlate(db, a);
    await createBenefit(db, a, benefit());
    await createBenefit(db, b, benefit());
    const result = await setPlateMode(db, b, code, "capture");
    assert.deepEqual(result, { ok: false, reason: "not_found" });
    const { data } = await db.from("qr_codes").select("mode, business_id").eq("code", code).single();
    assert.equal(data?.mode, "review");
    assert.equal(data?.business_id, null);
  });

  it("placa inactiva: no encontrada", async () => {
    const a = await newUser();
    const code = await createPlate(db, a, { status: "blocked" });
    await createBenefit(db, a, benefit());
    assert.deepEqual(await setPlateMode(db, a, code, "capture"), { ok: false, reason: "not_found" });
  });

  it("encender sin beneficio activo se rechaza", async () => {
    const a = await newUser();
    const code = await createPlate(db, a);
    assert.deepEqual(await setPlateMode(db, a, code, "capture"), { ok: false, reason: "no_benefits" });

    const created = await createBenefit(db, a, { ...benefit(), isActive: false });
    assert.ok(created.ok);
    assert.deepEqual(await setPlateMode(db, a, code, "capture"), { ok: false, reason: "no_benefits" });
    const { data } = await db.from("qr_codes").select("mode").eq("code", code).single();
    assert.equal(data?.mode, "review");
  });

  it("encender con un beneficio activo funciona y enlaza el negocio; apagar vuelve a review", async () => {
    const a = await newUser();
    const code = await createPlate(db, a);
    await createBenefit(db, a, benefit());
    const on = await setPlateMode(db, a, code, "capture");
    assert.deepEqual(on, { ok: true, mode: "capture" });
    const business = await getOwnerBusiness(db, a);
    assert.ok(business);
    const { data: plate } = await db.from("qr_codes").select("mode, business_id").eq("code", code).single();
    assert.equal(plate?.mode, "capture");
    assert.equal(plate?.business_id, business.id);

    const off = await setPlateMode(db, a, code, "review");
    assert.deepEqual(off, { ok: true, mode: "review" });
    const { data: after } = await db.from("qr_codes").select("mode").eq("code", code).single();
    assert.equal(after?.mode, "review");
  });

  it("apagar no exige beneficios", async () => {
    const a = await newUser();
    const code = await createPlate(db, a);
    assert.deepEqual(await setPlateMode(db, a, code, "review"), { ok: true, mode: "review" });
  });
});
