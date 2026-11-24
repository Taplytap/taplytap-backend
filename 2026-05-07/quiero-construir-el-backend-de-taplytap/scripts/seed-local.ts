import { createClient } from "@supabase/supabase-js";

// Datos de prueba para ver la placa encendida en la base LOCAL (nunca en producción).
// Uso: npm run seed:local  (lee .env.test.local). Se puede correr varias veces.

const url = process.env.SUPABASE_TEST_URL ?? "";
const serviceKey = process.env.SUPABASE_TEST_SERVICE_ROLE_KEY ?? "";
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(url)) {
  console.error("SUPABASE_TEST_URL no es local (http://127.0.0.1:… o http://localhost:…); me detengo.");
  process.exit(1);
}
if (!serviceKey) {
  console.error("Falta SUPABASE_TEST_SERVICE_ROLE_KEY. Corre primero: npm run db:start");
  process.exit(1);
}

const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

const OWNER_EMAIL = "dueno@prueba.local";
const OWNER_PASSWORD = "prueba-local-1234";
const REVIEW_URL = "https://search.google.com/local/writereview?placeid=TEST";
const BENEFITS = [
  { kind: "wifi", title: "WiFi gratis", value: "RomaCafe2026", sort_order: 0 },
  { kind: "menu", title: "Menú digital", value: "https://example.com/menu", sort_order: 1 },
  { kind: "cupon", title: "Cortesía en tu próxima visita", value: "ROMA10", sort_order: 2 },
];

function fail(step: string, message: string | undefined): never {
  console.error(`${step} falló: ${message ?? "error desconocido"}`);
  process.exit(1);
}

async function ensureOwner(): Promise<string> {
  for (let page = 1; page < 50; page += 1) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (error) fail("listUsers", error.message);
    const found = data.users.find((user) => user.email === OWNER_EMAIL);
    if (found) {
      const { error: updateError } = await db.auth.admin.updateUserById(found.id, { password: OWNER_PASSWORD, email_confirm: true });
      if (updateError) fail("updateUser", updateError.message);
      return found.id;
    }
    if (data.users.length < 200) break;
  }
  const { data, error } = await db.auth.admin.createUser({ email: OWNER_EMAIL, password: OWNER_PASSWORD, email_confirm: true });
  if (error || !data.user) fail("createUser", error?.message);
  return data.user.id;
}

async function ensureBusiness(ownerId: string): Promise<string> {
  const { data, error } = await db
    .from("businesses")
    .upsert({ owner_user_id: ownerId, name: "Café Roma", giro: "restaurante", google_review_url: REVIEW_URL }, { onConflict: "owner_user_id" })
    .select("id")
    .single();
  if (error || !data) fail("businesses", error?.message);
  return data.id as string;
}

async function ensureBenefits(businessId: string) {
  const { error: deleteError } = await db.from("benefits").delete().eq("business_id", businessId);
  if (deleteError) fail("benefits (limpiar)", deleteError.message);
  const { error } = await db.from("benefits").insert(BENEFITS.map((b) => ({ ...b, business_id: businessId, is_active: true })));
  if (error) fail("benefits", error.message);
}

async function ensurePlate(code: string, fields: Record<string, unknown>) {
  const { error } = await db.from("qr_codes").upsert({ code, status: "active", ...fields }, { onConflict: "code" });
  if (error) fail(`qr_codes ${code}`, error.message);
}

async function main() {
  const ownerId = await ensureOwner();
  const businessId = await ensureBusiness(ownerId);
  await ensureBenefits(businessId);
  await ensurePlate("demo1234", {
    owner_user_id: ownerId,
    business_name: "Café Roma",
    destination_url: REVIEW_URL,
    mode: "capture",
    business_id: businessId,
  });
  await ensurePlate("demo5678", {
    owner_user_id: ownerId,
    business_name: "Café Roma",
    destination_url: "https://example.com/resenas",
    mode: "review",
    business_id: businessId,
  });

  const site = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3110";
  console.log(`Listo. Dueño: ${OWNER_EMAIL}`);
  console.log(`Placa encendida (captura): ${site}/user/demo1234`);
  console.log(`Placa en modo reseña:      ${site}/user/demo5678`);
}

void main();
