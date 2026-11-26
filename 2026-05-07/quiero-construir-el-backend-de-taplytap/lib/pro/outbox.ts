import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/types";
import { TEMPLATE_LANGUAGE } from "@/lib/pro/messaging";
import type { MessageSender, SendResult } from "@/lib/pro/sender";
import { logServerError } from "@/lib/server-log";

type Db = SupabaseClient<Database>;

export type DrainSummary = {
  claimed: number;
  sent: number;
  failed: number;
  retried: number;
  skipped: number;
  released: number;
};

const DEFAULT_BUDGET_MS = 40_000;

function paramsOf(value: unknown): string[] {
  return Array.isArray(value) ? value.map((item) => String(item)) : [];
}

export async function drainOutbox(
  db: Db,
  sender: MessageSender,
  opts: { limit: number; dailyCap: number; now: Date; budgetMs?: number; clock?: () => number },
): Promise<DrainSummary> {
  const summary: DrainSummary = { claimed: 0, sent: 0, failed: 0, retried: 0, skipped: 0, released: 0 };
  const clock = opts.clock ?? Date.now;
  const budgetMs = opts.budgetMs ?? DEFAULT_BUDGET_MS;
  const startedAt = clock();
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

  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index];

    if (clock() - startedAt > budgetMs) {
      // Sin tiempo: lo que no se alcanzó a intentar vuelve a la cola sin gastar intento.
      for (const pending of rows.slice(index)) {
        const { data, error: releaseError } = await db.rpc("pro_release_claim", { p_id: pending.id });
        if (releaseError) logServerError("drainOutbox pro_release_claim", releaseError);
        else if (data === true) summary.released += 1;
      }
      break;
    }

    // Última revisión de consentimiento y plan, justo antes de llamar al proveedor.
    const { data: begin, error: beginError } = await db.rpc("pro_begin_send", {
      p_id: row.id,
      p_now: new Date().toISOString(),
    });
    if (beginError) {
      // El renglón se queda en sending y vuelve a la cola solo a los 10 minutos.
      logServerError("drainOutbox pro_begin_send", beginError);
      continue;
    }
    const whatsapp = begin?.[0]?.whatsapp;
    if (!whatsapp) {
      summary.skipped += 1;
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
