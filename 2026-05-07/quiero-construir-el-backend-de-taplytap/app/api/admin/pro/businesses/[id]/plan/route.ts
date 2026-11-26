import { NextRequest, NextResponse } from "next/server";
import { getAdminUser } from "@/lib/auth";
import { isPlanId, setBusinessPlan } from "@/lib/pro/admin-plans";
import { isUuid, readJsonBody, unavailableResponse } from "@/lib/pro/owner";
import { isMissingSchemaError } from "@/lib/pro/schema-guard";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getRequestOrigin } from "@/lib/security";
import { logServerError } from "@/lib/server-log";

type RouteContext = { params: { id: string } };

// Asignar plan no depende de PRO_CAPTURE_ENABLED: un administrador puede preparar planes antes de abrir Pro.
export async function PATCH(request: NextRequest, { params }: RouteContext) {
  const admin = await getAdminUser();
  if (!admin) return NextResponse.json({ error: "No autorizado." }, { status: 401 });

  if (!getRequestOrigin(request)) return NextResponse.json({ error: "Solicitud no permitida." }, { status: 403 });

  if (!isUuid(params.id)) return NextResponse.json({ error: "Negocio no encontrado." }, { status: 404 });

  const body = await readJsonBody(request);
  const plan = typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>).plan : undefined;
  if (plan !== null && !isPlanId(plan)) return NextResponse.json({ error: "Plan inválido." }, { status: 400 });

  try {
    const result = await setBusinessPlan(createSupabaseAdminClient(), params.id, plan, new Date());
    if (result.ok) return NextResponse.json({ ok: true, plan });
    if (result.reason === "not_found") return NextResponse.json({ error: "Negocio no encontrado." }, { status: 404 });
    return NextResponse.json({ error: "Plan inválido." }, { status: 400 });
  } catch (error) {
    if (isMissingSchemaError(error)) return unavailableResponse();
    logServerError("PATCH /api/admin/pro/businesses/[id]/plan", error);
    return NextResponse.json({ error: "No pudimos guardar el plan." }, { status: 500 });
  }
}
