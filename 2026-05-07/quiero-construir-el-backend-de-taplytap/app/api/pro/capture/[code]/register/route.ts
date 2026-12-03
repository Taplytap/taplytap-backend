import { NextResponse, type NextRequest } from "next/server";
import { validateCapture } from "@/lib/pro/capture";
import { registerContact } from "@/lib/pro/capture-server";
import { logServerError } from "@/lib/server-log";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { guardRequest, jsonError, NOT_RECEIVING_ERROR, SAVE_ERROR } from "../../shared";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest, { params }: { params: { code: string } }) {
  const guard = await guardRequest(request, "register", params.code, NOT_RECEIVING_ERROR);
  if (!guard.ok) return guard.response;

  const validated = validateCapture(guard.body, new Date());
  if (!validated.ok) return NextResponse.json({ ok: false, errors: validated.errors }, { status: 400 });
  // Campo trampa lleno: parece éxito, pero no se guarda nada ni se entrega ningún beneficio.
  if (validated.honeypot) return NextResponse.json({ ok: true, contactId: null, benefits: [] });

  try {
    const result = await registerContact(createSupabaseAdminClient(), guard.code, validated.data);
    if (!result.ok) {
      return result.reason === "not_found" ? jsonError(NOT_RECEIVING_ERROR, 404) : jsonError(SAVE_ERROR, 500);
    }
    return NextResponse.json({ ok: true, contactId: result.contactId, benefits: result.benefits });
  } catch (error) {
    logServerError("POST /api/pro/capture/[code]/register", error);
    return jsonError(SAVE_ERROR, 500);
  }
}
