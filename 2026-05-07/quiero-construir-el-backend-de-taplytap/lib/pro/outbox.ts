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
  errored: number;
  // Verdadero si un error de cuenta o de plantilla detuvo la corrida (lo no intentado volvió a la cola).
  halted?: boolean;
};

const DEFAULT_BUDGET_MS = 40_000;
// Esperas entre intentos de pro_mark_sent (3 intentos en total): el envío ya ocurrió, no se debe perder el registro.
const MARK_SENT_RETRY_DELAYS_MS = [100, 300];
const MAX_RECONCILE_LINES = 20;
const DEFAULT_SENDER_TIMEOUT_MS = 10_000;
// Margen sobre el tiempo máximo de un envío para no empezar uno que no cabe en el presupuesto.
const BUDGET_MARGIN_MS = 2_000;

const realSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function paramsOf(value: unknown): string[] {
  return Array.isArray(value) ? value.map((item) => String(item)) : [];
}

export async function drainOutbox(
  db: Db,
  sender: MessageSender,
  opts: {
    limit: number;
    dailyCap: number;
    now: Date;
    budgetMs?: number;
    // Tiempo máximo de un envío (el del remitente); por omisión 10 s.
    senderTimeoutMs?: number;
    clock?: () => number;
    sleep?: (ms: number) => Promise<void>;
  },
): Promise<DrainSummary> {
  const summary: DrainSummary = { claimed: 0, sent: 0, failed: 0, retried: 0, skipped: 0, released: 0, errored: 0 };
  const sleep = opts.sleep ?? realSleep;
  const clock = opts.clock ?? Date.now;
  const budgetMs = opts.budgetMs ?? DEFAULT_BUDGET_MS;
  const senderTimeoutMs = opts.senderTimeoutMs ?? DEFAULT_SENDER_TIMEOUT_MS;
  const startedAt = clock();
  // Sin tiempo para ni un solo envío: ni siquiera se toma nada de la cola.
  if (budgetMs < senderTimeoutMs + BUDGET_MARGIN_MS) return summary;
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

  // Conteos de fallos de base: se registra una sola línea por corrida y nunca datos personales.
  let beginErrors = 0;
  // Envíos ya hechos cuyo registro no se pudo guardar: se anotan (id del renglón e id del proveedor, que no
  // son datos personales) para conciliarlos a mano.
  const unrecorded: { id: string; provider: string | null }[] = [];
  let senderThrows = 0;
  let lastThrowName = "";
  let haltedBy = "";

  const markSent = async (id: string, providerMessageId: string | null): Promise<boolean | null> => {
    for (let attempt = 0; attempt <= MARK_SENT_RETRY_DELAYS_MS.length; attempt += 1) {
      const { data, error } = await db.rpc("pro_mark_sent", {
        p_id: id,
        p_provider_message_id: providerMessageId,
        p_now: nowIso,
      });
      if (!error) return data === true;
      const delay = MARK_SENT_RETRY_DELAYS_MS[attempt];
      if (delay !== undefined) await sleep(delay);
    }
    return null;
  };

  const markFailed = async (id: string, error: string, retry: boolean) => {
    const { data, error: markError } = await db.rpc("pro_mark_failed", {
      p_id: id,
      p_error: error,
      p_retry: retry,
      p_now: nowIso,
    });
    if (markError) {
      logServerError("drainOutbox pro_mark_failed", markError);
      return;
    }
    if (data === "queued") summary.retried += 1;
    else if (data === "failed") summary.failed += 1;
  };

  // Devuelve a la cola, sin gastar intento, lo que no se alcanzó a intentar.
  const releaseFrom = async (index: number) => {
    for (const pending of rows.slice(index)) {
      const { data, error: releaseError } = await db.rpc("pro_release_claim", { p_id: pending.id });
      if (releaseError) logServerError("drainOutbox pro_release_claim", releaseError);
      else if (data === true) summary.released += 1;
    }
  };

  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index];

    if (budgetMs - (clock() - startedAt) < senderTimeoutMs + BUDGET_MARGIN_MS) {
      await releaseFrom(index);
      break;
    }

    // Última revisión de consentimiento y plan, justo antes de llamar al proveedor.
    const { data: begin, error: beginError } = await db.rpc("pro_begin_send", {
      p_id: row.id,
      p_now: nowIso,
    });
    if (beginError) {
      // Un fallo de base nunca convierte un mensaje válido en fallo definitivo: se libera para la próxima corrida.
      beginErrors += 1;
      summary.errored += 1;
      const { error: releaseError } = await db.rpc("pro_release_claim", { p_id: row.id });
      if (releaseError) logServerError("drainOutbox pro_release_claim", releaseError);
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
    } catch (error) {
      senderThrows += 1;
      lastThrowName = error instanceof Error ? error.name : typeof error;
      result = { ok: false, kind: "retryable", retryable: true, error: "Error inesperado del proveedor." };
    }

    if (result.ok) {
      const marked = await markSent(row.id, result.providerMessageId);
      if (marked === null) {
        unrecorded.push({ id: row.id, provider: result.providerMessageId });
        summary.errored += 1;
      } else if (marked) summary.sent += 1;
    } else if (result.kind === "fatal") {
      // Problema de cuenta, permisos o plantilla: seguir solo gastaría intentos. Se libera este renglón y
      // todos los pendientes, y se detiene la corrida. Solo se registra estado y código, nunca datos personales.
      await releaseFrom(index);
      summary.halted = true;
      haltedBy = result.error;
      break;
    } else if (result.kind === "opted_out") {
      // El cliente dejó de recibir mensajes comerciales: se le da de baja en este negocio y se omite el renglón.
      const { error: optError } = await db.rpc("pro_opt_out", {
        p_business_id: row.business_id,
        p_whatsapp: whatsapp,
        p_now: nowIso,
      });
      if (optError) logServerError("drainOutbox pro_opt_out", new Error(`pro_opt_out falló (${optError.code ?? "sin código"})`));
      const { data: skippedRow, error: skipError } = await db.rpc("pro_skip_claimed", { p_id: row.id, p_reason: "opted_out" });
      if (skipError) logServerError("drainOutbox pro_skip_claimed", skipError);
      else if (skippedRow === true) summary.skipped += 1;
    } else {
      await markFailed(row.id, result.error, result.retryable);
    }
  }

  if (haltedBy) logServerError("drainOutbox detenido", new Error(`el proveedor rechazó el envío: ${haltedBy}`));
  if (beginErrors > 0) logServerError("drainOutbox pro_begin_send", new Error(`pro_begin_send falló en ${beginErrors} renglones`));
  for (const item of unrecorded.slice(0, MAX_RECONCILE_LINES)) {
    logServerError(
      "drainOutbox pro_mark_sent",
      new Error(`pro_mark_sent falló tras 3 intentos; conciliar renglón ${item.id} proveedor ${item.provider ?? "sin id"}`),
    );
  }
  if (unrecorded.length > MAX_RECONCILE_LINES) {
    logServerError("drainOutbox pro_mark_sent", new Error(`pro_mark_sent falló tras 3 intentos en ${unrecorded.length} renglones ya enviados`));
  }
  if (senderThrows > 0) logServerError("drainOutbox sender", new Error(`el proveedor lanzó ${senderThrows} errores (último: ${lastThrowName})`));

  return summary;
}
