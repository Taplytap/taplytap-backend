import { NextRequest, NextResponse } from "next/server";
import { handleEarlyAccess, type EarlyAccessDeps } from "@/lib/pro/early-access-handler";
import { getClientIp, getRequestOrigin, hashIp } from "@/lib/security";
import { logServerError } from "@/lib/server-log";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SAVE_ERROR = "No pudimos guardar tu registro. Intenta de nuevo.";

export async function POST(request: NextRequest) {
  if (!getRequestOrigin(request)) {
    return NextResponse.json({ ok: false, error: "Solicitud no permitida." }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, errors: {} }, { status: 400 });
  }

  try {
    const supabase = createSupabaseAdminClient();
    const deps: EarlyAccessDeps = {
      now: () => new Date(),
      async countRecentByIp(ipHash, sinceIso) {
        const { count, error } = await supabase
          .from("pro_early_access")
          .select("id", { count: "exact", head: true })
          .eq("ip_hash", ipHash)
          .gte("created_at", sinceIso);
        if (error) throw error;
        return count ?? 0;
      },
      async existsRecentByWhatsapp(whatsapp, sinceIso) {
        const { data, error } = await supabase
          .from("pro_early_access")
          .select("id")
          .eq("whatsapp", whatsapp)
          .gte("created_at", sinceIso)
          .limit(1);
        if (error) throw error;
        return (data ?? []).length > 0;
      },
      async insert(row) {
        const { error } = await supabase.from("pro_early_access").insert(row);
        if (error) throw error;
      },
    };

    const result = await handleEarlyAccess(
      body,
      {
        ipHash: hashIp(getClientIp(request)),
        userAgent: request.headers.get("user-agent"),
      },
      deps
    );
    return NextResponse.json(result.body, { status: result.status });
  } catch (error) {
    logServerError("POST /api/pro/early-access", error);
    return NextResponse.json({ ok: false, error: SAVE_ERROR }, { status: 500 });
  }
}
