import { NextResponse, type NextRequest } from "next/server";
import { recordVisit } from "@/lib/pro/capture-server";
import { isUuid } from "@/lib/pro/owner";
import { logServerError } from "@/lib/server-log";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { bodyField, guardRequest, jsonError, SAVE_ERROR } from "../../shared";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NOT_FOUND_ERROR = "No encontramos tu registro.";

export async function POST(request: NextRequest, { params }: { params: { code: string } }) {
  const guard = await guardRequest(request, "visit", params.code, NOT_FOUND_ERROR);
  if (!guard.ok) return guard.response;

  const contactId = bodyField(guard.body, "contactId");
  if (typeof contactId !== "string" || !isUuid(contactId)) return jsonError(NOT_FOUND_ERROR, 404);

  try {
    const result = await recordVisit(createSupabaseAdminClient(), guard.code, contactId);
    if (!result.ok) {
      return result.reason === "not_found" ? jsonError(NOT_FOUND_ERROR, 404) : jsonError(SAVE_ERROR, 500);
    }
    return NextResponse.json({
      ok: true,
      name: result.name,
      benefits: result.benefits,
      googleReviewUrl: result.googleReviewUrl,
    });
  } catch (error) {
    logServerError("POST /api/pro/capture/[code]/visit", error);
    return jsonError(SAVE_ERROR, 500);
  }
}
