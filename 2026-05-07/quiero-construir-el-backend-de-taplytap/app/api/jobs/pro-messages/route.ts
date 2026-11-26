import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { messagingMode } from "@/lib/pro/messaging";
import { drainOutbox } from "@/lib/pro/outbox";
import { senderFromEnv } from "@/lib/pro/sender";
import { logServerError } from "@/lib/server-log";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const DEFAULT_DAILY_CAP = 250;
const DRAIN_LIMIT = 50;

function isAuthorized(header: string | null, secret: string): boolean {
  if (!header) return false;
  const given = Buffer.from(header);
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

function dailyCap(raw: string | undefined): number {
  const value = Number(raw);
  return raw && Number.isInteger(value) && value > 0 ? value : DEFAULT_DAILY_CAP;
}

async function handle(request: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) {
    return NextResponse.json({ ok: false, error: "No configurado." }, { status: 503 });
  }
  if (!isAuthorized(request.headers.get("authorization"), secret)) {
    return NextResponse.json({ ok: false, error: "No autorizado." }, { status: 401 });
  }

  try {
    const sender = senderFromEnv(process.env);
    if (!sender) return NextResponse.json({ ok: true, mode: "off" });

    const db = createSupabaseAdminClient();
    const drained = await drainOutbox(db, sender, {
      limit: DRAIN_LIMIT,
      dailyCap: dailyCap(process.env.PRO_DAILY_RECIPIENT_CAP),
      now: new Date(),
    });
    // `enqueued` lo llena la tarea 4 (encoladores de cumpleaños, inactivos y campañas).
    return NextResponse.json({ ok: true, mode: messagingMode(process.env), enqueued: {}, drained });
  } catch (error) {
    logServerError("api/jobs/pro-messages", error);
    return NextResponse.json({ ok: false, error: "Falló el trabajo." }, { status: 500 });
  }
}

export const GET = handle;
export const POST = handle;
