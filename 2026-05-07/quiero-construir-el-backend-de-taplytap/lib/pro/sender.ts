import { randomUUID } from "node:crypto";
import { messagingMode } from "@/lib/pro/messaging";

// retryable: se reintenta luego; permanent: este mensaje no se puede enviar; fatal: la cuenta o la
// plantilla tienen un problema y toda la corrida debe detenerse; opted_out: el cliente dejó de
// recibir mensajes comerciales.
export type FailureKind = "retryable" | "permanent" | "fatal" | "opted_out";

export type SendResult =
  | { ok: true; providerMessageId: string | null }
  | { ok: false; error: string; retryable: boolean; kind: FailureKind };

function failure(kind: FailureKind, error: string): SendResult {
  return { ok: false, kind, retryable: kind === "retryable", error };
}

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

function errorCode(body: unknown): number | null {
  if (typeof body !== "object" || body === null) return null;
  const err = (body as { error?: unknown }).error;
  if (typeof err !== "object" || err === null) return null;
  const code = (err as { code?: unknown }).code;
  return typeof code === "number" && Number.isFinite(code) ? code : null;
}

const FATAL_CODES = new Set([190, 10, 368, 131031, 132000, 132001, 132005, 132007, 132012, 132015, 132016]);
const RETRYABLE_CODES = new Set([4, 80007, 130429, 131048, 131056, 131000, 131016, 133004]);

// Clasifica por estado HTTP y código de error de Meta (ver docs de códigos de error de la Cloud API).
export function classifyFailure(status: number, body: unknown): FailureKind {
  const code = errorCode(body);
  if (status === 401 || status === 403) return "fatal";
  if (code !== null) {
    if (FATAL_CODES.has(code) || (code >= 200 && code <= 299)) return "fatal";
    if (RETRYABLE_CODES.has(code)) return "retryable";
    if (code === 131050) return "opted_out";
  }
  if (status === 429 || status >= 500) return "retryable";
  return "permanent";
}

export function createWhatsAppSender(config: WhatsAppConfig): MessageSender {
  const fetchImpl = config.fetchImpl ?? fetch;
  const timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const url = `https://graph.facebook.com/${config.apiVersion ?? DEFAULT_API_VERSION}/${config.phoneNumberId}/messages`;

  // Único camino HTTP: timeout, clasificación de errores y saneado de mensajes viven aquí.
  async function postMessage(payload: Record<string, unknown>): Promise<SendResult> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      let parsed: unknown = null;
      try {
        parsed = await response.json();
      } catch {
        parsed = null;
      }

      if (response.status >= 200 && response.status < 300) {
        const messages = (parsed as { messages?: unknown } | null)?.messages;
        const first = Array.isArray(messages) ? (messages[0] as { id?: unknown } | undefined) : undefined;
        return { ok: true, providerMessageId: typeof first?.id === "string" ? first.id : null };
      }

      return failure(classifyFailure(response.status, parsed), describeFailure(response.status, parsed));
    } catch (error) {
      const timedOut = error instanceof Error && error.name === "AbortError";
      return failure("retryable", timedOut ? "WhatsApp: tiempo agotado." : "WhatsApp: error de red.");
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    async sendTemplate({ to, templateName, languageCode, params }) {
      if (!/^\d{10}$/.test(to)) {
        return failure("permanent", "Número inválido.");
      }

      return postMessage({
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
      });
    },

    async sendText({ to, body }) {
      if (!/^\d{10}$/.test(to)) {
        return failure("permanent", "Número inválido.");
      }
      if (typeof body !== "string" || !body.trim() || body.length > 1024) {
        return failure("permanent", "Texto inválido.");
      }

      return postMessage({
        messaging_product: "whatsapp",
        to: `52${to}`,
        type: "text",
        text: { body, preview_url: false },
      });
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
