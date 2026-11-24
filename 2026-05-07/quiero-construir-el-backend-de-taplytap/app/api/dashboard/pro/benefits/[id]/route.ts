import { NextRequest, NextResponse } from "next/server";
import { validateBenefit } from "@/lib/pro/capture";
import { isProCaptureEnabled } from "@/lib/pro/flags";
import {
  deleteBenefit,
  disabledResponse,
  forbiddenOriginResponse,
  isUuid,
  readJsonBody,
  requireOwner,
  saveErrorResponse,
  serializeBenefit,
  unauthorizedResponse,
  updateBenefit,
} from "@/lib/pro/owner";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

type RouteContext = {
  params: {
    id: string;
  };
};

const NOT_FOUND = { error: "No encontramos ese beneficio." };

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  if (!isProCaptureEnabled()) return disabledResponse();

  const forbidden = forbiddenOriginResponse(request);
  if (forbidden) return forbidden;

  const owner = await requireOwner();
  if (!owner) return unauthorizedResponse();
  if (!isUuid(params.id)) return NextResponse.json(NOT_FOUND, { status: 404 });

  const parsed = validateBenefit(await readJsonBody(request));
  if (!parsed.ok) {
    return NextResponse.json({ error: "Revisa el beneficio.", errors: parsed.errors }, { status: 400 });
  }

  const result = await updateBenefit(createSupabaseAdminClient(), owner.userId, params.id, parsed.data);
  if (result.ok) return NextResponse.json({ benefit: serializeBenefit(result.benefit) });
  if (result.reason === "not_found") return NextResponse.json(NOT_FOUND, { status: 404 });
  return saveErrorResponse();
}

export async function DELETE(request: NextRequest, { params }: RouteContext) {
  if (!isProCaptureEnabled()) return disabledResponse();

  const forbidden = forbiddenOriginResponse(request);
  if (forbidden) return forbidden;

  const owner = await requireOwner();
  if (!owner) return unauthorizedResponse();
  if (!isUuid(params.id)) return NextResponse.json(NOT_FOUND, { status: 404 });

  const result = await deleteBenefit(createSupabaseAdminClient(), owner.userId, params.id);
  if (result.ok) return NextResponse.json({ ok: true });
  if (result.reason === "not_found") return NextResponse.json(NOT_FOUND, { status: 404 });
  return saveErrorResponse();
}
