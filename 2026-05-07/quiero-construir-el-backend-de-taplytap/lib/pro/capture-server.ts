import type { SupabaseClient } from "@supabase/supabase-js";
import type { CaptureInput } from "@/lib/pro/capture";
import { enqueueWelcome } from "@/lib/pro/enqueue";
import { parseGiro, type GiroId } from "@/lib/pro/giros";
import { isProCaptureEnabled } from "@/lib/pro/flags";
import { isUuid } from "@/lib/pro/owner";
import { logServerError } from "@/lib/server-log";
import type { BenefitKind, Database } from "@/lib/types";

// Acceso a datos del camino público de una placa en modo captura. Cada función recibe el
// cliente admin y argumentos explícitos. Los beneficios con `value` solo salen de
// registerContact y recordVisit (después de identificar al contacto); la vista previa nunca.

type Db = SupabaseClient<Database>;

export type PublicBenefit = { id: string; kind: BenefitKind; title: string };
export type FullBenefit = PublicBenefit & { value: string };
export type CapturePreview = { businessName: string; giro: GiroId; benefits: PublicBenefit[] };

export type CaptureFailure = { ok: false; reason: "not_found" | "error" };

type CapturePlate = { businessId: string };

function failed(where: string, error: unknown): CaptureFailure {
  logServerError(`pro/capture-server ${where}`, error);
  return { ok: false, reason: "error" };
}

// Placa activa, en captura y con un negocio que pertenece a su dueño ACTUAL. Si no, null
// (la ruta se comporta como "review").
async function loadCapturePlate(db: Db, code: string): Promise<CapturePlate | null> {
  const { data, error } = await db
    .from("qr_codes")
    .select("business_id, mode, status, owner_user_id")
    .eq("code", code)
    .maybeSingle();
  if (error) throw error;
  if (!data || data.status !== "active" || data.mode !== "capture" || !data.business_id || !data.owner_user_id) {
    return null;
  }

  const { data: business, error: businessError } = await db
    .from("businesses")
    .select("id")
    .eq("id", data.business_id)
    .eq("owner_user_id", data.owner_user_id)
    .maybeSingle();
  if (businessError) throw businessError;
  if (!business) return null;
  return { businessId: business.id };
}

async function loadActiveBenefits(db: Db, businessId: string): Promise<FullBenefit[]> {
  const { data, error } = await db
    .from("benefits")
    .select("id, kind, title, value")
    .eq("business_id", businessId)
    .eq("is_active", true)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data ?? []).map((b) => ({ id: b.id, kind: b.kind, title: b.title, value: b.value }));
}

function withoutValue(benefit: FullBenefit): PublicBenefit {
  return { id: benefit.id, kind: benefit.kind, title: benefit.title };
}

// Vista previa de captura de una placa. ÚNICA decisión de "esta placa se muestra como captura",
// usada por /user/[code] (para redirigir a /c) y por /c/[code] (para pintar), así que no pueden
// discrepar. Con el interruptor global apagado o ante cualquier falla devuelve null para que la
// placa siga con su comportamiento de siempre en vez de romper el escaneo.
export async function getCapturePreview(db: Db, code: string): Promise<CapturePreview | null> {
  if (!isProCaptureEnabled()) return null;
  try {
    const plate = await loadCapturePlate(db, code);
    if (!plate) return null;

    const [businessResult, benefits] = await Promise.all([
      db.from("businesses").select("name, giro").eq("id", plate.businessId).maybeSingle(),
      loadActiveBenefits(db, plate.businessId),
    ]);
    if (businessResult.error) throw businessResult.error;
    if (!businessResult.data || benefits.length === 0) return null;

    return {
      businessName: businessResult.data.name,
      giro: parseGiro(businessResult.data.giro),
      benefits: benefits.map(withoutValue),
    };
  } catch (error) {
    logServerError("pro/capture-server getCapturePreview", error);
    return null;
  }
}

const WELCOME_TIMEOUT_MS = 1500;

// Encola la bienvenida sin retener al cliente: si tarda más de 1500 ms o falla, se registra (sin datos
// personales) y el registro sigue siendo exitoso. Una bienvenida perdida no se reintenta.
async function queueWelcome(db: Db, businessId: string, contactId: string): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<"timeout">((resolve) => {
    timer = setTimeout(() => resolve("timeout"), WELCOME_TIMEOUT_MS);
  });
  const work = enqueueWelcome(db, { businessId, contactId, now: new Date() }).then(
    () => "done" as const,
    (welcomeError: unknown) => {
      logServerError("pro/capture-server registerContact welcome", welcomeError);
      return "error" as const;
    },
  );
  try {
    if ((await Promise.race([work, timeout])) === "timeout") {
      logServerError("pro/capture-server registerContact welcome", new Error(`la bienvenida tardó más de ${WELCOME_TIMEOUT_MS} ms`));
    }
  } finally {
    clearTimeout(timer);
  }
}

export async function registerContact(
  db: Db,
  code: string,
  data: CaptureInput,
): Promise<{ ok: true; contactId: string; benefits: FullBenefit[] } | CaptureFailure> {
  try {
    const plate = await loadCapturePlate(db, code);
    if (!plate) return { ok: false, reason: "not_found" };
    const benefits = await loadActiveBenefits(db, plate.businessId);
    if (benefits.length === 0) return { ok: false, reason: "not_found" };

    const { data: rows, error } = await db.rpc("pro_register_contact", {
      p_code: code,
      p_name: data.name,
      p_whatsapp: data.whatsapp,
      p_email: data.email,
      p_birthday: data.birthday,
    });
    if (error) return failed("registerContact rpc", error);
    const row = rows?.[0];
    if (!row) return { ok: false, reason: "not_found" };

    // Mensaje de bienvenida solo para un contacto nuevo. Un fallo o una demora aquí nunca cambia el registro.
    if (row.is_new) await queueWelcome(db, row.business_id, row.contact_id);
    return { ok: true, contactId: row.contact_id, benefits };
  } catch (error) {
    return failed("registerContact", error);
  }
}

export async function recordVisit(
  db: Db,
  code: string,
  contactId: string,
): Promise<
  { ok: true; benefits: FullBenefit[]; googleReviewUrl: string | null } | CaptureFailure
> {
  if (!isUuid(contactId)) return { ok: false, reason: "not_found" };
  try {
    const plate = await loadCapturePlate(db, code);
    if (!plate) return { ok: false, reason: "not_found" };

    const { data: rows, error } = await db.rpc("pro_record_visit", { p_code: code, p_contact_id: contactId });
    if (error) return failed("recordVisit rpc", error);
    if (!rows?.[0]) return { ok: false, reason: "not_found" };

    // Solo se confirma que el contacto es de este negocio; nunca se devuelve su nombre ni sus datos.
    const [contactResult, businessResult, benefits] = await Promise.all([
      db.from("contacts").select("id").eq("id", contactId).eq("business_id", plate.businessId).maybeSingle(),
      db.from("businesses").select("google_review_url").eq("id", plate.businessId).maybeSingle(),
      loadActiveBenefits(db, plate.businessId),
    ]);
    if (contactResult.error) throw contactResult.error;
    if (businessResult.error) throw businessResult.error;
    if (!contactResult.data) return { ok: false, reason: "not_found" };

    return {
      ok: true,
      benefits,
      googleReviewUrl: businessResult.data?.google_review_url ?? null,
    };
  } catch (error) {
    return failed("recordVisit", error);
  }
}

export async function saveFeedback(
  db: Db,
  code: string,
  input: { contactId: string | null; rating: number; message: string | null },
): Promise<{ ok: true } | CaptureFailure> {
  try {
    const plate = await loadCapturePlate(db, code);
    if (!plate) return { ok: false, reason: "not_found" };

    // Un contacto ajeno o inexistente no es error ni se revela: se guarda sin contacto.
    let contactId: string | null = null;
    if (input.contactId && isUuid(input.contactId)) {
      const { data, error } = await db
        .from("contacts")
        .select("id")
        .eq("id", input.contactId)
        .eq("business_id", plate.businessId)
        .maybeSingle();
      if (error) throw error;
      contactId = data?.id ?? null;
    }

    const { error } = await db.from("visit_feedback").insert({
      business_id: plate.businessId,
      contact_id: contactId,
      rating: input.rating,
      message: input.message,
    });
    if (error) throw error;
    return { ok: true };
  } catch (error) {
    return failed("saveFeedback", error);
  }
}
