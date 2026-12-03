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
const ADMIN_EMAIL = "admin@prueba.local";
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

async function ensureUser(email: string): Promise<string> {
  for (let page = 1; page < 50; page += 1) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (error) fail("listUsers", error.message);
    const found = data.users.find((user) => user.email === email);
    if (found) {
      const { error: updateError } = await db.auth.admin.updateUserById(found.id, { password: OWNER_PASSWORD, email_confirm: true });
      if (updateError) fail("updateUser", updateError.message);
      return found.id;
    }
    if (data.users.length < 200) break;
  }
  const { data, error } = await db.auth.admin.createUser({ email, password: OWNER_PASSWORD, email_confirm: true });
  if (error || !data.user) fail("createUser", error?.message);
  return data.user.id;
}

const ensureOwner = () => ensureUser(OWNER_EMAIL);

async function ensureBusiness(ownerId: string): Promise<string> {
  const { data, error } = await db
    .from("businesses")
    .upsert(
      { owner_user_id: ownerId, name: "Café Roma", giro: "restaurante", google_review_url: REVIEW_URL, plan: "intermedio" },
      { onConflict: "owner_user_id" },
    )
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

const FIRST_NAMES = ["Ana", "Luis", "María", "Carlos", "Sofía", "Jorge", "Valeria", "Diego", "Fernanda", "Ricardo", "Paola", "Andrés", "Daniela", "Miguel", "Lucía", "Héctor", "Camila", "Rodrigo", "Ximena", "Emilio"];
const LAST_NAMES = ["Pérez", "García", "Hernández", "López", "Martínez", "Ramírez", "Torres", "Flores", "Núñez", "Ortega", "Castillo", "Vega"];
const DAY_MS = 24 * 60 * 60 * 1000;

// Fecha de hoy en Ciudad de México como [año, mes, día].
function mexicoToday(): [number, number, number] {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const pick = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return [pick("year"), pick("month"), pick("day")];
}

// Unos 60 clientes con visitas variadas; borra y vuelve a crear los del negocio de prueba.
async function ensureContacts(businessId: string) {
  const { error: feedbackError } = await db.from("visit_feedback").delete().eq("business_id", businessId);
  if (feedbackError) fail("visit_feedback (limpiar)", feedbackError.message);
  const { error: deleteError } = await db.from("contacts").delete().eq("business_id", businessId);
  if (deleteError) fail("contacts (limpiar)", deleteError.message);

  const [, month, day] = mexicoToday();
  const pad = (n: number) => String(n).padStart(2, "0");
  const now = Date.now();
  const rows = Array.from({ length: 60 }, (_, i) => {
    const visits = i % 5 === 0 ? 1 : (i % 7) + 1;
    const lastDaysAgo = i % 4 === 0 ? 31 + (i % 50) : i % 25;
    let birthday: string | null = null;
    if (i === 3) birthday = `1992-${pad(month)}-${pad(day)}`; // hoy
    else if (i % 6 === 1) birthday = `${1975 + (i % 25)}-${pad(month)}-${pad(((i * 3) % 28) + 1)}`; // este mes
    else if (i % 5 === 2) birthday = `${1975 + (i % 25)}-${pad(((i + month) % 12) + 1)}-${pad(((i * 5) % 28) + 1)}`;
    return {
      business_id: businessId,
      name: `${FIRST_NAMES[i % FIRST_NAMES.length]} ${LAST_NAMES[(i * 3) % LAST_NAMES.length]}`,
      whatsapp: `33${String(12340000 + i * 137).padStart(8, "0")}`,
      email: i % 3 === 0 ? `cliente${i}@ejemplo.test` : null,
      birthday,
      opt_in: i % 8 !== 0,
      opt_in_at: new Date(now - (lastDaysAgo + 20) * DAY_MS).toISOString(),
      visit_count: visits,
      created_at: new Date(now - (lastDaysAgo + visits * 9 + 10) * DAY_MS).toISOString(),
      last_visit_at: new Date(now - lastDaysAgo * DAY_MS).toISOString(),
    };
  });
  const { data, error } = await db.from("contacts").insert(rows).select("id, name");
  if (error || !data) fail("contacts", error?.message);
  const withFeedback = data.filter((_, i) => i === 5 || i === 20);
  if (withFeedback.length === 2) {
    const { error: insertError } = await db.from("visit_feedback").insert([
      { business_id: businessId, contact_id: withFeedback[0].id, rating: 2, message: "Tardaron mucho en traer la cuenta." },
      { business_id: businessId, contact_id: withFeedback[1].id, rating: 4, message: "Todo muy rico, solo faltó más variedad de postres." },
    ]);
    if (insertError) fail("visit_feedback", insertError.message);
  }
}

// Mensajes: solo el de cumpleaños encendido y una campaña ya enviada el mes pasado (no gasta el
// cupo de este mes). Borra las campañas del negocio y la vuelve a crear.
async function ensureMessages(businessId: string) {
  const { error: settingsError } = await db
    .from("message_settings")
    .upsert({ business_id: businessId, welcome_on: false, birthday_on: true, inactive_on: false }, { onConflict: "business_id" });
  if (settingsError) fail("message_settings", settingsError.message);
  const { error: deleteError } = await db.from("campaigns").delete().eq("business_id", businessId);
  if (deleteError) fail("campaigns (limpiar)", deleteError.message);
  const sentAt = new Date(Date.now() - 40 * DAY_MS).toISOString();
  const { error } = await db.from("campaigns").insert({
    business_id: businessId,
    segment: "todos",
    text: "Este fin de semana, postre gratis con tu café.",
    status: "sent",
    scheduled_for: sentAt,
    created_at: sentAt,
    recipients_count: 48,
  });
  if (error) fail("campaigns", error.message);
}

async function ensurePlate(code: string, fields: Record<string, unknown>) {
  const { error } = await db.from("qr_codes").upsert({ code, status: "active", ...fields }, { onConflict: "code" });
  if (error) fail(`qr_codes ${code}`, error.message);
}

async function main() {
  const ownerId = await ensureOwner();
  const businessId = await ensureBusiness(ownerId);
  await ensureBenefits(businessId);
  await ensureContacts(businessId);
  await ensureMessages(businessId);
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

  await ensureUser(ADMIN_EMAIL);

  const site = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3110";
  console.log(`Listo. Dueño: ${OWNER_EMAIL}`);
  console.log(`Administrador: ${ADMIN_EMAIL} (misma contraseña; /admin/pro con dev:local)`);
  console.log(`Placa encendida (captura): ${site}/user/demo1234`);
  console.log(`Placa en modo reseña:      ${site}/user/demo5678`);
}

void main();
