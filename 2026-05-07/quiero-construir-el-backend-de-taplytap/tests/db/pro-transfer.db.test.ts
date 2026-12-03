import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import { getCapturePreview } from "@/lib/pro/capture-server";
import { createPlate, createUser, randomWhatsapp, serviceClient, deleteTrackedPlates } from "./helpers";

const db = serviceClient();
const userIds: string[] = [];

async function newUser(): Promise<string> {
  const id = await createUser(db);
  userIds.push(id);
  return id;
}

// Negocio con un beneficio activo para el dueño dado.
async function businessWithBenefit(owner: string, name: string): Promise<string> {
  const { data, error } = await db.from("businesses").insert({ owner_user_id: owner, name }).select("id").single();
  assert.equal(error, null, `businesses: ${error?.message}`);
  const { error: benefitError } = await db
    .from("benefits")
    .insert({ business_id: data?.id, kind: "wifi", title: "WiFi", value: "clave-secreta", is_active: true });
  assert.equal(benefitError, null, `benefits: ${benefitError?.message}`);
  return data?.id as string;
}

async function capturePlate(owner: string): Promise<{ code: string; businessId: string }> {
  const businessId = await businessWithBenefit(owner, "Cafe Transferido");
  const code = await createPlate(db, owner, { mode: "capture", business_id: businessId });
  return { code, businessId };
}

after(async () => {
  await deleteTrackedPlates(db);
  for (const id of userIds) await db.auth.admin.deleteUser(id);
});

describe("placa que cambia de dueño", () => {
  it("al pasar a otro usuario vuelve a reseña y se desvincula del negocio", async () => {
    const oldOwner = await newUser();
    const newOwner = await newUser();
    const { code } = await capturePlate(oldOwner);
    const { error } = await db.from("qr_codes").update({ owner_user_id: newOwner }).eq("code", code);
    assert.equal(error, null);
    const { data } = await db.from("qr_codes").select("mode, business_id, owner_user_id").eq("code", code).single();
    assert.equal(data?.owner_user_id, newOwner);
    assert.equal(data?.mode, "review");
    assert.equal(data?.business_id, null);
    assert.equal(await getCapturePreview(db, code), null);
  });

  it("al quedar sin dueño vuelve a reseña y se desvincula del negocio", async () => {
    const oldOwner = await newUser();
    const { code } = await capturePlate(oldOwner);
    const { error } = await db.from("qr_codes").update({ owner_user_id: null }).eq("code", code);
    assert.equal(error, null);
    const { data } = await db.from("qr_codes").select("mode, business_id").eq("code", code).single();
    assert.equal(data?.mode, "review");
    assert.equal(data?.business_id, null);
  });

  it("un cambio que no toca al dueño conserva el modo captura", async () => {
    const owner = await newUser();
    const { code, businessId } = await capturePlate(owner);
    const { error } = await db.from("qr_codes").update({ business_name: "Otro nombre" }).eq("code", code);
    assert.equal(error, null);
    const { data } = await db.from("qr_codes").select("mode, business_id").eq("code", code).single();
    assert.equal(data?.mode, "capture");
    assert.equal(data?.business_id, businessId);
  });
});

describe("placa en captura con un negocio que no es de su dueño actual", () => {
  it("sin vista previa y sin filas en registrar ni visitar", async () => {
    const plateOwner = await newUser();
    const otherOwner = await newUser();
    const foreignBusiness = await businessWithBenefit(otherOwner, "Negocio Ajeno");
    const code = await createPlate(db, plateOwner, { mode: "capture", business_id: foreignBusiness });

    assert.equal(await getCapturePreview(db, code), null);

    const register = await db.rpc("pro_register_contact", {
      p_code: code,
      p_name: "Ana Prueba",
      p_whatsapp: randomWhatsapp(),
      p_email: null,
      p_birthday: null,
    });
    assert.equal(register.error, null);
    assert.equal((register.data ?? []).length, 0);

    // Un contacto real del negocio ajeno tampoco se puede visitar desde esta placa.
    const { data: contact } = await db
      .from("contacts")
      .insert({ business_id: foreignBusiness, name: "Beto Ajeno", whatsapp: randomWhatsapp(), opt_in: true })
      .select("id")
      .single();
    const visit = await db.rpc("pro_record_visit", { p_code: code, p_contact_id: contact?.id });
    assert.equal(visit.error, null);
    assert.equal((visit.data ?? []).length, 0);

    const { count } = await db
      .from("contacts")
      .select("id", { count: "exact", head: true })
      .eq("business_id", foreignBusiness);
    assert.equal(count, 1);
  });
});
