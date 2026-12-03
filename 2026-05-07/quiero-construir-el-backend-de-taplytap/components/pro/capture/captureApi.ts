import { parseStoredVisitor, storageKey, type StoredVisitor } from "@/lib/pro/capture-visitor";

// Llamadas a /api/pro/capture/[code]/* y acceso a localStorage que nunca truenan.

const TIMEOUT_MS = 15000;
export const GENERIC_ERROR = "No pudimos guardar tu registro. Intenta de nuevo.";

export type ApiResult = { status: number; data: Record<string, unknown> | null };

export function readRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

export function readText(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() !== "" ? value : undefined;
}

// status 0 = sin respuesta (red caída, tiempo agotado o cancelado).
export async function postCapture(code: string, route: "register" | "visit" | "feedback", body: unknown, signal?: AbortSignal): Promise<ApiResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const onAbort = () => controller.abort();
  signal?.addEventListener("abort", onAbort);
  try {
    const response = await fetch(`/api/pro/capture/${encodeURIComponent(code)}/${route}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    let data: Record<string, unknown> | null = null;
    try {
      data = readRecord(await response.json());
    } catch {
      data = null;
    }
    return { status: response.status, data };
  } catch {
    return { status: 0, data: null };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}

export function loadVisitor(code: string): StoredVisitor | null {
  try {
    return parseStoredVisitor(window.localStorage.getItem(storageKey(code)));
  } catch {
    return null;
  }
}

export function saveVisitor(code: string, contactId: string, name: string) {
  const entry: StoredVisitor = { contactId, name, lastSeen: new Date().toISOString() };
  try {
    window.localStorage.setItem(storageKey(code), JSON.stringify(entry));
  } catch {
    // Modo privado o almacenamiento lleno: la próxima visita será como la primera.
  }
}

export function forgetVisitor(code: string) {
  try {
    window.localStorage.removeItem(storageKey(code));
  } catch {
    // Igual que arriba.
  }
}
