import { NextRequest, NextResponse } from "next/server";
import { toCsv } from "@/lib/pro/contacts";
import { exportContacts } from "@/lib/pro/contacts-server";
import { isProCaptureEnabled } from "@/lib/pro/flags";
import { disabledResponse, requireOwner, saveErrorResponse, unauthorizedResponse } from "@/lib/pro/owner";
import { logServerError } from "@/lib/server-log";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  if (!isProCaptureEnabled()) return disabledResponse();

  const owner = await requireOwner();
  if (!owner) return unauthorizedResponse();

  const params = request.nextUrl.searchParams;
  try {
    const rows = await exportContacts(createSupabaseAdminClient(), owner.userId, {
      q: params.get("q") ?? "",
      segment: params.get("segmento") ?? "todos",
    });
    return new NextResponse(toCsv(rows), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="clientes.csv"',
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    logServerError("GET /api/dashboard/pro/contacts/export", error);
    return saveErrorResponse();
  }
}
