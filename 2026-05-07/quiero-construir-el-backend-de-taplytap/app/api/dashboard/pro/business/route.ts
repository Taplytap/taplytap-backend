import { NextRequest, NextResponse } from "next/server";
import { parseGiro } from "@/lib/pro/giros";
import {
  forbiddenOriginResponse,
  getOwnerBusiness,
  readJsonBody,
  requireOwner,
  saveErrorResponse,
  unauthorizedResponse,
  updateOwnerBusiness,
  type BusinessPatch,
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

function isHttpsUrl(value: string): boolean {
  if (/\s/.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname.length > 0;
  } catch {
    return false;
  }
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
  const raw = body as Record<string, unknown>;
  const patch: BusinessPatch = {};

  if ("name" in raw) {
    const name = typeof raw.name === "string" ? raw.name.trim() : "";
    const length = Array.from(name).length;
    if (length < 2 || length > 80) {
      return NextResponse.json({ error: "Escribe el nombre de tu negocio." }, { status: 400 });
    }
    patch.name = name;
  }

  if ("giro" in raw) patch.giro = parseGiro(raw.giro);

  if ("googleReviewUrl" in raw) {
    const value = raw.googleReviewUrl;
    if (value === null || (typeof value === "string" && value.trim() === "")) {
      patch.googleReviewUrl = null;
    } else if (typeof value === "string" && isHttpsUrl(value.trim())) {
      patch.googleReviewUrl = value.trim();
    } else {
      return NextResponse.json({ error: "Pega un enlace que empiece con https://" }, { status: 400 });
    }
  }

  const result = await updateOwnerBusiness(createSupabaseAdminClient(), owner.userId, patch);
  if (result.ok) return NextResponse.json({ business: serialize(result.business) });
  if (result.reason === "not_found") {
    return NextResponse.json({ error: "Todavía no tienes un negocio." }, { status: 404 });
  }
  return saveErrorResponse();
}
