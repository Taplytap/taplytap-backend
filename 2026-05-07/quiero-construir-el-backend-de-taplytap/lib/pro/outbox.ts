import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/types";
import { TEMPLATE_LANGUAGE } from "@/lib/pro/messaging";
import type { MessageSender, SendResult } from "@/lib/pro/sender";
import { logServerError } from "@/lib/server-log";

type Db = SupabaseClient<Database>;

export type DrainSummary = { claimed: number; sent: number; failed: number; retried: number };

function paramsOf(value: unknown): string[] {
  return Array.isArray(value) ? value.map((item) => String(item)) : [];
}

export async function drainOutbox(
  db: Db,
  sender: MessageSender,
  opts: { limit: number; dailyCap: number; now: Date },
): Promise<DrainSummary> {
  const summary: DrainSummary = { claimed: 0, sent: 0, failed: 0, retried: 0 };
  const nowIso = opts.now.toISOString();

  const { data: claimed, error: claimError } = await db.rpc("pro_claim_outbox", {
    p_limit: opts.limit,
    p_daily_cap: opts.dailyCap,
    p_now: nowIso,
  });
  if (claimError) throw claimError;

  const rows = claimed ?? [];
  summary.claimed = rows.length;
  if (rows.length === 0) return summary;

  const whatsappById = new Map<string, string>();
  const { data: contacts, error: contactsError } = await db
    .from("contacts")
    .select("id, whatsapp")
    .in("id", Array.from(new Set(rows.map((row) => row.contact_id))));
  if (contactsError) logServerError("drainOutbox contacts", contactsError);
  for (const contact of contacts ?? []) whatsappById.set(contact.id, contact.whatsapp);

  const markFailed = async (id: string, error: string, retry: boolean) => {
    const { data, error: markError } = await db.rpc("pro_mark_failed", {
      p_id: id,
      p_error: error,
      p_retry: retry,
      p_now: new Date().toISOString(),
    });
    if (markError) {
      logServerError("drainOutbox pro_mark_failed", markError);
      return;
    }
    if (data === "queued") summary.retried += 1;
    else if (data === "failed") summary.failed += 1;
  };

  for (const row of rows) {
    const whatsapp = whatsappById.get(row.contact_id);
    if (!whatsapp) {
      await markFailed(row.id, "Contacto no disponible.", false);
      continue;
    }

    let result: SendResult;
    try {
      result = await sender.sendTemplate({
        to: whatsapp,
        templateName: row.template_name,
        languageCode: TEMPLATE_LANGUAGE,
        params: paramsOf(row.template_params),
      });
    } catch {
      result = { ok: false, retryable: true, error: "Error inesperado del proveedor." };
    }

    if (result.ok) {
      const { data, error: markError } = await db.rpc("pro_mark_sent", {
        p_id: row.id,
        p_provider_message_id: result.providerMessageId,
        p_now: new Date().toISOString(),
      });
      if (markError) logServerError("drainOutbox pro_mark_sent", markError);
      else if (data === true) summary.sent += 1;
    } else {
      await markFailed(row.id, result.error, result.retryable);
    }
  }

  return summary;
}
