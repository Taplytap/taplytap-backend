import { NextRequest, NextResponse } from "next/server";
import { validateBenefit } from "@/lib/pro/capture";
import { isProCaptureEnabled } from "@/lib/pro/flags";
import {
  createBenefit,
  disabledResponse,
  forbiddenOriginResponse,
  listBenefits,
  readJsonBody,
  requireOwner,
  saveErrorResponse,
  serializeBenefit,
  unauthorizedResponse,
} from "@/lib/pro/owner";
import { logServerError } from "@/lib/server-log";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function GET() {
  if (!isProCaptureEnabled()) return disabledResponse();

  const owner = await requireOwner();
  if (!owner) return unauthorizedResponse();

  try {
    const benefits = await listBenefits(createSupabaseAdminClient(), owner.userId);
    return NextResponse.json({ benefits: benefits.map(serializeBenefit) });
  } catch (error) {
    logServerError("GET /api/dashboard/pro/benefits", error);
    return saveErrorResponse();
  }
}

export async function POST(request: NextRequest) {
  if (!isProCaptureEnabled()) return disabledResponse();

  const forbidden = forbiddenOriginResponse(request);
  if (forbidden) return forbidden;

  const owner = await requireOwner();
  if (!owner) return unauthorizedResponse();

  const parsed = validateBenefit(await readJsonBody(request));
  if (!parsed.ok) {
    return NextResponse.json({ error: "Revisa el beneficio.", errors: parsed.errors }, { status: 400 });
  }

  const result = await createBenefit(createSupabaseAdminClient(), owner.userId, parsed.data);
  if (result.ok) return NextResponse.json({ benefit: serializeBenefit(result.benefit) }, { status: 201 });
  if (result.reason === "limit") {
    return NextResponse.json({ error: "Puedes tener hasta 6 beneficios." }, { status: 400 });
  }
  return saveErrorResponse();
}
