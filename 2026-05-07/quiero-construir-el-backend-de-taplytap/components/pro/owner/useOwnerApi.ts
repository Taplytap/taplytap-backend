"use client";

import { useRouter } from "next/navigation";
import { useCallback } from "react";

export const NETWORK_ERROR = "No pudimos conectar. Revisa tu internet e intenta de nuevo.";

export type ApiResult =
  | { ok: true; data: Record<string, unknown> }
  | { ok: false; status: number; error: string; fieldErrors: Record<string, string> };

type Method = "POST" | "PATCH" | "DELETE";

function readFieldErrors(value: unknown): Record<string, string> {
  if (typeof value !== "object" || value === null) return {};
  const out: Record<string, string> = {};
  for (const [key, message] of Object.entries(value)) {
    if (typeof message === "string") out[key] = message;
  }
  return out;
}

// Llamadas del panel del dueño a su propia API (mismo origen). 401 manda a iniciar sesión;
// cualquier éxito refresca los datos del servidor, que siguen siendo la fuente de verdad.
export function useOwnerApi() {
  const router = useRouter();

  return useCallback(
    async (method: Method, url: string, body?: unknown): Promise<ApiResult> => {
      let response: Response;
      try {
        response = await fetch(url, {
          method,
          credentials: "same-origin",
          headers: body === undefined ? undefined : { "Content-Type": "application/json" },
          body: body === undefined ? undefined : JSON.stringify(body),
        });
      } catch {
        return { ok: false, status: 0, error: NETWORK_ERROR, fieldErrors: {} };
      }

      if (response.status === 401) {
        window.location.assign("/login");
        return { ok: false, status: 401, error: "", fieldErrors: {} };
      }

      const payload: unknown = await response.json().catch(() => null);
      const data = typeof payload === "object" && payload !== null ? (payload as Record<string, unknown>) : {};

      if (!response.ok) {
        const error = typeof data.error === "string" ? data.error : "No pudimos guardar el cambio. Intenta de nuevo.";
        return { ok: false, status: response.status, error, fieldErrors: readFieldErrors(data.errors) };
      }

      router.refresh();
      return { ok: true, data };
    },
    [router],
  );
}
