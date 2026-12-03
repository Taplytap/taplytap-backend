import { NextRequest, NextResponse } from "next/server";
import { isProCaptureEnabled } from "@/lib/pro/flags";
import { cancelCampaign } from "@/lib/pro/messages-owner";
import {
  disabledResponse,
  forbiddenOriginResponse,
  isUuid,
  requireOwner,
  saveErrorResponse,
  unauthorizedResponse,
  unavailableResponse,
} from "@/lib/pro/owner";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

type RouteContext = {
  params: {
    id: string;
  };
};

const NOT_FOUND = { error: "No encontramos esa campaña." };

export async function DELETE(request: NextRequest, { params }: RouteContext) {
  if (!isProCaptureEnabled()) return disabledResponse();

  const forbidden = forbiddenOriginResponse(request);
  if (forbidden) return forbidden;

  const owner = await requireOwner();
  if (!owner) return unauthorizedResponse();
  if (!isUuid(params.id)) return NextResponse.json(NOT_FOUND, { status: 404 });

  const result = await cancelCampaign(createSupabaseAdminClient(), owner.userId, params.id);
  if (result.ok) return NextResponse.json({ ok: true });
  if (result.reason === "not_found") return NextResponse.json(NOT_FOUND, { status: 404 });
  if (result.reason === "unavailable") return unavailableResponse();
  return saveErrorResponse();
}
