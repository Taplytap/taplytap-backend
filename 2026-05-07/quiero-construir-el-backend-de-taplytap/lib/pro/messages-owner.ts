import type { SupabaseClient } from "@supabase/supabase-js";
import { MX_TIME_ZONE, SEGMENTS, inactiveCutoff, isBirthdayThisMonth, zonedParts, type ContactSegment } from "@/lib/pro/contacts";
import { CAMPAIGN_RECIPIENT_CAP } from "@/lib/pro/enqueue";
import {
  campaignsPerMonth,
  canSchedule,
  monthlyCap,
  planAllows,
  validateCampaignText,
  type MessageKind,
  type MessagingMode,
} from "@/lib/pro/messaging";
import { getOwnerBusiness, isUuid } from "@/lib/pro/owner";
import { isMissingSchemaError } from "@/lib/pro/schema-guard";
import type { PlanId } from "@/lib/pro/plans";
import { logServerError } from "@/lib/server-log";
import type { Business, Campaign, CampaignSegment, CampaignStatus, Database } from "@/lib/types";

// Datos de la pantalla de mensajes del dueño. Cada función recibe el cliente admin y el id del
// dueño y filtra por su negocio: un id ajeno se comporta como "no encontrado". Las reglas de plan,
// cupo, texto y fecha se revisan aquí siempre; nunca se confía en lo que mande el navegador.

type Db = SupabaseClient<Database>;

export type AutomationSettings = { welcomeOn: boolean; birthdayOn: boolean; inactiveOn: boolean };
export type CampaignRow = {
  id: string;
  segment: CampaignSegment;
  text: string;
  status: CampaignStatus;
  scheduledFor: string;
  recipientsCount: number | null;
  createdAt: string;
};
export type MessagingOverview = {
  business: { id: string; name: string; plan: PlanId | null };
  usage: { sent: number; cap: number; month: string };
  settings: AutomationSettings;
  campaignsThisMonth: { used: number; allowed: number };
  segmentCounts: Record<ContactSegment, number>;
  // Envíos que le quedan al negocio este mes (tope del plan menos lo enviado; nunca negativo).
  remainingSends: number;
  campaigns: CampaignRow[];
};
export type CampaignInput = { segment: string; text: unknown; scheduledFor: Date | null };
type Invalid = { ok: false; reason: "invalid"; error: string };
// "unavailable": las tablas o columnas de mensajes todavía no existen (migraciones sin aplicar).
type Failure = { ok: false; reason: "not_found" | "error" | "unavailable" };

export const QUOTA_ERROR = "Ya usaste tus campañas de este mes.";
export const WINDOW_ERROR = "Elige una fecha dentro de los próximos 60 días.";
export const MESSAGING_OFF_ERROR = "Los mensajes aún no están activos en tu cuenta.";
const NO_CAMPAIGNS = "Las campañas están disponibles desde el plan Intermedio.";
const PRO_ONLY = "Programar campañas está disponible en el plan Pro.";
const EMPTY_SEGMENT = "No hay clientes en ese grupo.";
const NOT_IN_PLAN = "Tu plan no incluye este mensaje.";
const BAD_SEGMENT = "Elige a quién se lo envías.";
const HISTORY_LIMIT = 20;
const CHUNK = 1000;
const MIN_LEAD_MS = 10 * 60_000;
const MAX_LEAD_MS = 60 * 24 * 60 * 60_000;

const FIELDS = {
  welcomeOn: { kind: "welcome", column: "welcome_on" },
  birthdayOn: { kind: "birthday", column: "birthday_on" },
  inactiveOn: { kind: "inactive", column: "inactive_on" },
} as const satisfies Record<keyof AutomationSettings, { kind: MessageKind; column: string }>;

// El error lanzado conserva el código de base (sin el mensaje, que podría traer datos) para que quien
// llama distinga "faltan las migraciones" de un fallo cualquiera con isMissingSchemaError.
function fail(where: string, error: unknown): never {
  logServerError(`pro/messages-owner ${where}`, error);
  const code = typeof error === "object" && error !== null ? (error as { code?: unknown }).code : undefined;
  throw Object.assign(new Error("No se pudieron leer los mensajes."), { code: typeof code === "string" ? code : undefined });
}

function invalid(error: string): Invalid {
  return { ok: false, reason: "invalid", error };
}

async function safeBusiness(db: Db, userId: string): Promise<Business | null | "error"> {
  try {
    return await getOwnerBusiness(db, userId);
  } catch {
    return "error";
  }
}

// Diferencia (ms) entre la hora de Ciudad de México y UTC en un instante dado.
function mxOffsetMs(at: number): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: MX_TIME_ZONE, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(new Date(at));
  const pick = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return Date.UTC(pick("year"), pick("month") - 1, pick("day"), pick("hour"), pick("minute"), pick("second")) - at;
}

// Mes calendario (Ciudad de México) de `now`: clave 'YYYY-MM-01' y sus límites como instantes.
function mxMonth(now: Date): { key: string; start: string; end: string } {
  const { year, month } = zonedParts(now, MX_TIME_ZONE);
  const startUtc = Date.UTC(year, month - 1, 1);
  const endUtc = Date.UTC(year, month, 1);
  return {
    key: `${year}-${String(month).padStart(2, "0")}-01`,
    start: new Date(startUtc - mxOffsetMs(startUtc)).toISOString(),
    end: new Date(endUtc - mxOffsetMs(endUtc)).toISOString(),
  };
}

// Envíos que quedan este mes: tope menos enviados, nunca negativo.
export function remainingSends(cap: number, sent: number): number {
  return Math.max(0, cap - sent);
}

function serializeCampaign(c: Campaign): CampaignRow {
  return {
    id: c.id, segment: c.segment, text: c.text, status: c.status,
    scheduledFor: c.scheduled_for, recipientsCount: c.recipients_count, createdAt: c.created_at,
  };
}

// Campañas del mes que cuentan para el cupo (todas menos las canceladas).
async function campaignsUsed(db: Db, businessId: string, now: Date): Promise<number> {
  const month = mxMonth(now);
  const { count, error } = await db
    .from("campaigns")
    .select("id", { count: "exact", head: true })
    .eq("business_id", businessId)
    .neq("status", "cancelled")
    .gte("created_at", month.start)
    .lt("created_at", month.end);
  if (error) fail("campaignsUsed", error);
  return count ?? 0;
}

// Destinatarios de un segmento con las mismas reglas que la expansión de la campaña (lib/pro/enqueue.ts):
// solo con consentimiento y sin baja, y con el mismo tope por campaña.
export async function countRecipients(db: Db, businessId: string, segment: ContactSegment, now: Date): Promise<number> {
  const base = () =>
    db.from("contacts").select("id", { count: "exact", head: true }).eq("business_id", businessId).eq("opt_in", true).is("opted_out_at", null);
  if (segment === "cumple-mes") {
    let total = 0;
    for (let from = 0; ; from += CHUNK) {
      const { data, error } = await db
        .from("contacts")
        .select("birthday")
        .eq("business_id", businessId).eq("opt_in", true).is("opted_out_at", null).not("birthday", "is", null)
        .order("id", { ascending: true })
        .range(from, from + CHUNK - 1);
      if (error) fail("countRecipients birthdays", error);
      total += (data ?? []).filter((c) => isBirthdayThisMonth(c.birthday, now)).length;
      if ((data ?? []).length < CHUNK || total >= CAMPAIGN_RECIPIENT_CAP) break;
    }
    return Math.min(total, CAMPAIGN_RECIPIENT_CAP);
  }
  const query = segment === "frecuentes"
    ? base().gte("visit_count", 2)
    : segment === "inactivos"
      ? base().lte("last_visit_at", inactiveCutoff(now).toISOString())
      : base();
  const { count, error } = await query;
  if (error) fail("countRecipients", error);
  return Math.min(count ?? 0, CAMPAIGN_RECIPIENT_CAP);
}

function latestCampaigns(db: Db, businessId: string) {
  return db.from("campaigns").select("*").eq("business_id", businessId).order("created_at", { ascending: false }).order("id").limit(HISTORY_LIMIT);
}

export async function listCampaigns(db: Db, userId: string): Promise<CampaignRow[]> {
  const business = await getOwnerBusiness(db, userId);
  if (!business) return [];
  const { data, error } = await latestCampaigns(db, business.id);
  if (error) fail("listCampaigns", error);
  return (data ?? []).map(serializeCampaign);
}

export async function getMessagingOverview(db: Db, userId: string, now: Date): Promise<MessagingOverview | null> {
  const business = await getOwnerBusiness(db, userId);
  if (!business) return null;
  const month = mxMonth(now);
  const [settings, usage, history, used, todos, frecuentes, inactivos, cumpleMes] = await Promise.all([
    db.from("message_settings").select("welcome_on, birthday_on, inactive_on").eq("business_id", business.id).maybeSingle(),
    db.from("message_usage").select("sent").eq("business_id", business.id).eq("month", month.key).maybeSingle(),
    latestCampaigns(db, business.id),
    campaignsUsed(db, business.id, now),
    countRecipients(db, business.id, "todos", now),
    countRecipients(db, business.id, "frecuentes", now),
    countRecipients(db, business.id, "inactivos", now),
    countRecipients(db, business.id, "cumple-mes", now),
  ]);
  if (settings.error) fail("settings", settings.error);
  if (usage.error) fail("usage", usage.error);
  if (history.error) fail("campaigns", history.error);

  return {
    business: { id: business.id, name: business.name, plan: business.plan },
    usage: { sent: usage.data?.sent ?? 0, cap: monthlyCap(business.plan), month: month.key },
    settings: {
      welcomeOn: settings.data?.welcome_on ?? false,
      birthdayOn: settings.data?.birthday_on ?? false,
      inactiveOn: settings.data?.inactive_on ?? false,
    },
    campaignsThisMonth: { used, allowed: campaignsPerMonth(business.plan) },
    segmentCounts: { todos, frecuentes, inactivos, "cumple-mes": cumpleMes },
    remainingSends: remainingSends(monthlyCap(business.plan), usage.data?.sent ?? 0),
    campaigns: (history.data ?? []).map(serializeCampaign),
  };
}

export async function updateSettings(
  db: Db,
  userId: string,
  patch: Partial<AutomationSettings>,
): Promise<{ ok: true; settings: AutomationSettings } | Invalid | Failure> {
  const business = await safeBusiness(db, userId);
  if (business === "error") return { ok: false, reason: "error" };
  if (!business) return { ok: false, reason: "not_found" };

  const row: Database["public"]["Tables"]["message_settings"]["Insert"] = { business_id: business.id };
  for (const key of Object.keys(FIELDS) as (keyof AutomationSettings)[]) {
    const value = patch[key];
    if (value === undefined) continue;
    // Encender exige que el plan lo incluya; apagar siempre se permite.
    if (value && !planAllows(business.plan, FIELDS[key].kind)) return invalid(NOT_IN_PLAN);
    row[FIELDS[key].column] = value;
  }

  const { data, error } = await db
    .from("message_settings")
    .upsert(row, { onConflict: "business_id" })
    .select("welcome_on, birthday_on, inactive_on")
    .single();
  if (error || !data) {
    logServerError("pro/messages-owner updateSettings", error);
    return { ok: false, reason: isMissingSchemaError(error) ? "unavailable" : "error" };
  }
  return { ok: true, settings: { welcomeOn: data.welcome_on, birthdayOn: data.birthday_on, inactiveOn: data.inactive_on } };
}

export async function createCampaign(
  db: Db,
  userId: string,
  input: CampaignInput,
  now: Date,
  mode: MessagingMode,
): Promise<{ ok: true; campaign: CampaignRow } | Invalid | Failure> {
  const business = await safeBusiness(db, userId);
  if (business === "error") return { ok: false, reason: "error" };
  if (!business) return { ok: false, reason: "not_found" };
  // Con los mensajes apagados una campaña nunca saldría a tiempo: no se crea.
  if (mode === "off") return invalid(MESSAGING_OFF_ERROR);

  const allowed = campaignsPerMonth(business.plan);
  if (allowed === 0 || !planAllows(business.plan, "campaign")) return invalid(NO_CAMPAIGNS);
  const segment = SEGMENTS.find((s) => s.id === input.segment)?.id;
  if (!segment) return invalid(BAD_SEGMENT);
  const text = validateCampaignText(input.text);
  if (!text.ok) return invalid(text.error);

  let scheduledFor = now;
  if (input.scheduledFor !== null) {
    if (!canSchedule(business.plan)) return invalid(PRO_ONLY);
    const lead = input.scheduledFor.getTime() - now.getTime();
    if (!Number.isFinite(lead) || lead < MIN_LEAD_MS || lead > MAX_LEAD_MS) return invalid(WINDOW_ERROR);
    scheduledFor = input.scheduledFor;
  }

  try {
    if ((await campaignsUsed(db, business.id, now)) >= allowed) return invalid(QUOTA_ERROR);
    if ((await countRecipients(db, business.id, segment, now)) < 1) return invalid(EMPTY_SEGMENT);

    const { data, error } = await db
      .from("campaigns")
      .insert({
        business_id: business.id, segment, text: text.text, status: "scheduled",
        scheduled_for: scheduledFor.toISOString(), created_at: now.toISOString(),
      })
      .select("*")
      .single();
    if (error || !data) fail("createCampaign insert", error);

    // Cupo contra doble clic: dos solicitudes simultáneas pueden pasar la revisión de arriba antes
    // de que exista la otra. Tras insertar se vuelve a contar; si ya se pasó del cupo, se borra la
    // recién creada y se responde que no hay cupo. En el peor caso ambas se borran (nunca quedan de
    // más). El borrado exige status scheduled: si el trabajo ya la hubiera tomado en ese instante, se
    // queda y se reporta como creada (caso muy improbable: a lo sumo una campaña de más ese mes).
    if ((await campaignsUsed(db, business.id, now)) > allowed) {
      const { data: removed, error: deleteError } = await db.from("campaigns").delete().eq("id", data.id).eq("status", "scheduled").select("id");
      if (deleteError) fail("createCampaign rollback", deleteError);
      if ((removed ?? []).length > 0) return invalid(QUOTA_ERROR);
    }
    return { ok: true, campaign: serializeCampaign(data) };
  } catch (error) {
    return { ok: false, reason: isMissingSchemaError(error) ? "unavailable" : "error" };
  }
}

export async function cancelCampaign(db: Db, userId: string, campaignId: string): Promise<{ ok: true } | Failure> {
  if (!isUuid(campaignId)) return { ok: false, reason: "not_found" };
  const business = await safeBusiness(db, userId);
  if (business === "error") return { ok: false, reason: "error" };
  if (!business) return { ok: false, reason: "not_found" };

  const { data, error } = await db
    .from("campaigns")
    .update({ status: "cancelled" })
    .eq("id", campaignId)
    .eq("business_id", business.id)
    .eq("status", "scheduled")
    .select("id")
    .maybeSingle();
  if (error) {
    logServerError("pro/messages-owner cancelCampaign", error);
    return { ok: false, reason: isMissingSchemaError(error) ? "unavailable" : "error" };
  }
  return data ? { ok: true } : { ok: false, reason: "not_found" };
}
