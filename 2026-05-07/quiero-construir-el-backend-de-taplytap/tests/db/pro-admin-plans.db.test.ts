import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { listBusinessesForAdmin, setBusinessPlan } from "@/lib/pro/admin-plans";
import type { Database } from "@/lib/types";
import { createPlate, createUser, randomId, randomWhatsapp, serviceClient } from "./helpers";

const db = serviceClient();
const typed = db as unknown as SupabaseClient<Database>;
const userIds: string[] = [];
const plateCodes: string[] = [];

// 15 mar 2036, 12:00 en Ciudad de México.
const NOW = new Date("2036-03-15T18:00:00Z");

after(async () => {
  // qr_codes.owner_user_id no tiene cascade: las placas se borran antes que a sus dueños.
  if (plateCodes.length > 0) await db.from("qr_codes").delete().in("code", plateCodes);
  for (const id of userIds) await db.auth.admin.deleteUser(id);
});

async function newBusiness(name: string, plan: string | null): Promise<{ id: string; userId: string }> {
  const userId = await createUser(db);
  userIds.push(userId);
  const { data, error } = await db.from("businesses").insert({ owner_user_id: userId, name, plan }).select("id").single();
  assert.equal(error, null, error?.message);
  return { id: data?.id as string, userId };
}

describe("administración de planes", () => {
  it("lista cada negocio con conteos y uso del mes de Ciudad de México", async () => {
    // El listado se ordena por nombre y se corta en 200: un prefijo con "0" los deja al principio.
    const tag = randomId("0");
    const a = await newBusiness(`${tag} Uno`, "intermedio");
    const b = await newBusiness(`${tag} Dos`, null);
    for (let i = 0; i < 3; i += 1) {
      const { error } = await db.from("contacts").insert({ business_id: a.id, name: "Ana", whatsapp: randomWhatsapp(), opt_in: true });
      assert.equal(error, null, error?.message);
    }
    const code = await createPlate(db, a.userId, { mode: "capture" });
    plateCodes.push(code);
    plateCodes.push(await createPlate(db, a.userId)); // en modo reseña: no cuenta como encendida
    await db.from("message_usage").insert({ business_id: a.id, month: "2036-03-01", sent: 37 });
    await db.from("message_usage").insert({ business_id: a.id, month: "2036-02-01", sent: 99 });

    const rows = await listBusinessesForAdmin(typed, NOW);
    const rowA = rows.find((r) => r.id === a.id);
    const rowB = rows.find((r) => r.id === b.id);
    assert.ok(rowA && rowB);
    assert.equal(rowA.plan, "intermedio");
    assert.equal(rowA.contacts, 3);
    assert.equal(rowA.platesOn, 1);
    assert.equal(rowA.sentThisMonth, 37);
    assert.equal(rowA.cap, 400);
    assert.ok(rowA.ownerEmail?.endsWith("@example.test"));
    assert.equal(rowB.plan, null);
    assert.equal(rowB.contacts, 0);
    assert.equal(rowB.platesOn, 0);
    assert.equal(rowB.sentThisMonth, 0);
    assert.equal(rowB.cap, 0);
  });

  it("asigna cada plan, guarda la fecha y permite quitarlo", async () => {
    const b = await newBusiness("Cafe Plan", null);
    for (const plan of ["basico", "intermedio", "pro", null] as const) {
      assert.deepEqual(await setBusinessPlan(typed, b.id, plan, NOW), { ok: true });
      const { data } = await db.from("businesses").select("plan, plan_set_at").eq("id", b.id).single();
      assert.equal(data?.plan, plan);
      assert.equal(new Date(data?.plan_set_at as string).toISOString(), NOW.toISOString());
    }
  });

  it("quitar el plan no borra contactos ni cola", async () => {
    const b = await newBusiness("Cafe Conserva", "pro");
    const { data: contact } = await db.from("contacts").insert({ business_id: b.id, name: "Ana", whatsapp: randomWhatsapp(), opt_in: true }).select("id").single();
    await setBusinessPlan(typed, b.id, null, NOW);
    const { count } = await db.from("contacts").select("id", { count: "exact", head: true }).eq("id", contact?.id as string);
    assert.equal(count, 1);
  });

  it("rechaza un plan inválido y un negocio inexistente", async () => {
    const b = await newBusiness("Cafe Valida", "basico");
    assert.deepEqual(await setBusinessPlan(typed, b.id, "oro" as never, NOW), { ok: false, reason: "invalid_plan" });
    const { data } = await db.from("businesses").select("plan").eq("id", b.id).single();
    assert.equal(data?.plan, "basico");
    assert.deepEqual(await setBusinessPlan(typed, "00000000-0000-4000-8000-000000000000", "pro", NOW), { ok: false, reason: "not_found" });
    assert.deepEqual(await setBusinessPlan(typed, "no-es-uuid", "pro", NOW), { ok: false, reason: "not_found" });
  });
});
