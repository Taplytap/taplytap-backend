import { NextRequest, NextResponse } from "next/server";
import { runMessagesJob } from "@/lib/pro/job";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function handle(request: NextRequest) {
  const result = await runMessagesJob({
    env: process.env,
    authorization: request.headers.get("authorization"),
    getDb: createSupabaseAdminClient,
    now: new Date(),
  });
  return NextResponse.json(result.body, { status: result.status });
}

export const GET = handle;
export const POST = handle;
