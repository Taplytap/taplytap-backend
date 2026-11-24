import type { SupabaseClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import type { BenefitInput } from "@/lib/pro/capture";
import { isHttpsUrl } from "@/lib/pro/business-input";
import { logServerError } from "@/lib/server-log";
import { getRequestOrigin } from "@/lib/security";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Benefit, Business, Database, ProGiro, QrMode } from "@/lib/types";

// Todo el acceso a datos de las rutas del dueño. Cada función recibe el cliente admin y el
// id del dueño, y filtra por su negocio: un id ajeno se comporta como "no encontrado".

type Db = SupabaseClient<Database>;

export const MAX_BENEFITS = 6;
const DEFAULT_BUSINESS_NAME = "Mi negocio";

export type OwnerFailure = "not_found" | "error";
export type BusinessPatch = { name?: string; giro?: ProGiro; googleReviewUrl?: string | null };

export async function requireOwner(): Promise<{ userId: string } | null> {
  const authClient = createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await authClient.auth.getUser();
  if (error || !user) return null;
  return { userId: user.id };
}

export const SAVE_ERROR_MESSAGE = "No pudimos guardar el cambio. Intenta de nuevo.";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value);
}

export function unauthorizedResponse() {
  return NextResponse.json({ error: "No se encontró una sesión activa." }, { status: 401 });
}

export function saveErrorResponse() {
  return NextResponse.json({ error: SAVE_ERROR_MESSAGE }, { status: 500 });
}

// Rutas que modifican datos: solo desde nuestro propio origen.
export function forbiddenOriginResponse(request: NextRequest): NextResponse | null {
  if (getRequestOrigin(request)) return null;
  return NextResponse.json({ error: "Solicitud no permitida." }, { status: 403 });
}

export async function readJsonBody(request: NextRequest): Promise<unknown | null> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

export function serializeBenefit(benefit: Benefit) {
  return {
    id: benefit.id,
    kind: benefit.kind,
    title: benefit.title,
    value: benefit.value,
    isActive: benefit.is_active,
    sortOrder: benefit.sort_order,
  };
}

function failed(where: string, error: unknown): { ok: false; reason: "error" } {
  logServerError(`pro/owner ${where}`, error);
  return { ok: false, reason: "error" };
}

export async function getOwnerBusiness(db: Db, userId: string): Promise<Business | null> {
  const { data, error } = await db.from("businesses").select("*").eq("owner_user_id", userId).maybeSingle();
  if (error) {
    logServerError("pro/owner getOwnerBusiness", error);
    throw new Error("No se pudo leer el negocio.");
  }
  return data;
}

export async function updateOwnerBusiness(
  db: Db,
  userId: string,
  patch: BusinessPatch,
): Promise<{ ok: true; business: Business } | { ok: false; reason: OwnerFailure }> {
  const update: Database["public"]["Tables"]["businesses"]["Update"] = {};
  if (patch.name !== undefined) update.name = patch.name;
  if (patch.giro !== undefined) update.giro = patch.giro;
  if (patch.googleReviewUrl !== undefined) update.google_review_url = patch.googleReviewUrl;

  if (Object.keys(update).length === 0) {
    const current = await getOwnerBusiness(db, userId);
    return current ? { ok: true, business: current } : { ok: false, reason: "not_found" };
  }

  const { data, error } = await db
    .from("businesses")
    .update(update)
    .eq("owner_user_id", userId)
    .select("*")
    .maybeSingle();
  if (error) return failed("updateOwnerBusiness", error);
  if (!data) return { ok: false, reason: "not_found" };
  return { ok: true, business: data };
}

export async function setPlateMode(
  db: Db,
  userId: string,
  code: string,
  mode: QrMode,
): Promise<{ ok: true; mode: QrMode } | { ok: false; reason: "not_found" | "no_benefits" | "error" }> {
  const { data: plate, error: plateError } = await db
    .from("qr_codes")
    .select("id")
    .eq("code", code)
    .eq("owner_user_id", userId)
    .eq("status", "active")
    .maybeSingle();
  if (plateError) return failed("setPlateMode plate", plateError);
  if (!plate) return { ok: false, reason: "not_found" };

  if (mode === "capture") {
    const business = await getOwnerBusinessSafe(db, userId);
    if (business === "error") return { ok: false, reason: "error" };
    if (!business) return { ok: false, reason: "no_benefits" };
    const { count, error: countError } = await db
      .from("benefits")
      .select("id", { count: "exact", head: true })
      .eq("business_id", business.id)
      .eq("is_active", true);
    if (countError) return failed("setPlateMode benefits", countError);
    if (!count) return { ok: false, reason: "no_benefits" };
  }

  const { data, error } = await db.rpc("pro_set_plate_mode", { p_user_id: userId, p_code: code, p_mode: mode });
  if (error) return failed("setPlateMode rpc", error);
  const row = data?.[0];
  if (!row) return { ok: false, reason: "not_found" };
  return { ok: true, mode: row.mode === "capture" ? "capture" : "review" };
}

async function getOwnerBusinessSafe(db: Db, userId: string): Promise<Business | null | "error"> {
  try {
    return await getOwnerBusiness(db, userId);
  } catch {
    return "error";
  }
}

export async function listBenefits(db: Db, userId: string): Promise<Benefit[]> {
  const business = await getOwnerBusiness(db, userId);
  if (!business) return [];
  const { data, error } = await db
    .from("benefits")
    .select("*")
    .eq("business_id", business.id)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });
  if (error) {
    logServerError("pro/owner listBenefits", error);
    throw new Error("No se pudieron leer los beneficios.");
  }
  return data ?? [];
}

// Crea el negocio del dueño si todavía no existe (por ejemplo, prepara beneficios antes de encender).
export async function ensureBusiness(db: Db, userId: string): Promise<Business> {
  const existing = await getOwnerBusiness(db, userId);
  if (existing) return existing;

  const { data: plate, error: plateError } = await db
    .from("qr_codes")
    .select("business_name, destination_url")
    .eq("owner_user_id", userId)
    .eq("status", "active")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (plateError) logServerError("pro/owner ensureBusiness plate", plateError);
  const plateName = Array.from((plate?.business_name ?? "").trim()).slice(0, 80).join("");
  const name = Array.from(plateName).length >= 2 ? plateName : DEFAULT_BUSINESS_NAME;

  const destination = plate?.destination_url ?? null;
  const reviewUrl = destination && isHttpsUrl(destination) ? destination : null;

  const { error } = await db
    .from("businesses")
    .upsert({ owner_user_id: userId, name, google_review_url: reviewUrl }, { onConflict: "owner_user_id", ignoreDuplicates: true });
  if (error) {
    logServerError("pro/owner ensureBusiness", error);
    throw new Error("No se pudo crear el negocio.");
  }
  const created = await getOwnerBusiness(db, userId);
  if (!created) throw new Error("No se pudo crear el negocio.");
  return created;
}

export async function createBenefit(
  db: Db,
  userId: string,
  input: BenefitInput,
): Promise<{ ok: true; benefit: Benefit } | { ok: false; reason: "limit" | "error" }> {
  // Una sola transacción en la base: crea el negocio si falta, bloquea, aplica el tope e inserta.
  const { data, error } = await db.rpc("pro_create_benefit", {
    p_user_id: userId,
    p_kind: input.kind,
    p_title: input.title,
    p_value: input.value,
    p_is_active: input.isActive,
  });
  if (error) return failed("createBenefit rpc", error);
  const row = data?.[0];
  if (!row) return failed("createBenefit rpc", new Error("Respuesta vacía"));
  if (row.limit_reached) return { ok: false, reason: "limit" };
  if (!row.id) return failed("createBenefit rpc", new Error("Respuesta sin id"));

  const { data: benefit, error: readError } = await db.from("benefits").select("*").eq("id", row.id).single();
  if (readError || !benefit) return failed("createBenefit read", readError);
  return { ok: true, benefit };
}

export async function updateBenefit(
  db: Db,
  userId: string,
  benefitId: string,
  input: BenefitInput,
): Promise<{ ok: true; benefit: Benefit } | { ok: false; reason: OwnerFailure }> {
  const business = await getOwnerBusinessSafe(db, userId);
  if (business === "error") return { ok: false, reason: "error" };
  if (!business) return { ok: false, reason: "not_found" };

  const { data, error } = await db
    .from("benefits")
    .update({ kind: input.kind, title: input.title, value: input.value, is_active: input.isActive })
    .eq("id", benefitId)
    .eq("business_id", business.id)
    .select("*")
    .maybeSingle();
  if (error) return failed("updateBenefit", error);
  if (!data) return { ok: false, reason: "not_found" };
  return { ok: true, benefit: data };
}

export async function deleteBenefit(
  db: Db,
  userId: string,
  benefitId: string,
): Promise<{ ok: true } | { ok: false; reason: OwnerFailure }> {
  const business = await getOwnerBusinessSafe(db, userId);
  if (business === "error") return { ok: false, reason: "error" };
  if (!business) return { ok: false, reason: "not_found" };

  const { data, error } = await db
    .from("benefits")
    .delete()
    .eq("id", benefitId)
    .eq("business_id", business.id)
    .select("id")
    .maybeSingle();
  if (error) return failed("deleteBenefit", error);
  if (!data) return { ok: false, reason: "not_found" };
  return { ok: true };
}
