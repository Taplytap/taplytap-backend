import type { SupabaseClient } from "@supabase/supabase-js";
import { MX_TIME_ZONE, zonedParts } from "@/lib/pro/contacts";
import { monthlyCap } from "@/lib/pro/messaging";
import { isUuid } from "@/lib/pro/owner";
import type { PlanId } from "@/lib/pro/plans";
import type { Database } from "@/lib/types";

// Error de base con su código (sin el mensaje original) para poder reconocer migraciones sin aplicar.
function dbError(where: string, error: { code?: string }): Error {
  return Object.assign(new Error(`${where} falló`), { code: error.code });
}

// Pantalla de administración de planes. Solo con el cliente admin y sin sesión: quien llama ya validó
// que es administrador.

type Db = SupabaseClient<Database>;

export type AdminBusinessRow = {
  id: string;
  name: string;
  ownerEmail: string | null;
  platesOn: number;
  contacts: number;
  plan: PlanId | null;
  planSetAt: string | null;
  sentThisMonth: number;
  cap: number;
};

const MAX_BUSINESSES = 200;
const PLAN_IDS: readonly PlanId[] = ["basico", "intermedio", "pro"];

export function isPlanId(value: unknown): value is PlanId {
  return typeof value === "string" && (PLAN_IDS as readonly string[]).includes(value);
}

function monthKey(now: Date): string {
  const { year, month } = zonedParts(now, MX_TIME_ZONE);
  return `${year}-${String(month).padStart(2, "0")}-01`;
}

export async function listBusinessesForAdmin(db: Db, now: Date): Promise<AdminBusinessRow[]> {
  const { data: businesses, error } = await db
    .from("businesses")
    .select("id, name, owner_user_id, plan, plan_set_at")
    .order("name", { ascending: true })
    .limit(MAX_BUSINESSES);
  if (error) throw dbError("listBusinessesForAdmin", error);

  const month = monthKey(now);
  const rows = await Promise.all(
    (businesses ?? []).map(async (business): Promise<AdminBusinessRow> => {
      const [owner, plates, contacts, usage] = await Promise.all([
        db.auth.admin.getUserById(business.owner_user_id),
        db.from("qr_codes").select("id", { count: "exact", head: true }).eq("owner_user_id", business.owner_user_id).eq("mode", "capture"),
        db.from("contacts").select("id", { count: "exact", head: true }).eq("business_id", business.id),
        db.from("message_usage").select("sent").eq("business_id", business.id).eq("month", month).maybeSingle(),
      ]);
      const plan = isPlanId(business.plan) ? business.plan : null;
      return {
        id: business.id,
        name: business.name,
        ownerEmail: owner.data.user?.email ?? null,
        platesOn: plates.count ?? 0,
        contacts: contacts.count ?? 0,
        plan,
        planSetAt: business.plan_set_at,
        sentThisMonth: usage.data?.sent ?? 0,
        cap: monthlyCap(plan),
      };
    }),
  );
  return rows;
}

export async function setBusinessPlan(
  db: Db,
  businessId: string,
  plan: PlanId | null,
  now: Date,
): Promise<{ ok: true } | { ok: false; reason: "not_found" | "invalid_plan" }> {
  if (plan !== null && !isPlanId(plan)) return { ok: false, reason: "invalid_plan" };
  if (!isUuid(businessId)) return { ok: false, reason: "not_found" };
  const { data, error } = await db
    .from("businesses")
    .update({ plan, plan_set_at: now.toISOString() })
    .eq("id", businessId)
    .select("id");
  if (error) throw dbError("setBusinessPlan", error);
  if (!data || data.length === 0) return { ok: false, reason: "not_found" };
  return { ok: true };
}
