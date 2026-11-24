import { NextRequest, NextResponse } from "next/server";
import { isProCaptureEnabled } from "@/lib/pro/flags";
import {
  disabledResponse,
  forbiddenOriginResponse,
  readJsonBody,
  requireOwner,
  saveErrorResponse,
  setPlateMode,
  unauthorizedResponse,
} from "@/lib/pro/owner";
import { isValidCode, normalizeCode } from "@/lib/security";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

type RouteContext = {
  params: {
    code: string;
  };
};

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  if (!isProCaptureEnabled()) return disabledResponse();

  const forbidden = forbiddenOriginResponse(request);
  if (forbidden) return forbidden;

  const owner = await requireOwner();
  if (!owner) return unauthorizedResponse();

  const code = normalizeCode(params.code);
  if (!isValidCode(code)) {
    return NextResponse.json({ error: "Código inválido." }, { status: 400 });
  }

  const body = await readJsonBody(request);
  const mode = typeof body === "object" && body !== null ? (body as { mode?: unknown }).mode : undefined;
  if (mode !== "review" && mode !== "capture") {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }

  const result = await setPlateMode(createSupabaseAdminClient(), owner.userId, code, mode);

  if (result.ok) return NextResponse.json({ ok: true, mode: result.mode });
  if (result.reason === "no_benefits") {
    return NextResponse.json({ error: "Agrega al menos un beneficio para encender." }, { status: 400 });
  }
  if (result.reason === "not_found") {
    return NextResponse.json({ error: "No tienes permiso para modificar esta placa." }, { status: 404 });
  }
  return saveErrorResponse();
}
