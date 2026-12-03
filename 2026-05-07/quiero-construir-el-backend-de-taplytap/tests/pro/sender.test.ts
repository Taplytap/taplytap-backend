import { test } from "node:test";
import assert from "node:assert/strict";
import { createLogSender, createWhatsAppSender, senderFromEnv } from "@/lib/pro/sender";

const TOKEN = "EAAB-token-super-secreto";
const PHONE = "3312345678";
const INPUT = { to: PHONE, templateName: "taplytap_bienvenida", languageCode: "es_MX", params: ["Ana", "Café Sol"] };

type Call = { url: string; init: RequestInit };

function fakeFetch(respond: (call: Call) => Response | Promise<Response>, calls: Call[] = []): typeof fetch {
  return (async (url: string, init: RequestInit) => {
    const call = { url, init };
    calls.push(call);
    return respond(call);
  }) as unknown as typeof fetch;
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function sender(fetchImpl: typeof fetch, extra: { timeoutMs?: number; apiVersion?: string } = {}) {
  return createWhatsAppSender({ phoneNumberId: "1234567890", accessToken: TOKEN, fetchImpl, ...extra });
}

test("envía la solicitud exacta a Graph y lee el id del mensaje", async () => {
  const calls: Call[] = [];
  const result = await sender(fakeFetch(() => json(200, { messages: [{ id: "wamid.ABC" }] }), calls)).sendTemplate(INPUT);
  assert.deepEqual(result, { ok: true, providerMessageId: "wamid.ABC" });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://graph.facebook.com/v21.0/1234567890/messages");
  assert.equal(calls[0].init.method, "POST");
  assert.deepEqual(calls[0].init.headers, { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" });
  assert.deepEqual(JSON.parse(String(calls[0].init.body)), {
    messaging_product: "whatsapp",
    to: "523312345678",
    type: "template",
    template: {
      name: "taplytap_bienvenida",
      language: { code: "es_MX" },
      components: [
        {
          type: "body",
          parameters: [
            { type: "text", text: "Ana" },
            { type: "text", text: "Café Sol" },
          ],
        },
      ],
    },
  });
});

test("usa la versión indicada, components vacío sin parámetros y id nulo si falta", async () => {
  const calls: Call[] = [];
  const result = await sender(fakeFetch(() => json(200, {}), calls), { apiVersion: "v23.0" }).sendTemplate({
    ...INPUT,
    params: [],
  });
  assert.deepEqual(result, { ok: true, providerMessageId: null });
  assert.equal(calls[0].url, "https://graph.facebook.com/v23.0/1234567890/messages");
  assert.deepEqual(JSON.parse(String(calls[0].init.body)).template.components, []);
});

test("429 y 5xx son reintentables; otros 4xx no", async () => {
  for (const [status, retryable] of [[429, true], [500, true], [503, true], [400, false], [401, false], [403, false]] as const) {
    const result = await sender(fakeFetch(() => json(status, { error: { code: 131026, type: "OAuthException" } }))).sendTemplate(INPUT);
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.retryable, retryable, `status ${status}`);
      assert.equal(result.error, `WhatsApp ${status} (code 131026)`);
    }
  }
});

test("el error usa el tipo si no hay código y funciona con cuerpo no JSON", async () => {
  const typed = await sender(fakeFetch(() => json(400, { error: { type: "OAuthException" } }))).sendTemplate(INPUT);
  assert.deepEqual(typed, { ok: false, kind: "permanent", retryable: false, error: "WhatsApp 400 (OAuthException)" });
  const html = await sender(fakeFetch(() => new Response("<html>bad gateway</html>", { status: 502 }))).sendTemplate(INPUT);
  assert.deepEqual(html, { ok: false, kind: "retryable", retryable: true, error: "WhatsApp 502" });
});

test("el error nunca incluye el token ni el teléfono aunque Meta los devuelva", async () => {
  const leaky = json(400, {
    error: {
      code: 131026,
      type: "OAuthException",
      message: `Invalid token ${TOKEN} for 52${PHONE}`,
      error_data: { details: `to 52${PHONE}` },
    },
  });
  const result = await sender(fakeFetch(() => leaky)).sendTemplate(INPUT);
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.ok(!result.error.includes(TOKEN));
    assert.ok(!result.error.includes(PHONE));
    assert.equal(result.error, "WhatsApp 400 (code 131026)");
  }
});

test("error de red es reintentable y no filtra el mensaje original", async () => {
  const result = await sender(
    fakeFetch(() => {
      throw new Error(`fallo con ${TOKEN} y ${PHONE}`);
    }),
  ).sendTemplate(INPUT);
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.retryable, true);
    assert.ok(!result.error.includes(TOKEN));
    assert.ok(!result.error.includes(PHONE));
  }
});

test("el tiempo límite aborta la solicitud y es reintentable", async () => {
  const hanging = (async (_url: string, init: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
    })) as unknown as typeof fetch;
  const result = await sender(hanging, { timeoutMs: 20 }).sendTemplate(INPUT);
  assert.deepEqual(result, { ok: false, kind: "retryable", retryable: true, error: "WhatsApp: tiempo agotado." });
});

test("un número que no son 10 dígitos nunca llama a fetch", async () => {
  const calls: Call[] = [];
  const s = sender(fakeFetch(() => json(200, {}), calls));
  for (const to of ["", "123", "52" + PHONE, "+52" + PHONE, "33123456789", "33123abcde", ` ${PHONE}`]) {
    const result = await s.sendTemplate({ ...INPUT, to });
    assert.deepEqual(result, { ok: false, kind: "permanent", retryable: false, error: "Número inválido." }, to);
  }
  assert.equal(calls.length, 0);
});

test("el proveedor de registro devuelve un id log- sin datos personales", async () => {
  const result = await createLogSender().sendTemplate(INPUT);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.match(result.providerMessageId ?? "", /^log-[0-9a-f-]{36}$/);
    assert.ok(!(result.providerMessageId ?? "").includes(PHONE));
  }
});

const env = (vars: Record<string, string>) => vars as unknown as NodeJS.ProcessEnv; // NODE_ENV es obligatorio en el tipo

test("senderFromEnv según modo y credenciales", () => {
  const base = { PRO_CAPTURE_ENABLED: "true" };
  const creds = { WHATSAPP_CLOUD_PHONE_NUMBER_ID: "123", WHATSAPP_CLOUD_ACCESS_TOKEN: TOKEN };
  assert.equal(senderFromEnv(env({ ...base })), null);
  assert.equal(senderFromEnv(env({ ...base, PRO_MESSAGING_MODE: "off" })), null);
  assert.equal(senderFromEnv(env({ PRO_MESSAGING_MODE: "whatsapp", ...creds })), null, "sin interruptor global");
  assert.notEqual(senderFromEnv(env({ ...base, PRO_MESSAGING_MODE: "log", NODE_ENV: "development" })), null);
  assert.equal(senderFromEnv(env({ ...base, PRO_MESSAGING_MODE: "log", NODE_ENV: "production" })), null);
  assert.equal(senderFromEnv(env({ ...base, PRO_MESSAGING_MODE: "whatsapp" })), null);
  assert.equal(
    senderFromEnv(env({ ...base, PRO_MESSAGING_MODE: "whatsapp", WHATSAPP_CLOUD_PHONE_NUMBER_ID: "123" })),
    null,
  );
  assert.equal(
    senderFromEnv(env({ ...base, PRO_MESSAGING_MODE: "whatsapp", WHATSAPP_CLOUD_ACCESS_TOKEN: TOKEN })),
    null,
  );
  assert.notEqual(senderFromEnv(env({ ...base, PRO_MESSAGING_MODE: "whatsapp", ...creds })), null);
});

test("sendText envía texto libre sin vista previa de enlaces", async () => {
  const calls: Call[] = [];
  const result = await sender(fakeFetch(() => json(200, { messages: [{ id: "wamid.TXT" }] }), calls)).sendText!({
    to: PHONE,
    body: "Hola https://wa.me/523300000000",
  });
  assert.deepEqual(result, { ok: true, providerMessageId: "wamid.TXT" });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://graph.facebook.com/v21.0/1234567890/messages");
  assert.deepEqual(calls[0].init.headers, { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" });
  assert.deepEqual(JSON.parse(String(calls[0].init.body)), {
    messaging_product: "whatsapp",
    to: "523312345678",
    type: "text",
    text: { body: "Hola https://wa.me/523300000000", preview_url: false },
  });
});

test("sendText rechaza número o texto inválidos sin llamar a la red", async () => {
  const calls: Call[] = [];
  const s = sender(fakeFetch(() => json(200, {}), calls));
  const badPhone = await s.sendText!({ to: "123", body: "hola" });
  assert.deepEqual(badPhone, { ok: false, kind: "permanent", retryable: false, error: "Número inválido." });
  const empty = await s.sendText!({ to: PHONE, body: "   " });
  assert.equal(empty.ok, false);
  assert.equal(calls.length, 0);
});

test("sendText sanea errores, marca reintentables y no filtra el token ni el teléfono", async () => {
  const body = { error: { code: 131047, message: `fallo para 52${PHONE}`, error_data: { details: PHONE } } };
  const r400 = await sender(fakeFetch(() => json(400, body))).sendText!({ to: PHONE, body: "hola" });
  assert.deepEqual(r400, { ok: false, kind: "permanent", retryable: false, error: "WhatsApp 400 (code 131047)" });
  const r500 = await sender(fakeFetch(() => json(500, {}))).sendText!({ to: PHONE, body: "hola" });
  assert.equal(r500.ok, false);
  if (!r500.ok) assert.equal(r500.retryable, true);
  const net = await sender(fakeFetch(() => { throw new Error(`boom ${TOKEN} ${PHONE}`); })).sendText!({ to: PHONE, body: "hola" });
  assert.deepEqual(net, { ok: false, kind: "retryable", retryable: true, error: "WhatsApp: error de red." });
});

test("sendText respeta el tiempo límite", async () => {
  const slow = fakeFetch((call) => new Promise<Response>((_resolve, reject) => {
    (call.init.signal as AbortSignal).addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" })));
  }));
  const result = await sender(slow, { timeoutMs: 20 }).sendText!({ to: PHONE, body: "hola" });
  assert.deepEqual(result, { ok: false, kind: "retryable", retryable: true, error: "WhatsApp: tiempo agotado." });
});

test("el sender de log también responde texto sin enviar nada", async () => {
  const result = await createLogSender().sendText!({ to: PHONE, body: "hola" });
  assert.equal(result.ok, true);
  if (result.ok) assert.match(result.providerMessageId ?? "", /^log-/);
});

test("clasifica los errores del proveedor por estado HTTP y código de Meta", async () => {
  const cases: [number, number | undefined, string][] = [
    [401, 190, "fatal"],
    [401, undefined, "fatal"],
    [403, undefined, "fatal"],
    [400, 190, "fatal"],
    [400, 10, "fatal"],
    [400, 200, "fatal"],
    [400, 299, "fatal"],
    [400, 368, "fatal"],
    [400, 131031, "fatal"],
    [400, 132000, "fatal"],
    [400, 132001, "fatal"],
    [400, 132005, "fatal"],
    [400, 132007, "fatal"],
    [400, 132012, "fatal"],
    [400, 132015, "fatal"],
    [400, 132016, "fatal"],
    [429, undefined, "retryable"],
    [500, undefined, "retryable"],
    [503, 1, "retryable"],
    [400, 4, "retryable"],
    [400, 80007, "retryable"],
    [400, 130429, "retryable"],
    [400, 131048, "retryable"],
    [400, 131056, "retryable"],
    [400, 131000, "retryable"],
    [400, 131016, "retryable"],
    [400, 133004, "retryable"],
    [400, 131050, "opted_out"],
    [400, 131026, "permanent"],
    [400, 131049, "permanent"],
    [400, undefined, "permanent"],
  ];
  for (const [status, code, kind] of cases) {
    const body = code === undefined ? { error: { type: "OAuthException" } } : { error: { code, type: "OAuthException" } };
    const result = await sender(fakeFetch(() => json(status, body))).sendTemplate(INPUT);
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.kind, kind, `status ${status} code ${code}`);
      assert.equal(result.retryable, kind === "retryable", `retryable ${status} ${code}`);
    }
  }
});

test("los fallos de red y de validación local tienen su clase", async () => {
  const net = await sender(fakeFetch(() => Promise.reject(new Error("boom")))).sendTemplate(INPUT);
  assert.equal(net.ok === false && net.kind, "retryable");
  const bad = await sender(fakeFetch(() => json(200, {}))).sendTemplate({ ...INPUT, to: "123" });
  assert.equal(bad.ok === false && bad.kind, "permanent");
});
