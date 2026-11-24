import { NextRequest, NextResponse } from "next/server";
import { validateBusinessPatch } from "@/lib/pro/business-input";
import {
  forbiddenOriginResponse,
  getOwnerBusiness,
  readJsonBody,
  requireOwner,
  saveErrorResponse,
  unauthorizedResponse,
  updateOwnerBusiness,
} from "@/lib/pro/owner";
import { logServerError } from "@/lib/server-log";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { Business } from "@/lib/types";

function serialize(business: Business) {
  return {
    id: business.id,
    name: business.name,
    giro: business.giro,
    googleReviewUrl: business.google_review_url,
  };
}

export async function GET() {
  const owner = await requireOwner();
  if (!owner) return unauthorizedResponse();

  try {
    const business = await getOwnerBusiness(createSupabaseAdminClient(), owner.userId);
    return NextResponse.json({ business: business ? serialize(business) : null });
  } catch (error) {
    logServerError("GET /api/dashboard/pro/business", error);
    return saveErrorResponse();
  }
}

export async function PATCH(request: NextRequest) {
  const forbidden = forbiddenOriginResponse(request);
  if (forbidden) return forbidden;

  const owner = await requireOwner();
  if (!owner) return unauthorizedResponse();

  const body = await readJsonBody(request);
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }
  const parsed = validateBusinessPatch(body);
  if (!parsed.ok) {
    const error = parsed.errors.name ?? parsed.errors.googleReviewUrl ?? "Solicitud inválida.";
    return NextResponse.json({ error }, { status: 400 });
  }

  const result = await updateOwnerBusiness(createSupabaseAdminClient(), owner.userId, parsed.patch);
  if (result.ok) return NextResponse.json({ business: serialize(result.business) });
  if (result.reason === "not_found") {
    return NextResponse.json({ error: "Todavía no tienes un negocio." }, { status: 404 });
  }
  return saveErrorResponse();
}
