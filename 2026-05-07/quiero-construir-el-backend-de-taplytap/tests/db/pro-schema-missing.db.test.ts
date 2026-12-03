import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { listBusinessesForAdmin, setBusinessPlan } from "@/lib/pro/admin-plans";
import { cancelCampaign, createCampaign, getMessagingOverview, listCampaigns, updateSettings } from "@/lib/pro/messages-owner";
import { isMissingSchemaError } from "@/lib/pro/schema-guard";
import type { Database } from "@/lib/types";
import { createUser, randomWhatsapp, serviceClient } from "./helpers";

// Simula una base a la que todavía no se le aplicaron las migraciones de mensajes: las tablas indicadas
// responden con el error que daría PostgREST/Postgres. Todo lo demás va a la base local real.
const db = serviceClient();
const typed = db as unknown as SupabaseClient<Database>;
const userIds: string[] = [];
const NOW = new Date("2037-03-15T18:00:00Z");

after(async () => {
  for (const id of userIds) await db.auth.admin.deleteUser(id);
});

function breakTables(tables: string[], code: string): SupabaseClient<Database> {
  const failure = { data: null, count: null, error: { code, message: "relation does not exist" } };
  const chain = (): unknown =>
    new Proxy(() => undefined, {
      get(_target, prop) {
        if (prop === "then") return (resolve: (value: unknown) => void) => resolve(failure);
        return () => chain();
      },
    });
  return new Proxy(typed, {
    get(target, prop) {
      if (prop === "from") {
        return (table: string) => (tables.includes(table) ? chain() : (target.from as unknown as (t: string) => unknown).call(target, table));
      }
      const value = Reflect.get(target, prop);
      return typeof value === "function" ? value.bind(target) : value;
    },
  }) as SupabaseClient<Database>;
}

async function owner(): Promise<{ userId: string; businessId: string }> {
  const userId = await createUser(db);
  userIds.push(userId);
  const { data, error } = await db.from("businesses").insert({ owner_user_id: userId, name: "Cafe Sol", plan: "pro" }).select("id").single();
  assert.equal(error, null, error?.message);
  const businessId = data?.id as string;
  await db.from("contacts").insert({ business_id: businessId, name: "Ana", whatsapp: randomWhatsapp(), opt_in: true });
  return { userId, businessId };
}

const MESSAGING_TABLES = ["message_settings", "message_usage", "campaigns"];

describe("sin las migraciones de mensajes", () => {
  it("getMessagingOverview y listCampaigns lanzan un error reconocible como esquema faltante", async () => {
    const o = await owner();
    for (const code of ["42P01", "PGRST205"]) {
      const broken = breakTables(MESSAGING_TABLES, code);
      await assert.rejects(getMessagingOverview(broken, o.userId, NOW), (error) => isMissingSchemaError(error));
      await assert.rejects(listCampaigns(broken, o.userId), (error) => isMissingSchemaError(error));
    }
  });

  it("otro error de base NO se confunde con esquema faltante", async () => {
    const o = await owner();
    await assert.rejects(getMessagingOverview(breakTables(MESSAGING_TABLES, "XX000"), o.userId, NOW), (error) => !isMissingSchemaError(error));
  });

  it("updateSettings, createCampaign y cancelCampaign responden unavailable (no error)", async () => {
    const o = await owner();
    const broken = breakTables(MESSAGING_TABLES, "42P01");
    assert.deepEqual(await updateSettings(broken, o.userId, { welcomeOn: true }), { ok: false, reason: "unavailable" });
    assert.deepEqual(
      await createCampaign(broken, o.userId, { segment: "todos", text: "Hoy 2x1.", scheduledFor: null }, NOW, "log"),
      { ok: false, reason: "unavailable" },
    );
    assert.deepEqual(await cancelCampaign(broken, o.userId, "00000000-0000-4000-8000-000000000000"), { ok: false, reason: "unavailable" });
    // Con un código de base distinto sigue siendo un error normal.
    const other = breakTables(MESSAGING_TABLES, "XX000");
    assert.deepEqual(await updateSettings(other, o.userId, { welcomeOn: true }), { ok: false, reason: "error" });
  });

  it("listBusinessesForAdmin y setBusinessPlan lanzan un error reconocible cuando falta la columna del plan", async () => {
    const o = await owner();
    const broken = breakTables(["businesses"], "42703");
    await assert.rejects(listBusinessesForAdmin(broken, NOW), (error) => isMissingSchemaError(error));
    await assert.rejects(setBusinessPlan(broken, o.businessId, "pro", NOW), (error) => isMissingSchemaError(error));
    await assert.rejects(listBusinessesForAdmin(breakTables(["businesses"], "XX000"), NOW), (error) => !isMissingSchemaError(error));
  });
});
