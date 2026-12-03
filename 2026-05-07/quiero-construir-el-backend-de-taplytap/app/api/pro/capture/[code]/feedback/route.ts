import { NextResponse, type NextRequest } from "next/server";
import { hasInvalidText } from "@/lib/pro/capture";
import { saveFeedback } from "@/lib/pro/capture-server";
import { isUuid } from "@/lib/pro/owner";
import { logServerError } from "@/lib/server-log";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { bodyField, guardRequest, jsonError, NOT_RECEIVING_ERROR, SAVE_ERROR } from "../../shared";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_MESSAGE_LENGTH = 1200;

export async function POST(request: NextRequest, { params }: { params: { code: string } }) {
  const guard = await guardRequest(request, "feedback", params.code, NOT_RECEIVING_ERROR);
  if (!guard.ok) return guard.response;

  const rating = bodyField(guard.body, "rating");
  if (typeof rating !== "number" || !Number.isInteger(rating) || rating < 1 || rating > 5) {
    return jsonError("Elige una calificación del 1 al 5.", 400);
  }

  const rawMessage = bodyField(guard.body, "message");
  if (rawMessage !== undefined && rawMessage !== null && typeof rawMessage !== "string") {
    return jsonError("Revisa tu comentario.", 400);
  }
  const trimmed = typeof rawMessage === "string" ? rawMessage.trim() : "";
  if (Array.from(trimmed).length > MAX_MESSAGE_LENGTH) return jsonError("Tu comentario es muy largo.", 400);

  if (hasInvalidText(trimmed, true)) return jsonError("Tu comentario tiene caracteres no válidos.", 400);

  const rawContactId = bodyField(guard.body, "contactId");
  const contactId = typeof rawContactId === "string" && isUuid(rawContactId) ? rawContactId : null;

  try {
    const result = await saveFeedback(createSupabaseAdminClient(), guard.code, {
      contactId,
      rating,
      message: trimmed === "" ? null : trimmed,
    });
    if (!result.ok) {
      return result.reason === "not_found" ? jsonError(NOT_RECEIVING_ERROR, 404) : jsonError(SAVE_ERROR, 500);
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    logServerError("POST /api/pro/capture/[code]/feedback", error);
    return jsonError(SAVE_ERROR, 500);
  }
}
