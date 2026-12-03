import { createHash, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { completeCampaigns, enqueueBirthdays, enqueueDueCampaigns, enqueueInactive } from "@/lib/pro/enqueue";
import { messagingMode } from "@/lib/pro/messaging";
import { drainOutbox, type DrainSummary } from "@/lib/pro/outbox";
import { purgeOldWebhookData } from "@/lib/pro/whatsapp-webhook";
import { senderFromEnv, type MessageSender } from "@/lib/pro/sender";
import type { Database } from "@/lib/types";
import { logServerError } from "@/lib/server-log";

type Db = SupabaseClient<Database>;

export type JobDeps = {
  env: NodeJS.ProcessEnv;
  authorization: string | null;
  getDb: () => Db;
  now: Date;
  // Reloj en ms (por omisión Date.now); se inyecta en pruebas para controlar el presupuesto de tiempo.
  clock?: () => number;
  // Remitente a usar en vez del que sale del entorno (pruebas).
  sender?: MessageSender | null;
};

export type JobResult = { status: number; body: Record<string, unknown> };

const DEFAULT_DAILY_CAP = 250;
const DRAIN_LIMIT = 50;
// Presupuesto total de una corrida (la ruta permite 60 s): primero se envía, luego se revisa y encola
// con un límite propio, y lo que quede se usa para enviar lo recién encolado.
const TOTAL_BUDGET_MS = 45_000;
const FIRST_DRAIN_MS = 20_000;
const ENQUEUE_MS = 15_000;
const MIN_SECOND_DRAIN_MS = 3_000;

const EMPTY_DRAIN: DrainSummary = { claimed: 0, sent: 0, failed: 0, retried: 0, skipped: 0, released: 0, errored: 0 };

function addDrains(a: DrainSummary, b: DrainSummary): DrainSummary {
  return {
    claimed: a.claimed + b.claimed,
    sent: a.sent + b.sent,
    failed: a.failed + b.failed,
    retried: a.retried + b.retried,
    skipped: a.skipped + b.skipped,
    released: a.released + b.released,
    errored: a.errored + b.errored,
    ...(a.halted || b.halted ? { halted: true } : {}),
  };
}

// Se comparan los hashes SHA-256 de ambos lados: mismas longitudes siempre, sin filtrar la del secreto.
function isAuthorized(header: string | null, secret: string): boolean {
  if (!header) return false;
  const given = createHash("sha256").update(header).digest();
  const expected = createHash("sha256").update(`Bearer ${secret}`).digest();
  return timingSafeEqual(given, expected);
}

function dailyCap(raw: string | undefined): number {
  const value = Number(raw);
  return raw && Number.isInteger(value) && value > 0 ? value : DEFAULT_DAILY_CAP;
}

export async function runMessagesJob(deps: JobDeps): Promise<JobResult> {
  const { env } = deps;
  const secret = env.CRON_SECRET?.trim();
  if (!secret) return { status: 503, body: { ok: false, error: "No configurado." } };
  if (!isAuthorized(deps.authorization, secret)) return { status: 401, body: { ok: false, error: "No autorizado." } };

  try {
    const sender = deps.sender === undefined ? senderFromEnv(env) : deps.sender;
    if (!sender) {
      if (messagingMode(env) === "whatsapp") {
        console.error("PRO_MESSAGING_MODE=whatsapp sin credenciales");
        return { status: 200, body: { ok: true, mode: "off", reason: "missing_credentials" } };
      }
      return { status: 200, body: { ok: true, mode: "off" } };
    }

    const db = deps.getDb();
    const clock = deps.clock ?? Date.now;
    const startedAt = clock();
    const drainBase = { limit: DRAIN_LIMIT, dailyCap: dailyCap(env.PRO_DAILY_RECIPIENT_CAP), now: deps.now, clock };

    // 1) Primero se envía lo que ya estaba en cola: revisar a todos los contactos nunca debe retrasarlo.
    const firstDrain = await drainOutbox(db, sender, { ...drainBase, budgetMs: FIRST_DRAIN_MS });

    // Un error de cuenta, permisos o plantilla detiene todo: ni se encola ni se vuelve a intentar enviar.
    if (firstDrain.halted) {
      return { status: 200, body: { ok: true, mode: messagingMode(env), halted: true, drained: firstDrain } };
    }

    // 2) Encoladores con un límite de tiempo compartido. Cada uno va en su propio try/catch: si uno
    // falla, los demás y el envío siguen.
    const mode = messagingMode(env);
    const attempt = async (name: string, run: () => Promise<number>): Promise<number> => {
      try {
        return await run();
      } catch (error) {
        logServerError(`api/jobs/pro-messages ${name}`, error);
        return 0;
      }
    };
    const enqueueOpts = { mode, deadline: clock() + ENQUEUE_MS, clock };
    const enqueued = {
      birthdays: await attempt("birthdays", () => enqueueBirthdays(db, deps.now, enqueueOpts)),
      inactive: await attempt("inactive", () => enqueueInactive(db, deps.now, enqueueOpts)),
      campaigns: await attempt("campaigns", () => enqueueDueCampaigns(db, deps.now, enqueueOpts)),
    };

    // 3) Con el tiempo que queda se envía lo recién encolado (si queda poco, la próxima corrida lo hace).
    const left = TOTAL_BUDGET_MS - (clock() - startedAt);
    const secondDrain = left >= MIN_SECOND_DRAIN_MS ? await drainOutbox(db, sender, { ...drainBase, budgetMs: left }) : EMPTY_DRAIN;

    // Limpieza de los registros del webhook (más de 30 días): una vez por corrida, sin afectar nada más.
    await attempt("purge webhook data", async () => {
      await purgeOldWebhookData(db, deps.now);
      return 0;
    });

    const campaignsCompleted = await attempt("complete campaigns", () => completeCampaigns(db, deps.now));
    return {
      status: 200,
      body: { ok: true, mode: messagingMode(env), enqueued, drained: addDrains(firstDrain, secondDrain), campaignsCompleted },
    };
  } catch (error) {
    logServerError("api/jobs/pro-messages", error);
    return { status: 500, body: { ok: false, error: "Falló el trabajo." } };
  }
}
