import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { NextRequest } from "next/server";
import { GET, POST } from "@/app/api/webhooks/whatsapp/route";

const KEYS = [
  "WHATSAPP_WEBHOOK_VERIFY_TOKEN",
  "WHATSAPP_APP_SECRET",
  "PRO_MESSAGING_MODE",
  "NEXT_PUBLIC_SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "PRO_CAPTURE_ENABLED",
] as const;
const saved: Partial<Record<(typeof KEYS)[number], string | undefined>> = {};
const URL_BASE = "http://localhost/api/webhooks/whatsapp";
const SECRET = "app-secret-de-prueba";

beforeEach(() => {
  for (const key of KEYS) {
    saved[key] = process.env[key];
    delete process.env[key];
  }
});

afterEach(() => {
  for (const key of KEYS) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
});

function sign(body: string): string {
  return `sha256=${createHmac("sha256", SECRET).update(body).digest("hex")}`;
}

function post(body: string, headers: Record<string, string> = {}): NextRequest {
  return new NextRequest(URL_BASE, { method: "POST", body, headers });
}

describe("GET /api/webhooks/whatsapp", () => {
  it("con el token correcto devuelve el desafío como texto plano", async () => {
    process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN = "tok-123";
    const res = await GET(new NextRequest(`${URL_BASE}?hub.mode=subscribe&hub.verify_token=tok-123&hub.challenge=98765`));
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type") ?? "", /^text\/plain/);
    assert.equal(await res.text(), "98765");
  });

  it("con token incorrecto o modo distinto responde 403", async () => {
    process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN = "tok-123";
    const wrong = await GET(new NextRequest(`${URL_BASE}?hub.mode=subscribe&hub.verify_token=otro&hub.challenge=1`));
    assert.equal(wrong.status, 403);
    const mode = await GET(new NextRequest(`${URL_BASE}?hub.mode=unsubscribe&hub.verify_token=tok-123&hub.challenge=1`));
    assert.equal(mode.status, 403);
  });

  it("sin configuración responde 503", async () => {
    const res = await GET(new NextRequest(`${URL_BASE}?hub.mode=subscribe&hub.verify_token=x&hub.challenge=1`));
    assert.equal(res.status, 503);
  });
});

describe("POST /api/webhooks/whatsapp", () => {
  it("sin secreto de la app responde 503", async () => {
    const res = await POST(post("{}"));
    assert.equal(res.status, 503);
  });

  it("con firma inválida o ausente responde 401", async () => {
    process.env.WHATSAPP_APP_SECRET = SECRET;
    const bad = await POST(post("{}", { "x-hub-signature-256": `sha256=${"0".repeat(64)}` }));
    assert.equal(bad.status, 401);
    const missing = await POST(post("{}"));
    assert.equal(missing.status, 401);
  });

  it("un cuerpo de más de 256 KB responde 413, con o sin content-length", async () => {
    process.env.WHATSAPP_APP_SECRET = SECRET;
    const big = "x".repeat(256 * 1024 + 1);
    const noHeader = await POST(post(big));
    assert.equal(noHeader.status, 413);
    // Con content-length declarado: se rechaza sin leer el cuerpo.
    let read = false;
    const request = post("{}", { "content-length": String(256 * 1024 + 1) });
    const original = request.text.bind(request);
    request.text = async () => {
      read = true;
      return original();
    };
    const early = await POST(request);
    assert.equal(early.status, 413);
    assert.equal(read, false);
  });

  it("firma válida con el modo apagado y sin ninguna baja responde 200 y no crea cliente de base", async () => {
    process.env.WHATSAPP_APP_SECRET = SECRET;
    process.env.PRO_MESSAGING_MODE = "off";
    // Sin variables de Supabase: crear el cliente lanzaría y daría 500.
    const body = JSON.stringify({
      object: "whatsapp_business_account",
      entry: [{ changes: [{ value: { messages: [{ from: "3312345678", id: "w1", type: "text", text: { body: "hola" } }] } }] }],
    });
    const res = await POST(post(body, { "x-hub-signature-256": sign(body) }));
    assert.equal(res.status, 200);
  });

  it("con el modo apagado una baja SÍ se procesa (intenta usar la base: sin variables de Supabase da 500, no 200)", async () => {
    process.env.WHATSAPP_APP_SECRET = SECRET;
    process.env.PRO_MESSAGING_MODE = "off";
    const body = JSON.stringify({
      entry: [{ changes: [{ value: { messages: [{ from: "3312345678", id: "w2", type: "text", text: { body: "BAJA" } }] } }] }],
    });
    const res = await POST(post(body, { "x-hub-signature-256": sign(body) }));
    assert.equal(res.status, 500);
  });

  it("la firma se calcula sobre los bytes exactos del cuerpo, aunque no sean UTF-8", async () => {
    process.env.WHATSAPP_APP_SECRET = SECRET;
    const bytes = new Uint8Array([0x7b, 0xff, 0xfe, 0x7d]);
    const header = `sha256=${createHmac("sha256", SECRET).update(bytes).digest("hex")}`;
    const res = await POST(new NextRequest(URL_BASE, { method: "POST", body: bytes, headers: { "x-hub-signature-256": header } }));
    assert.equal(res.status, 200); // firma válida, JSON ilegible: 200 sin reintentos
  });

  it("firma válida con JSON inválido responde 200 (Meta no debe reintentar basura)", async () => {
    process.env.WHATSAPP_APP_SECRET = SECRET;
    const body = "no es json";
    const res = await POST(post(body, { "x-hub-signature-256": sign(body) }));
    assert.equal(res.status, 200);
  });
});
