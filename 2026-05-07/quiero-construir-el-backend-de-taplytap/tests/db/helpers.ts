import { randomBytes } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Las pruebas de base ejercitan el camino con el interruptor global encendido.
process.env.PRO_CAPTURE_ENABLED = "true";

// Solo base LOCAL: las llaves salen de .env.test.local (npm run db:start).
function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Falta ${name}. Corre \`npm run db:start\` y usa \`npm run test:db\`.`);
  }
  return value;
}

// Nunca contra una base remota: la URL debe ser local (misma regla que scripts/seed-local.ts).
function localUrl(): string {
  const url = required("SUPABASE_TEST_URL");
  if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(url)) {
    throw new Error("SUPABASE_TEST_URL no es local (http://127.0.0.1:… o http://localhost:…); me detengo.");
  }
  return url;
}

export function serviceClient(): SupabaseClient {
  return createClient(localUrl(), required("SUPABASE_TEST_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function anonClient(): SupabaseClient {
  return createClient(localUrl(), required("SUPABASE_TEST_ANON_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function randomId(prefix: string): string {
  return `${prefix}${randomBytes(5).toString("hex")}`;
}

export function randomWhatsapp(): string {
  return String(Math.floor(1_000_000_000 + Math.random() * 8_999_999_999));
}

export async function createUser(db: SupabaseClient): Promise<string> {
  const { data, error } = await db.auth.admin.createUser({
    email: `${randomId("t")}@example.test`,
    password: randomBytes(12).toString("hex"),
    email_confirm: true,
  });
  if (error || !data.user) throw new Error(`createUser falló: ${error?.message}`);
  return data.user.id;
}

// Placas creadas en este proceso de pruebas: qr_codes.owner_user_id no tiene cascade, así que hay que
// borrarlas ANTES que a sus dueños o el borrado del usuario falla y deja negocios y cola huérfanos.
const trackedPlateCodes: string[] = [];

export async function deleteTrackedPlates(db: SupabaseClient): Promise<void> {
  const codes = trackedPlateCodes.splice(0);
  if (codes.length === 0) return;
  await db.from("scan_events").delete().in("code", codes);
  await db.from("qr_codes").delete().in("code", codes);
}

export async function createPlate(
  db: SupabaseClient,
  ownerUserId: string,
  overrides: Record<string, unknown> = {},
): Promise<string> {
  const code = randomId("plt");
  const { error } = await db.from("qr_codes").insert({
    code,
    status: "active",
    destination_url: "https://g.page/r/ejemplo/review",
    business_name: "Cafe de Prueba",
    owner_user_id: ownerUserId,
    ...overrides,
  });
  if (error) throw new Error(`createPlate falló: ${error.message}`);
  trackedPlateCodes.push(code);
  return code;
}

// Aísla una prueba del resto de la base: pone plan = null a TODOS los negocios que ya existen (por ejemplo
// los del sembrado local) para que ningún encolador, drenado o tope global los toque, y devuelve la función
// que restaura sus planes. Llamarla ANTES de crear los negocios propios de la prueba y restaurar en `after`.
export async function quietPreexistingBusinesses(db: SupabaseClient): Promise<() => Promise<void>> {
  const { data, error } = await db.from("businesses").select("id, plan").not("plan", "is", null);
  if (error) throw new Error(`quietPreexistingBusinesses falló: ${error.message}`);
  const previous = (data ?? []) as { id: string; plan: string }[];
  const ids = previous.map((row) => row.id);
  const startedAt = new Date().toISOString();
  if (ids.length > 0) {
    const { error: updateError } = await db.from("businesses").update({ plan: null }).in("id", ids);
    if (updateError) throw new Error(`quietPreexistingBusinesses falló: ${updateError.message}`);
  }
  return async () => {
    // Red de seguridad: lo que se haya encolado en esos negocios mientras estaban silenciados se borra.
    if (ids.length > 0) {
      await db.from("outbox_messages").delete().in("business_id", ids).gte("created_at", startedAt);
      await db.from("campaigns").delete().in("business_id", ids).gte("created_at", startedAt);
    }
    for (const row of previous) {
      await db.from("businesses").update({ plan: row.plan }).eq("id", row.id);
    }
  };
}
