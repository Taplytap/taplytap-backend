import type { SupabaseClient } from "@supabase/supabase-js";
import {
  MX_TIME_ZONE,
  inactiveCutoff,
  isBirthdayThisMonth,
  isBirthdayToday,
  shortDate,
  zonedParts,
  type ContactSegment,
} from "@/lib/pro/contacts";
import {
  buildTemplate,
  dedupeKey,
  firstNameOf,
  messagingMode,
  planAllows,
  type MessageKind,
  type MessagingMode,
} from "@/lib/pro/messaging";
import type { PlanId } from "@/lib/pro/plans";
import { logServerError } from "@/lib/server-log";
import type { Database, MessageSettings } from "@/lib/types";

// Encoladores: deciden QUIÉN recibe QUÉ mensaje. Todos reciben el cliente admin y son puros
// respecto al tiempo (toda decisión de fecha sale del argumento `now`). El consentimiento del
// contacto lo exige además la función SQL pro_enqueue_message; aquí también se filtra para que
// los conteos sean correctos. Nunca se registran nombres ni números.

type Db = SupabaseClient<Database>;

// `deadline` es un instante (ms desde la época, medido con `clock`) a partir del cual el encolador
// deja de empezar trabajo nuevo y devuelve lo que ya encoló; lo pendiente se retoma en la siguiente corrida.
export type EnqueueOptions = { mode?: MessagingMode; deadline?: number; clock?: () => number };

export const CAMPAIGN_RECIPIENT_CAP = 2000; // tope de destinatarios por campaña
const CAMPAIGNS_PER_RUN = 50;
const PAGE_SIZE = 500;
const BUSINESS_PAGE = 100; // máximo de ids en cada .in("id", ids)
const INACTIVE_MAX_DAYS = 60; // pasado este tiempo sin visitar, ya no se le avisa al contacto
const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
// Vigencia de cada tipo de mensaje: pasado ese plazo ya no se envía (ver pro_claim_outbox).
const WELCOME_TTL_MS = 48 * HOUR_MS;
const INACTIVE_TTL_MS = 7 * DAY_MS;
const CAMPAIGN_TTL_MS = 48 * HOUR_MS;
// Una campaña que sigue programada más de 6 horas después de su hora nunca salió a tiempo (por ejemplo,
// con los mensajes apagados): se cancela en vez de enviarla tarde.
const CAMPAIGN_STALE_MS = 6 * HOUR_MS;
const RESCUE_AFTER_MS = 15 * 60_000;
const COMPLETE_PER_RUN = 200;
const CONCURRENCY = 10;
const SEND_HOUR_START = 10; // hora local (Ciudad de México) a la que se envían los avisos automáticos
const SEND_HOUR_END = 19;

const SETTING_BY_KIND = {
  welcome: "welcome_on",
  birthday: "birthday_on",
  inactive: "inactive_on",
} as const;

// Columna donde se guarda el último día (México) en que se revisó cada tipo para un negocio.
const MARKER_BY_KIND = {
  birthday: "birthday_enqueued_on",
  inactive: "inactive_enqueued_on",
} as const;

type AutoKind = keyof typeof SETTING_BY_KIND;
type ScanKind = keyof typeof MARKER_BY_KIND;
type BusinessRow = { id: string; name: string; plan: PlanId | null };
type SettingsRow = Pick<MessageSettings, "welcome_on" | "birthday_on" | "inactive_on">;
type ContactRow = { id: string; name: string; birthday: string | null; last_visit_at: string; visit_count: number };

function isOff(opts?: EnqueueOptions): boolean {
  return (opts?.mode ?? messagingMode(process.env)) === "off";
}

function pastDeadline(opts?: EnqueueOptions): boolean {
  return opts?.deadline !== undefined && (opts.clock ?? Date.now)() >= opts.deadline;
}

// ÚNICO lugar donde se decide si un tipo de mensaje puede encolarse para un negocio: el plan lo
// permite y, salvo en campañas (que el dueño programa a mano), su ajuste correspondiente está activo.
export function canEnqueue(
  business: { plan: PlanId | null },
  settings: SettingsRow | null,
  kind: MessageKind,
): boolean {
  if (!planAllows(business.plan, kind)) return false;
  if (kind === "campaign") return true;
  return settings?.[SETTING_BY_KIND[kind]] === true;
}

// --- Fechas en Ciudad de México ---------------------------------------------------------------

function mxHour(date: Date): number {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: MX_TIME_ZONE, hour: "2-digit", hourCycle: "h23" }).formatToParts(date);
  return Number(parts.find((p) => p.type === "hour")?.value);
}

// Instante UTC en que en Ciudad de México son las `hour`:00 del día indicado.
function mxLocalHour(year: number, month: number, day: number, hour: number): Date {
  const guess = Date.UTC(year, month - 1, day, hour);
  const local = zonedParts(new Date(guess), MX_TIME_ZONE);
  const localAsUtc = Date.UTC(local.year, local.month - 1, local.day, mxHour(new Date(guess)));
  return new Date(guess - (localAsUtc - guess));
}

// 10:00 de hoy (hora de México) o `now` si ya pasó.
function birthdaySchedule(now: Date): Date {
  const { year, month, day } = zonedParts(now, MX_TIME_ZONE);
  const tenAm = mxLocalHour(year, month, day, SEND_HOUR_START);
  return now.getTime() >= tenAm.getTime() ? now : tenAm;
}

// Dentro de la ventana 10:00–19:00 (México) se envía ya; fuera, al siguiente 10:00.
function inactiveSchedule(now: Date): Date {
  const hour = mxHour(now);
  if (hour >= SEND_HOUR_START && hour < SEND_HOUR_END) return now;
  const { year, month, day } = zonedParts(now, MX_TIME_ZONE);
  const target = hour < SEND_HOUR_START ? { year, month, day } : nextDay(year, month, day);
  return mxLocalHour(target.year, target.month, target.day, SEND_HOUR_START);
}

// Fecha calendario (AAAA-MM-DD) de `date` en Ciudad de México.
function mxDay(date: Date): string {
  const { year, month, day } = zonedParts(date, MX_TIME_ZONE);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

// Último segundo (23:59:59) del día calendario de `date` en Ciudad de México.
function endOfMxDay(date: Date): Date {
  const { year, month, day } = zonedParts(date, MX_TIME_ZONE);
  const next = nextDay(year, month, day);
  return new Date(mxLocalHour(next.year, next.month, next.day, 0).getTime() - 1000);
}

function nextDay(year: number, month: number, day: number): { year: number; month: number; day: number } {
  const next = new Date(Date.UTC(year, month - 1, day + 1));
  return { year: next.getUTCFullYear(), month: next.getUTCMonth() + 1, day: next.getUTCDate() };
}

// --- Acceso a datos ---------------------------------------------------------------------------

function fail(where: string, error: unknown): never {
  logServerError(`pro/enqueue ${where}`, error);
  throw new Error(`enqueue ${where} falló`);
}

// Negocios con el ajuste del tipo encendido, plan que lo permite y sin revisar hoy (marcador nulo o
// anterior a `today`), por páginas (clave: business_id). Se detiene si `stop()` se cumple.
async function* eligibleBusinesses(db: Db, kind: ScanKind, today: string, stop: () => boolean): AsyncGenerator<BusinessRow[]> {
  const column = SETTING_BY_KIND[kind];
  const marker = MARKER_BY_KIND[kind];
  let after = "";
  for (;;) {
    if (stop()) return;
    let query = db
      .from("message_settings")
      .select("business_id, welcome_on, birthday_on, inactive_on")
      .eq(column, true)
      .or(`${marker}.is.null,${marker}.lt.${today}`)
      .order("business_id", { ascending: true })
      .limit(BUSINESS_PAGE);
    if (after) query = query.gt("business_id", after);
    const { data: settings, error } = await query;
    if (error) fail("settings", error);
    const byBusiness = new Map((settings ?? []).map((row) => [row.business_id, row]));
    const ids = Array.from(byBusiness.keys());
    if (ids.length === 0) return;
    after = ids[ids.length - 1];

    const { data: businesses, error: businessError } = await db.from("businesses").select("id, name, plan").in("id", ids);
    if (businessError) fail("businesses", businessError);
    const eligible = (businesses ?? [])
      .filter((b) => canEnqueue(b, byBusiness.get(b.id) ?? null, kind))
      .sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
    if (eligible.length > 0) yield eligible;
    if (ids.length < BUSINESS_PAGE) return;
  }
}

type ContactFilter = { inactiveBefore?: string; inactiveAfter?: string; minVisits?: number; withBirthday?: boolean };

// Contactos con consentimiento y sin baja de un negocio, por páginas (clave: id).
async function* consentingContacts(db: Db, businessId: string, filter: ContactFilter): AsyncGenerator<ContactRow[]> {
  let after = "";
  for (;;) {
    let query = db
      .from("contacts")
      .select("id, name, birthday, last_visit_at, visit_count")
      .eq("business_id", businessId)
      .eq("opt_in", true)
      .is("opted_out_at", null)
      .order("id", { ascending: true })
      .limit(PAGE_SIZE);
    if (after) query = query.gt("id", after);
    if (filter.inactiveBefore) query = query.lte("last_visit_at", filter.inactiveBefore);
    if (filter.inactiveAfter) query = query.gt("last_visit_at", filter.inactiveAfter);
    if (filter.minVisits) query = query.gte("visit_count", filter.minVisits);
    if (filter.withBirthday) query = query.not("birthday", "is", null);
    const { data, error } = await query;
    if (error) fail("contacts", error);
    const rows = (data ?? []) as ContactRow[];
    if (rows.length === 0) return;
    after = rows[rows.length - 1].id;
    yield rows;
    if (rows.length < PAGE_SIZE) return;
  }
}

type Job = {
  contactId: string;
  kind: MessageKind;
  campaignId: string | null;
  template: ReturnType<typeof buildTemplate>;
  key: string;
  scheduledFor: Date;
  expiresAt: Date;
};

async function enqueueOne(db: Db, businessId: string, job: Job): Promise<boolean> {
  const { data, error } = await db.rpc("pro_enqueue_message", {
    p_business_id: businessId,
    p_contact_id: job.contactId,
    p_kind: job.kind,
    p_campaign_id: job.campaignId,
    p_template_name: job.template.templateName,
    p_template_params: job.template.params,
    p_dedupe_key: job.key,
    p_scheduled_for: job.scheduledFor.toISOString(),
    p_expires_at: job.expiresAt.toISOString(),
  });
  // Solo el código: el mensaje del error de base podría traer datos del contacto.
  if (error) throw new Error(`pro_enqueue_message falló (${error.code ?? "sin código"})`);
  return data === true;
}

// Encola en tandas pequeñas en paralelo. Devuelve cuántos se insertaron y cuántos fallaron.
async function enqueueMany(db: Db, businessId: string, jobs: Job[]): Promise<{ inserted: number; failed: number }> {
  let inserted = 0;
  let failed = 0;
  for (let i = 0; i < jobs.length; i += CONCURRENCY) {
    const results = await Promise.allSettled(jobs.slice(i, i + CONCURRENCY).map((job) => enqueueOne(db, businessId, job)));
    for (const result of results) {
      if (result.status === "fulfilled") inserted += result.value ? 1 : 0;
      else failed += 1;
    }
  }
  return { inserted, failed };
}

function reportFailures(where: string, failed: number): void {
  if (failed > 0) logServerError(`pro/enqueue ${where}`, new Error(`no se pudieron encolar ${failed} mensajes`));
}

// --- Bienvenida -------------------------------------------------------------------------------

export async function enqueueWelcome(
  db: Db,
  input: { businessId: string; contactId: string; now: Date },
  opts?: EnqueueOptions,
): Promise<boolean> {
  if (isOff(opts)) return false;

  const [businessResult, settingsResult, contactResult] = await Promise.all([
    db.from("businesses").select("id, name, plan").eq("id", input.businessId).maybeSingle(),
    db.from("message_settings").select("welcome_on, birthday_on, inactive_on").eq("business_id", input.businessId).maybeSingle(),
    db
      .from("contacts")
      .select("id, name")
      .eq("id", input.contactId)
      .eq("business_id", input.businessId)
      .eq("opt_in", true)
      .is("opted_out_at", null)
      .maybeSingle(),
  ]);
  if (businessResult.error) fail("welcome business", businessResult.error);
  if (settingsResult.error) fail("welcome settings", settingsResult.error);
  if (contactResult.error) fail("welcome contact", contactResult.error);
  const business = businessResult.data;
  const contact = contactResult.data;
  if (!business || !contact || !canEnqueue(business, settingsResult.data, "welcome")) return false;

  return enqueueOne(db, business.id, {
    contactId: contact.id,
    kind: "welcome",
    campaignId: null,
    template: buildTemplate("welcome", { firstName: firstNameOf(contact.name), businessName: business.name }),
    key: dedupeKey("welcome", { contactId: contact.id }),
    scheduledFor: input.now,
    expiresAt: new Date(input.now.getTime() + WELCOME_TTL_MS),
  });
}

// --- Revisión diaria por negocio (cumpleaños e inactivos) -------------------------------------

type BusinessScan = { inserted: number; failed: number; complete: boolean };

async function stampBusiness(db: Db, businessId: string, kind: ScanKind, today: string): Promise<void> {
  const { error } = await db
    .from("message_settings")
    .update(kind === "birthday" ? { birthday_enqueued_on: today } : { inactive_enqueued_on: today })
    .eq("business_id", businessId);
  // Sin marca el negocio se rehace en la próxima corrida (las claves evitan duplicados): solo se registra el fallo.
  if (error) logServerError(`pro/enqueue ${kind} marcador`, new Error(`no se pudo marcar el negocio (${error.code ?? "sin código"})`));
}

// Un negocio a la vez: se procesa completo, y solo entonces se marca el día. Un negocio interrumpido
// por el límite de tiempo o con contactos que no se pudieron encolar conserva su marca anterior.
async function scanDaily(
  db: Db,
  kind: ScanKind,
  now: Date,
  opts: EnqueueOptions | undefined,
  scan: (business: BusinessRow, stop: () => boolean) => Promise<BusinessScan>,
): Promise<number> {
  const stop = () => pastDeadline(opts);
  const today = mxDay(now);
  let total = 0;
  let failed = 0;

  scanning: for await (const businesses of eligibleBusinesses(db, kind, today, stop)) {
    for (const business of businesses) {
      if (stop()) break scanning;
      const result = await scan(business, stop);
      total += result.inserted;
      failed += result.failed;
      if (!result.complete) break scanning;
      if (result.failed === 0) await stampBusiness(db, business.id, kind, today);
    }
  }
  reportFailures(kind, failed);
  return total;
}

// --- Cumpleaños -------------------------------------------------------------------------------

export async function enqueueBirthdays(db: Db, now: Date, opts?: EnqueueOptions): Promise<number> {
  if (isOff(opts)) return 0;
  const year = zonedParts(now, MX_TIME_ZONE).year;
  const scheduledFor = birthdaySchedule(now);
  const expiresAt = endOfMxDay(now);

  return scanDaily(db, "birthday", now, opts, async (business, stop) => {
    let inserted = 0;
    let failed = 0;
    // El día y el mes no se filtran en PostgREST: se revisan por páginas, solo con cumpleaños capturado.
    for await (const page of consentingContacts(db, business.id, { withBirthday: true })) {
      if (stop()) return { inserted, failed, complete: false };
      const jobs: Job[] = page
        .filter((contact) => isBirthdayToday(contact.birthday, now))
        .map((contact) => ({
          contactId: contact.id,
          kind: "birthday" as const,
          campaignId: null,
          template: buildTemplate("birthday", { firstName: firstNameOf(contact.name), businessName: business.name }),
          key: dedupeKey("birthday", { contactId: contact.id, year }),
          scheduledFor,
          expiresAt,
        }));
      const result = await enqueueMany(db, business.id, jobs);
      inserted += result.inserted;
      failed += result.failed;
    }
    return { inserted, failed, complete: true };
  });
}

// --- Inactivos --------------------------------------------------------------------------------

// Solo entre 30 y 60 días sin visitar: más allá, el aviso de "te extrañamos" ya no tiene sentido.
export async function enqueueInactive(db: Db, now: Date, opts?: EnqueueOptions): Promise<number> {
  if (isOff(opts)) return 0;
  const filter: ContactFilter = {
    inactiveBefore: inactiveCutoff(now).toISOString(),
    inactiveAfter: new Date(now.getTime() - INACTIVE_MAX_DAYS * DAY_MS).toISOString(),
  };
  const scheduledFor = inactiveSchedule(now);
  const expiresAt = new Date(scheduledFor.getTime() + INACTIVE_TTL_MS);

  return scanDaily(db, "inactive", now, opts, async (business, stop) => {
    let inserted = 0;
    let failed = 0;
    for await (const page of consentingContacts(db, business.id, filter)) {
      if (stop()) return { inserted, failed, complete: false };
      const jobs: Job[] = page.map((contact) => ({
        contactId: contact.id,
        kind: "inactive" as const,
        campaignId: null,
        template: buildTemplate("inactive", { firstName: firstNameOf(contact.name), businessName: business.name }),
        // Una vez por periodo de inactividad: la clave cambia solo cuando el contacto vuelve a visitar.
        key: dedupeKey("inactive", { contactId: contact.id, lastVisitDate: shortDate(contact.last_visit_at) }),
        scheduledFor,
        expiresAt,
      }));
      const result = await enqueueMany(db, business.id, jobs);
      inserted += result.inserted;
      failed += result.failed;
    }
    return { inserted, failed, complete: true };
  });
}

// --- Campañas ---------------------------------------------------------------------------------

type DueCampaign = { id: string; business_id: string; segment: ContactSegment; text: string; scheduled_for: string };

async function setCampaignStatus(db: Db, id: string, from: "scheduled" | "queued", to: "queued" | "cancelled" | "scheduled"): Promise<boolean> {
  const { data, error } = await db.from("campaigns").update({ status: to }).eq("id", id).eq("status", from).select("id");
  if (error) fail("campaign status", error);
  return (data ?? []).length > 0;
}

type Expansion = { processed: number; inserted: number; failed: number; interrupted: boolean };

// Expande una campaña en renglones de la cola. `progress` se actualiza sobre la marcha para que quien
// llama sepa, incluso si esto lanza un error, si ya se procesó algún destinatario.
async function expandCampaign(
  db: Db,
  campaign: DueCampaign,
  business: BusinessRow,
  now: Date,
  progress: Expansion,
  stop: () => boolean,
): Promise<void> {
  // Mismas definiciones que segmentOf (lib/pro/contacts.ts): una prueba comprueba que no se separen.
  const filter: ContactFilter =
    campaign.segment === "frecuentes"
      ? { minVisits: 2 }
      : campaign.segment === "inactivos"
        ? { inactiveBefore: inactiveCutoff(now).toISOString() }
        : campaign.segment === "cumple-mes"
          ? { withBirthday: true }
          : {};

  let considered = 0;
  for await (const page of consentingContacts(db, campaign.business_id, filter)) {
    if (stop()) {
      progress.interrupted = true;
      return;
    }
    const matching = page
      .filter((contact) => campaign.segment !== "cumple-mes" || isBirthdayThisMonth(contact.birthday, now))
      .slice(0, CAMPAIGN_RECIPIENT_CAP - considered);
    considered += matching.length;
    const jobs: Job[] = matching.map((contact) => ({
      contactId: contact.id,
      kind: "campaign" as const,
      campaignId: campaign.id,
      template: buildTemplate("campaign", {
        firstName: firstNameOf(contact.name),
        businessName: business.name,
        campaignText: campaign.text,
      }),
      key: dedupeKey("campaign", { contactId: contact.id, campaignId: campaign.id }),
      scheduledFor: now,
      expiresAt: new Date(new Date(campaign.scheduled_for).getTime() + CAMPAIGN_TTL_MS),
    }));
    const result = await enqueueMany(db, campaign.business_id, jobs);
    progress.processed += matching.length;
    progress.inserted += result.inserted;
    progress.failed += result.failed;
    if (considered >= CAMPAIGN_RECIPIENT_CAP) break;
  }
}

// Regreso a scheduled: va en su propio try/catch para no enmascarar nunca el error original.
async function revertToScheduled(db: Db, id: string): Promise<void> {
  try {
    await setCampaignStatus(db, id, "queued", "scheduled");
  } catch {
    logServerError("pro/enqueue campaign", new Error("no se pudo regresar la campaña a scheduled"));
  }
}

// Una campaña que quedó en queued sin conteo (la corrida murió a medias) vuelve a scheduled pasados
// 15 minutos de su hora: se expande de nuevo y las claves únicas evitan duplicar mensajes.
async function rescueStrandedCampaigns(db: Db, now: Date): Promise<void> {
  const { error } = await db
    .from("campaigns")
    .update({ status: "scheduled" })
    .eq("status", "queued")
    .is("recipients_count", null)
    .lt("scheduled_for", new Date(now.getTime() - RESCUE_AFTER_MS).toISOString());
  if (error) logServerError("pro/enqueue campaign", new Error(`no se pudieron rescatar campañas atoradas (${error.code ?? "sin código"})`));
}

export async function enqueueDueCampaigns(db: Db, now: Date, opts?: EnqueueOptions): Promise<number> {
  if (isOff(opts)) return 0;
  const stop = () => pastDeadline(opts);
  if (stop()) return 0;

  await rescueStrandedCampaigns(db, now);

  const { data, error } = await db
    .from("campaigns")
    .select("id, business_id, segment, text, scheduled_for")
    .eq("status", "scheduled")
    .lte("scheduled_for", now.toISOString())
    .order("scheduled_for", { ascending: true })
    .limit(CAMPAIGNS_PER_RUN);
  if (error) fail("campaigns", error);

  let total = 0;
  for (const campaign of (data ?? []) as DueCampaign[]) {
    if (stop()) break;
    // Nunca salió a tiempo: se cancela sin encolar nada.
    if (now.getTime() - new Date(campaign.scheduled_for).getTime() > CAMPAIGN_STALE_MS) {
      try {
        await setCampaignStatus(db, campaign.id, "scheduled", "cancelled");
      } catch (staleError) {
        logServerError("pro/enqueue campaign", staleError);
      }
      continue;
    }
    const progress: Expansion = { processed: 0, inserted: 0, failed: 0, interrupted: false };
    let claimed = false;
    try {
      const { data: business, error: businessError } = await db
        .from("businesses")
        .select("id, name, plan")
        .eq("id", campaign.business_id)
        .maybeSingle();
      if (businessError) fail("campaign business", businessError);

      // Un negocio que perdió el plan, o un texto inservible, cancelan la campaña sin encolar nada.
      let usable = Boolean(business) && canEnqueue(business as BusinessRow, null, "campaign");
      if (usable) {
        try {
          buildTemplate("campaign", { firstName: "x", businessName: (business as BusinessRow).name, campaignText: campaign.text });
        } catch {
          usable = false;
        }
      }
      if (!usable) {
        await setCampaignStatus(db, campaign.id, "scheduled", "cancelled");
        continue;
      }

      // Reclamo condicional: de dos corridas simultáneas solo una expande la campaña.
      if (!(await setCampaignStatus(db, campaign.id, "scheduled", "queued"))) continue;
      claimed = true;

      await expandCampaign(db, campaign, business as BusinessRow, now, progress, stop);
      if (progress.interrupted) {
        // Sin conteo la campaña se retoma sola: ya sea ahora (nada procesado) o por el rescate.
        if (progress.processed === 0) await revertToScheduled(db, campaign.id);
        break;
      }
      if (progress.failed > 0) {
        logServerError("pro/enqueue campaign", new Error(`no se pudieron encolar ${progress.failed} mensajes de campaña`));
      }

      // Con o sin fallos individuales la campaña sigue en queued: los renglones ya encolados se envían.
      const { count, error: countError } = await db
        .from("outbox_messages")
        .select("id", { count: "exact", head: true })
        .eq("campaign_id", campaign.id);
      if (countError) fail("campaign count", countError);
      const { error: updateError } = await db
        .from("campaigns")
        .update({ recipients_count: count ?? progress.inserted })
        .eq("id", campaign.id);
      if (updateError) fail("campaign recipients", updateError);
      total += progress.inserted;
    } catch (campaignError) {
      // Solo si no se alcanzó a procesar a nadie se devuelve a scheduled; si no, queda en queued
      // sin conteo y el rescate la retoma.
      if (claimed && progress.processed === 0) await revertToScheduled(db, campaign.id);
      logServerError("pro/enqueue campaign", campaignError);
    }
  }
  return total;
}

// Pasa a sent toda campaña en queued, con conteo, que ya no tiene mensajes en queued ni en sending.
// Se revisa una por una (con límite de 1 fila) para no depender del tope de filas de PostgREST.
export async function completeCampaigns(db: Db, now: Date): Promise<number> {
  const { data, error } = await db
    .from("campaigns")
    .select("id")
    .eq("status", "queued")
    .not("recipients_count", "is", null)
    .lte("scheduled_for", now.toISOString())
    .order("scheduled_for", { ascending: true })
    .limit(COMPLETE_PER_RUN);
  if (error) fail("campaigns complete", error);

  const idle: string[] = [];
  const candidates = (data ?? []).map((row) => row.id);
  for (let i = 0; i < candidates.length; i += CONCURRENCY) {
    const batch = candidates.slice(i, i + CONCURRENCY);
    const checks = await Promise.all(
      batch.map(async (id) => {
        const { data: pending, error: pendingError } = await db
          .from("outbox_messages")
          .select("id")
          .eq("campaign_id", id)
          .in("status", ["queued", "sending"])
          .limit(1);
        if (pendingError) fail("campaign pending", pendingError);
        return (pending ?? []).length === 0;
      }),
    );
    batch.forEach((id, index) => {
      if (checks[index]) idle.push(id);
    });
  }

  let completed = 0;
  for (let i = 0; i < idle.length; i += BUSINESS_PAGE) {
    const { data: updated, error: updateError } = await db
      .from("campaigns")
      .update({ status: "sent" })
      .in("id", idle.slice(i, i + BUSINESS_PAGE))
      .eq("status", "queued")
      .not("recipients_count", "is", null)
      .select("id");
    if (updateError) fail("campaigns sent", updateError);
    completed += (updated ?? []).length;
  }
  return completed;
}
