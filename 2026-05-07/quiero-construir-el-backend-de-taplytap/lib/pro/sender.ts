import { randomUUID } from "node:crypto";
import { messagingMode } from "@/lib/pro/messaging";

export type SendResult =
  | { ok: true; providerMessageId: string | null }
  | { ok: false; error: string; retryable: boolean };

export type MessageSender = {
  sendTemplate(input: {
    to: string;
    templateName: string;
    languageCode: string;
    params: string[];
  }): Promise<SendResult>;
  // Texto libre (solo válido dentro de la ventana de 24 horas de una respuesta del cliente).
  sendText?(input: { to: string; body: string }): Promise<SendResult>;
};

const DEFAULT_API_VERSION = "v21.0";
const DEFAULT_TIMEOUT_MS = 10_000;

// Modo "log": no envía nada ni escribe datos personales; solo devuelve un identificador falso.
export function createLogSender(): MessageSender {
  return {
    async sendTemplate() {
      return { ok: true, providerMessageId: `log-${randomUUID()}` };
    },
    async sendText() {
      return { ok: true, providerMessageId: `log-${randomUUID()}` };
    },
  };
}

type WhatsAppConfig = {
  phoneNumberId: string;
  accessToken: string;
  apiVersion?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
};

// Del cuerpo de error de Meta solo se leen el código y el tipo: "message" y "error_data"
// pueden traer el teléfono del destinatario.
function describeFailure(status: number, body: unknown): string {
  let detail = "";
  if (typeof body === "object" && body !== null) {
    const err = (body as { error?: unknown }).error;
    if (typeof err === "object" && err !== null) {
      const { code, type } = err as { code?: unknown; type?: unknown };
      if (typeof code === "number" && Number.isFinite(code)) detail = ` (code ${code})`;
      else if (typeof type === "string" && /^[A-Za-z_]{1,40}$/.test(type)) detail = ` (${type})`;
    }
  }
  return `WhatsApp ${status}${detail}`;
}

export function createWhatsAppSender(config: WhatsAppConfig): MessageSender {
  const fetchImpl = config.fetchImpl ?? fetch;
  const timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const url = `https://graph.facebook.com/${config.apiVersion ?? DEFAULT_API_VERSION}/${config.phoneNumberId}/messages`;

  return {
    async sendTemplate({ to, templateName, languageCode, params }) {
      if (!/^\d{10}$/.test(to)) {
        return { ok: false, retryable: false, error: "Número inválido." };
      }

      const body = {
        messaging_product: "whatsapp",
        to: `52${to}`,
        type: "template",
        template: {
          name: templateName,
          language: { code: languageCode },
          components: params.length
            ? [{ type: "body", parameters: params.map((text) => ({ type: "text", text })) }]
            : [],
        },
      };

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const response = await fetchImpl(url, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${config.accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
          signal: controller.signal,
        });

        let payload: unknown = null;
        try {
          payload = await response.json();
        } catch {
          payload = null;
        }

        if (response.status >= 200 && response.status < 300) {
          const messages = (payload as { messages?: unknown } | null)?.messages;
          const first = Array.isArray(messages) ? (messages[0] as { id?: unknown } | undefined) : undefined;
          return { ok: true, providerMessageId: typeof first?.id === "string" ? first.id : null };
        }

        return {
          ok: false,
          retryable: response.status === 429 || response.status >= 500,
          error: describeFailure(response.status, payload),
        };
      } catch (error) {
        const timedOut = error instanceof Error && error.name === "AbortError";
        return {
          ok: false,
          retryable: true,
          error: timedOut ? "WhatsApp: tiempo agotado." : "WhatsApp: error de red.",
        };
      } finally {
        clearTimeout(timer);
      }
    },

    async sendText({ to, body }) {
      if (!/^\d{10}$/.test(to)) {
        return { ok: false, retryable: false, error: "Número inválido." };
      }
      if (typeof body !== "string" || !body.trim() || body.length > 1024) {
        return { ok: false, retryable: false, error: "Texto inválido." };
      }

      const payloadOut = {
        messaging_product: "whatsapp",
        to: `52${to}`,
        type: "text",
        text: { body, preview_url: false },
      };

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const response = await fetchImpl(url, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${config.accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payloadOut),
          signal: controller.signal,
        });

        let payload: unknown = null;
        try {
          payload = await response.json();
        } catch {
          payload = null;
        }

        if (response.status >= 200 && response.status < 300) {
          const messages = (payload as { messages?: unknown } | null)?.messages;
          const first = Array.isArray(messages) ? (messages[0] as { id?: unknown } | undefined) : undefined;
          return { ok: true, providerMessageId: typeof first?.id === "string" ? first.id : null };
        }

        return {
          ok: false,
          retryable: response.status === 429 || response.status >= 500,
          error: describeFailure(response.status, payload),
        };
      } catch (error) {
        const timedOut = error instanceof Error && error.name === "AbortError";
        return {
          ok: false,
          retryable: true,
          error: timedOut ? "WhatsApp: tiempo agotado." : "WhatsApp: error de red.",
        };
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

export function senderFromEnv(env: NodeJS.ProcessEnv): MessageSender | null {
  const mode = messagingMode(env);
  if (mode === "off") return null;
  if (mode === "log") return createLogSender();

  const phoneNumberId = env.WHATSAPP_CLOUD_PHONE_NUMBER_ID?.trim();
  const accessToken = env.WHATSAPP_CLOUD_ACCESS_TOKEN?.trim();
  if (!phoneNumberId || !accessToken) return null;
  const apiVersion = env.WHATSAPP_CLOUD_API_VERSION?.trim();
  return createWhatsAppSender({ phoneNumberId, accessToken, apiVersion: apiVersion || undefined });
}
