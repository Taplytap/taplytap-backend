import type { SupabaseClient } from "@supabase/supabase-js";
import {
  EXPORT_LIMIT,
  PAGE_SIZE,
  inactiveCutoff,
  isBirthdayThisMonth,
  isBirthdayToday,
  parseSegment,
  type ContactSegment,
} from "@/lib/pro/contacts";
import { getOwnerBusiness, isUuid } from "@/lib/pro/owner";
import { logServerError } from "@/lib/server-log";
import type { Business, Contact, Database, VisitFeedback } from "@/lib/types";

// Acceso a los clientes del dueño. Todo se filtra por su negocio (businesses.owner_user_id):
// un id ajeno se comporta como "no encontrado".

type Db = SupabaseClient<Database>;

export type ContactsQuery = { q?: string; segment?: ContactSegment | string; page?: number; now?: Date };
export type ContactsPage = { rows: Contact[]; total: number; pageSize: number };
export type ContactDetail = { contact: Contact; feedback: VisitFeedback[] };

const CHUNK = 1000; // tope de filas por consulta en PostgREST
const MAX_QUERY_LENGTH = 60;

function fail(where: string, error: unknown): never {
  logServerError(`pro/contacts ${where}`, error);
  throw new Error("No se pudieron leer los clientes.");
}

// Condición `or` de PostgREST para la búsqueda, o null si no hay nada usable. El texto se
// escapa para LIKE (\, %, _), se entrecomilla y se escapa para PostgREST (\ y "); `*` y los
// caracteres de control se quitan porque PostgREST los tomaría como comodín o separador.
export function searchFilter(raw: string | undefined): string | null {
  const q = Array.from((raw ?? "").replace(/[*\u0000-\u001f]/g, " ").trim()).slice(0, MAX_QUERY_LENGTH).join("").trim();
  if (!q) return null;
  const like = q.replace(/[\\%_]/g, (c) => `\\${c}`);
  const quoted = `"*${like.replace(/[\\"]/g, (c) => `\\${c}`)}*"`;
  const parts = [`name.ilike.${quoted}`];
  const digits = q.replace(/\D/g, "");
  if (digits && /^[\d\s()+.-]+$/.test(q)) parts.push(`whatsapp.like.*${digits}*`);
  return parts.join(",");
}

function scoped(db: Db, businessId: string, columns: string, withCount = false) {
  return db
    .from("contacts")
    .select(columns, withCount ? { count: "exact" } : undefined)
    .eq("business_id", businessId);
}

async function resolveBusiness(db: Db, userId: string): Promise<Business | null> {
  return getOwnerBusiness(db, userId);
}

function applyFilters<T extends { or(f: string): T; gte(c: string, v: number): T; lte(c: string, v: string): T }>(
  query: T,
  q: string | undefined,
  segment: ContactSegment,
  now: Date,
): T {
  let next = query;
  const search = searchFilter(q);
  if (search) next = next.or(search);
  if (segment === "frecuentes") next = next.gte("visit_count", 2);
  if (segment === "inactivos") next = next.lte("last_visit_at", inactiveCutoff(now).toISOString());
  return next;
}

// Todas las filas que cumplen el filtro, en bloques de 1000, hasta `limit`.
async function fetchMatching(db: Db, business: Business, q: string | undefined, segment: ContactSegment, now: Date, limit: number): Promise<Contact[]> {
  const rows: Contact[] = [];
  while (rows.length < limit) {
    const from = rows.length;
    const to = Math.min(from + CHUNK, limit) - 1;
    const { data, error } = await applyFilters(scoped(db, business.id, "*"), q, segment, now)
      .order("last_visit_at", { ascending: false })
      .order("id", { ascending: true })
      .range(from, to);
    if (error) fail("fetchMatching", error);
    const batch = (data ?? []) as unknown as Contact[];
    rows.push(...batch);
    if (batch.length < to - from + 1) break;
  }
  return rows;
}

export async function listContacts(db: Db, userId: string, options: ContactsQuery = {}): Promise<ContactsPage> {
  const business = await resolveBusiness(db, userId);
  const empty = { rows: [], total: 0, pageSize: PAGE_SIZE };
  if (!business) return empty;

  const segment = parseSegment(options.segment);
  const now = options.now ?? new Date();
  const page = Number.isInteger(options.page) && (options.page ?? 0) >= 1 ? (options.page as number) : 1;
  const from = (page - 1) * PAGE_SIZE;

  if (segment === "cumple-mes") {
    // El mes del cumpleaños no se puede filtrar con PostgREST: se filtra aquí (con el mismo tope).
    const all = await fetchMatching(db, business, options.q, segment, now, EXPORT_LIMIT);
    const month = all.filter((c) => isBirthdayThisMonth(c.birthday, now));
    return { rows: month.slice(from, from + PAGE_SIZE), total: month.length, pageSize: PAGE_SIZE };
  }

  const { data, count, error } = await applyFilters(scoped(db, business.id, "*", true), options.q, segment, now)
    .order("last_visit_at", { ascending: false })
    .order("id", { ascending: true })
    .range(from, from + PAGE_SIZE - 1);
  if (error && error.code === "PGRST103") {
    // Página más allá del final: sin filas, pero con el total real.
    const { count: total, error: countError } = await applyFilters(scoped(db, business.id, "id", true), options.q, segment, now).limit(1);
    if (countError) fail("listContacts count", countError);
    return { rows: [], total: total ?? 0, pageSize: PAGE_SIZE };
  }
  if (error) fail("listContacts", error);
  return { rows: (data ?? []) as unknown as Contact[], total: count ?? 0, pageSize: PAGE_SIZE };
}

export async function getContact(db: Db, userId: string, contactId: string): Promise<ContactDetail | null> {
  if (!isUuid(contactId)) return null;
  const business = await resolveBusiness(db, userId);
  if (!business) return null;

  const { data, error } = await db
    .from("contacts")
    .select("*")
    .eq("id", contactId)
    .eq("business_id", business.id)
    .maybeSingle();
  if (error) fail("getContact", error);
  if (!data) return null;

  const { data: feedback, error: feedbackError } = await db
    .from("visit_feedback")
    .select("*")
    .eq("contact_id", contactId)
    .eq("business_id", business.id)
    .order("created_at", { ascending: false });
  if (feedbackError) fail("getContact feedback", feedbackError);
  return { contact: data, feedback: feedback ?? [] };
}

async function birthdayRows(db: Db, business: Business): Promise<Pick<Contact, "id" | "name" | "whatsapp" | "birthday">[]> {
  const rows: Pick<Contact, "id" | "name" | "whatsapp" | "birthday">[] = [];
  for (;;) {
    const { data, error } = await db
      .from("contacts")
      .select("id, name, whatsapp, birthday")
      .eq("business_id", business.id)
      .not("birthday", "is", null)
      .order("id", { ascending: true })
      .range(rows.length, rows.length + CHUNK - 1);
    if (error) fail("birthdayRows", error);
    rows.push(...(data ?? []));
    if ((data ?? []).length < CHUNK) return rows;
  }
}

export async function contactStats(
  db: Db,
  userId: string,
  now: Date = new Date(),
): Promise<{ total: number; inactive: number; birthdayThisMonth: number }> {
  const business = await resolveBusiness(db, userId);
  if (!business) return { total: 0, inactive: 0, birthdayThisMonth: 0 };

  const [total, inactive, birthdays] = await Promise.all([
    db.from("contacts").select("id", { count: "exact", head: true }).eq("business_id", business.id),
    db
      .from("contacts")
      .select("id", { count: "exact", head: true })
      .eq("business_id", business.id)
      .lte("last_visit_at", inactiveCutoff(now).toISOString()),
    birthdayRows(db, business),
  ]);
  if (total.error) fail("contactStats total", total.error);
  if (inactive.error) fail("contactStats inactive", inactive.error);
  return {
    total: total.count ?? 0,
    inactive: inactive.count ?? 0,
    birthdayThisMonth: birthdays.filter((c) => isBirthdayThisMonth(c.birthday, now)).length,
  };
}

export async function birthdaysToday(
  db: Db,
  userId: string,
  now: Date = new Date(),
): Promise<Pick<Contact, "id" | "name" | "whatsapp" | "birthday">[]> {
  const business = await resolveBusiness(db, userId);
  if (!business) return [];
  return (await birthdayRows(db, business)).filter((c) => isBirthdayToday(c.birthday, now));
}

export async function exportContacts(
  db: Db,
  userId: string,
  options: { q?: string; segment?: string; now?: Date } = {},
): Promise<Contact[]> {
  const business = await resolveBusiness(db, userId);
  if (!business) return [];
  const segment = parseSegment(options.segment);
  const now = options.now ?? new Date();
  const rows = await fetchMatching(db, business, options.q, segment, now, EXPORT_LIMIT);
  return segment === "cumple-mes" ? rows.filter((c) => isBirthdayThisMonth(c.birthday, now)) : rows;
}

export async function contactTotal(db: Db, userId: string): Promise<number> {
  const business = await resolveBusiness(db, userId);
  if (!business) return 0;
  const { count, error } = await db.from("contacts").select("id", { count: "exact", head: true }).eq("business_id", business.id);
  if (error) fail("contactTotal", error);
  return count ?? 0;
}
