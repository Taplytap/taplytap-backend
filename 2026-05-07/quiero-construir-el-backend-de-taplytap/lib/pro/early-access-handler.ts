import { validateEarlyAccess, type EarlyAccessErrors } from "@/lib/pro/early-access";

export type EarlyAccessRow = {
  business_name: string;
  whatsapp: string;
  plate_code: string | null;
  goal: string;
  plan: string;
  source: string;
  has_plate: boolean;
  utm: Record<string, string>;
  user_agent: string | null;
  ip_hash: string | null;
};

export type EarlyAccessDeps = {
  now(): Date;
  countRecentByIp(ipHash: string, sinceIso: string): Promise<number>;
  existsRecentByWhatsapp(whatsapp: string, sinceIso: string): Promise<boolean>;
  insert(row: EarlyAccessRow): Promise<void>;
};

export type EarlyAccessResponse =
  | { status: 200; body: { ok: true } }
  | { status: 400; body: { ok: false; errors: EarlyAccessErrors } }
  | { status: 429; body: { ok: false; error: string } };

const IP_WINDOW_MS = 60 * 60 * 1000;
const IP_MAX_PER_WINDOW = 5;
const DUPLICATE_WINDOW_MS = 10 * 60 * 1000;

export async function handleEarlyAccess(
  body: unknown,
  meta: { ipHash: string | null; userAgent: string | null },
  deps: EarlyAccessDeps
): Promise<EarlyAccessResponse> {
  const result = validateEarlyAccess(body);
  if (!result.ok) return { status: 400, body: { ok: false, errors: result.errors } };
  if (result.honeypot) return { status: 200, body: { ok: true } };

  const nowMs = deps.now().getTime();

  if (meta.ipHash) {
    const sinceIso = new Date(nowMs - IP_WINDOW_MS).toISOString();
    const count = await deps.countRecentByIp(meta.ipHash, sinceIso);
    if (count > IP_MAX_PER_WINDOW) {
      return { status: 429, body: { ok: false, error: "Demasiados intentos. Prueba más tarde." } };
    }
  }

  const { lead } = result;
  const duplicateSinceIso = new Date(nowMs - DUPLICATE_WINDOW_MS).toISOString();
  if (await deps.existsRecentByWhatsapp(lead.whatsapp, duplicateSinceIso)) {
    return { status: 200, body: { ok: true } };
  }

  await deps.insert({
    business_name: lead.businessName,
    whatsapp: lead.whatsapp,
    plate_code: lead.plateCode,
    goal: lead.goal,
    plan: lead.plan,
    source: lead.source,
    has_plate: lead.hasPlate,
    utm: lead.utm,
    user_agent: meta.userAgent,
    ip_hash: meta.ipHash,
  });
  return { status: 200, body: { ok: true } };
}
