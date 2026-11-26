"use client";

import { useMemo } from "react";
import type { AutomationSettings } from "@/lib/pro/messages-owner";
import type { ContactSegment } from "@/lib/pro/contacts";
import { useOwnerApi, type ApiResult } from "../useOwnerApi";

const BASE = "/api/dashboard/pro/messages";

// Llamadas de la pantalla de mensajes. Cada éxito refresca la página del servidor (useOwnerApi),
// así el uso del mes, el cupo y el historial siempre vienen de la base.
export function useMessagesApi() {
  const call = useOwnerApi();
  return useMemo(
    () => ({
      saveSetting(patch: Partial<AutomationSettings>): Promise<ApiResult> {
        return call("PATCH", `${BASE}/settings`, patch);
      },
      createCampaign(input: { segment: ContactSegment; text: string; scheduledFor: string | null }): Promise<ApiResult> {
        return call("POST", `${BASE}/campaigns`, input);
      },
      cancelCampaign(id: string): Promise<ApiResult> {
        return call("DELETE", `${BASE}/campaigns/${encodeURIComponent(id)}`);
      },
    }),
    [call],
  );
}
