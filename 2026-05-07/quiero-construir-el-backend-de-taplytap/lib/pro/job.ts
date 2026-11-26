import { createHash, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { enqueueBirthdays, enqueueDueCampaigns, enqueueInactive } from "@/lib/pro/enqueue";
import { messagingMode } from "@/lib/pro/messaging";
import { drainOutbox } from "@/lib/pro/outbox";
import { senderFromEnv } from "@/lib/pro/sender";
import type { Database } from "@/lib/types";
import { logServerError } from "@/lib/server-log";

type Db = SupabaseClient<Database>;

export type JobDeps = {
  env: NodeJS.ProcessEnv;
  authorization: string | null;
  getDb: () => Db;
  now: Date;
};

export type JobResult = { status: number; body: Record<string, unknown> };

const DEFAULT_DAILY_CAP = 250;
const DRAIN_LIMIT = 50;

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
    const sender = senderFromEnv(env);
    if (!sender) {
      if ((env.PRO_MESSAGING_MODE ?? "").trim().toLowerCase() === "whatsapp") {
        console.error("PRO_MESSAGING_MODE=whatsapp sin credenciales");
        return { status: 200, body: { ok: true, mode: "off", reason: "missing_credentials" } };
      }
      return { status: 200, body: { ok: true, mode: "off" } };
    }

    const db = deps.getDb();
    // Cada encolador va en su propio try/catch: si uno falla, los demás y el envío siguen.
    const mode = messagingMode(env);
    const attempt = async (name: string, run: () => Promise<number>): Promise<number> => {
      try {
        return await run();
      } catch (error) {
        logServerError(`api/jobs/pro-messages ${name}`, error);
        return 0;
      }
    };
    const enqueued = {
      birthdays: await attempt("birthdays", () => enqueueBirthdays(db, deps.now, { mode })),
      inactive: await attempt("inactive", () => enqueueInactive(db, deps.now, { mode })),
      campaigns: await attempt("campaigns", () => enqueueDueCampaigns(db, deps.now, { mode })),
    };
    const drained = await drainOutbox(db, sender, {
      limit: DRAIN_LIMIT,
      dailyCap: dailyCap(env.PRO_DAILY_RECIPIENT_CAP),
      now: deps.now,
    });
    return { status: 200, body: { ok: true, mode: messagingMode(env), enqueued, drained } };
  } catch (error) {
    logServerError("api/jobs/pro-messages", error);
    return { status: 500, body: { ok: false, error: "Falló el trabajo." } };
  }
}
