import { NextRequest, NextResponse } from "next/server";
import { isProCaptureEnabled } from "@/lib/pro/flags";
import { isMissingSchemaError } from "@/lib/pro/schema-guard";
import { messagingMode } from "@/lib/pro/messaging";
import { WINDOW_ERROR, createCampaign, listCampaigns } from "@/lib/pro/messages-owner";
import {
  disabledResponse,
  forbiddenOriginResponse,
  readJsonBody,
  unavailableResponse,
  requireOwner,
  saveErrorResponse,
  unauthorizedResponse,
} from "@/lib/pro/owner";
import { logServerError } from "@/lib/server-log";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function GET() {
  if (!isProCaptureEnabled()) return disabledResponse();

  const owner = await requireOwner();
  if (!owner) return unauthorizedResponse();

  try {
    const campaigns = await listCampaigns(createSupabaseAdminClient(), owner.userId);
    return NextResponse.json({ campaigns });
  } catch (error) {
    if (isMissingSchemaError(error)) return unavailableResponse();
    logServerError("GET /api/dashboard/pro/messages/campaigns", error);
    return saveErrorResponse();
  }
}

export async function POST(request: NextRequest) {
  if (!isProCaptureEnabled()) return disabledResponse();

  const forbidden = forbiddenOriginResponse(request);
  if (forbidden) return forbidden;

  const owner = await requireOwner();
  if (!owner) return unauthorizedResponse();

  const body = await readJsonBody(request);
  const record = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  let scheduledFor: Date | null = null;
  if (record.scheduledFor !== undefined && record.scheduledFor !== null) {
    scheduledFor = typeof record.scheduledFor === "string" ? new Date(record.scheduledFor) : new Date(Number.NaN);
    if (Number.isNaN(scheduledFor.getTime())) return NextResponse.json({ error: WINDOW_ERROR }, { status: 400 });
  }
  const segment = typeof record.segment === "string" ? record.segment : "";

  const result = await createCampaign(
    createSupabaseAdminClient(),
    owner.userId,
    { segment, text: record.text, scheduledFor },
    new Date(),
    messagingMode(process.env),
  );
  if (result.ok) return NextResponse.json({ campaign: result.campaign }, { status: 201 });
  if (result.reason === "invalid") return NextResponse.json({ error: result.error }, { status: 400 });
  if (result.reason === "not_found") return NextResponse.json({ error: "No encontramos tu negocio." }, { status: 404 });
  if (result.reason === "unavailable") return unavailableResponse();
  return saveErrorResponse();
}
