import { returningStep, type BenefitKind } from "@/lib/pro/capture";

// Lo que el teléfono del comensal recuerda de su registro en una placa (localStorage).
export type StoredVisitor = { contactId: string; name: string; lastSeen: string };
export type CaptureStep = "form" | "benefits" | "review";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function storageKey(code: string): string {
  return `tt_capture_${code}`;
}

export function parseStoredVisitor(raw: string | null): StoredVisitor | null {
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
  const { contactId, name, lastSeen } = parsed as Record<string, unknown>;
  if (typeof contactId !== "string" || !UUID_PATTERN.test(contactId)) return null;
  if (typeof name !== "string" || typeof lastSeen !== "string") return null;
  return { contactId, name, lastSeen };
}

export function initialStep(stored: StoredVisitor | null, nowMs: number): CaptureStep {
  if (!stored) return "form";
  return returningStep(stored.lastSeen, nowMs);
}

// Beneficio completo tal como lo entregan /register y /visit (solo después del registro).
export type RevealedBenefit = { id: string; kind: BenefitKind; title: string; value: string };

const KINDS: readonly BenefitKind[] = ["wifi", "menu", "cupon", "otro"];

export function parseRevealedBenefits(input: unknown): RevealedBenefit[] {
  if (!Array.isArray(input)) return [];
  const out: RevealedBenefit[] = [];
  for (const item of input) {
    if (typeof item !== "object" || item === null) continue;
    const { id, kind, title, value } = item as Record<string, unknown>;
    const knownKind = KINDS.find((k) => k === kind);
    if (typeof id !== "string" || !knownKind || typeof title !== "string" || typeof value !== "string") continue;
    out.push({ id, kind: knownKind, title, value });
  }
  return out;
}

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? "";
}
