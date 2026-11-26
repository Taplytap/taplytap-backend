import { NextRequest, NextResponse } from "next/server";
import { isProCaptureEnabled } from "@/lib/pro/flags";
import { updateSettings, type AutomationSettings } from "@/lib/pro/messages-owner";
import {
  disabledResponse,
  forbiddenOriginResponse,
  readJsonBody,
  requireOwner,
  saveErrorResponse,
  unauthorizedResponse,
  unavailableResponse,
} from "@/lib/pro/owner";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const KEYS = ["welcomeOn", "birthdayOn", "inactiveOn"] as const;

// Solo booleanos y solo las tres llaves conocidas; cualquier otra cosa es una solicitud inválida.
function parsePatch(body: unknown): Partial<AutomationSettings> | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const record = body as Record<string, unknown>;
  const patch: Partial<AutomationSettings> = {};
  for (const [key, value] of Object.entries(record)) {
    const known = KEYS.find((k) => k === key);
    if (!known || typeof value !== "boolean") return null;
    patch[known] = value;
  }
  return Object.keys(patch).length > 0 ? patch : null;
}

export async function PATCH(request: NextRequest) {
  if (!isProCaptureEnabled()) return disabledResponse();

  const forbidden = forbiddenOriginResponse(request);
  if (forbidden) return forbidden;

  const owner = await requireOwner();
  if (!owner) return unauthorizedResponse();

  const patch = parsePatch(await readJsonBody(request));
  if (!patch) return NextResponse.json({ error: "Revisa los ajustes." }, { status: 400 });

  const result = await updateSettings(createSupabaseAdminClient(), owner.userId, patch);
  if (result.ok) return NextResponse.json({ settings: result.settings });
  if (result.reason === "invalid") return NextResponse.json({ error: result.error }, { status: 400 });
  if (result.reason === "not_found") return NextResponse.json({ error: "No encontramos tu negocio." }, { status: 404 });
  if (result.reason === "unavailable") return unavailableResponse();
  return saveErrorResponse();
}
