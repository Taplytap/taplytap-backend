import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { parseWebhook, safeBusinessName, verifySignature } from "@/lib/pro/whatsapp-webhook";

const SECRET = "app-secret-de-prueba";
const BODY = JSON.stringify({ object: "whatsapp_business_account", entry: [] });

function sign(body: string, secret = SECRET): string {
  return createHmac("sha256", secret).update(body).digest("hex");
}

test("firma válida", () => {
  assert.equal(verifySignature(BODY, `sha256=${sign(BODY)}`, SECRET), true);
});

test("firma con hexadecimal en mayúsculas también es válida", () => {
  assert.equal(verifySignature(BODY, `sha256=${sign(BODY).toUpperCase()}`, SECRET), true);
});

test("firma con otro secreto, cuerpo alterado, cabecera ausente o malformada", () => {
  assert.equal(verifySignature(BODY, `sha256=${sign(BODY, "otro")}`, SECRET), false);
  assert.equal(verifySignature(`${BODY} `, `sha256=${sign(BODY)}`, SECRET), false);
  assert.equal(verifySignature(BODY, null, SECRET), false);
  assert.equal(verifySignature(BODY, "", SECRET), false);
  assert.equal(verifySignature(BODY, sign(BODY), SECRET), false); // sin prefijo
  assert.equal(verifySignature(BODY, `sha1=${sign(BODY)}`, SECRET), false);
  assert.equal(verifySignature(BODY, "sha256=", SECRET), false);
  assert.equal(verifySignature(BODY, "sha256=zz", SECRET), false);
  assert.equal(verifySignature(BODY, `sha256=${sign(BODY).slice(2)}`, SECRET), false); // corta
  assert.equal(verifySignature(BODY, `sha256=${sign(BODY)}00`, SECRET), false); // larga
  assert.equal(verifySignature(BODY, `sha256=${"g".repeat(64)}`, SECRET), false);
  assert.equal(verifySignature(BODY, `sha256=${sign(BODY)}`, ""), false);
});

function payload(value: Record<string, unknown>) {
  return { object: "whatsapp_business_account", entry: [{ id: "1", changes: [{ field: "messages", value }] }] };
}

test("carga realista: un texto y un estado", () => {
  const parsed = parseWebhook(
    payload({
      messaging_product: "whatsapp",
      metadata: { display_phone_number: "5215500000000", phone_number_id: "123" },
      contacts: [{ profile: { name: "Ana Pérez" }, wa_id: "5213312345678" }],
      messages: [
        { from: "5213312345678", id: "wamid.IN1", timestamp: "1700000000", type: "text", text: { body: "BAJA" } },
      ],
      statuses: [
        {
          id: "wamid.OUT1",
          status: "failed",
          timestamp: "1700000001",
          recipient_id: "5213312345678",
          errors: [{ code: 131026, title: "Message undeliverable", message: "Teléfono 5213312345678", error_data: { details: "x" } }],
        },
      ],
    }),
  );
  assert.deepEqual(parsed.inbound, [{ from: "3312345678", text: "BAJA", messageId: "wamid.IN1" }]);
  assert.deepEqual(parsed.statuses, [
    { providerMessageId: "wamid.OUT1", status: "failed", error: "Entrega fallida (code 131026)" },
  ]);
});

test("estados sent, delivered y read; uno desconocido se ignora", () => {
  const parsed = parseWebhook(
    payload({
      statuses: [
        { id: "a", status: "sent" },
        { id: "b", status: "delivered" },
        { id: "c", status: "read" },
        { id: "d", status: "deleted" },
        { id: "", status: "read" },
      ],
    }),
  );
  assert.deepEqual(
    parsed.statuses.map((s) => [s.providerMessageId, s.status]),
    [["a", "sent"], ["b", "delivered"], ["c", "read"]],
  );
});

test("failed sin código usa un texto genérico; el código solo cuenta si es numérico", () => {
  const parsed = parseWebhook(
    payload({
      statuses: [
        { id: "a", status: "failed" },
        { id: "b", status: "failed", errors: [{ code: "131026; DROP", title: "x" }] },
      ],
    }),
  );
  assert.deepEqual(parsed.statuses.map((s) => s.error), ["Entrega fallida", "Entrega fallida"]);
});

test("objeto vacío, basura y tipos raros no truenan", () => {
  const empty = { inbound: [], statuses: [] };
  for (const garbage of [{}, null, undefined, 5, "texto", [], [1, 2], { entry: "x" }, { entry: [null, 3, { changes: "x" }] }, { entry: [{ changes: [{ value: 7 }] }] }]) {
    assert.deepEqual(parseWebhook(garbage), empty);
  }
  const weird = parseWebhook(
    payload({
      messages: [
        null,
        "x",
        { from: 5, id: "w1", type: "text", text: { body: "hola" } },
        { from: "5213312345678", id: 9, type: "text", text: { body: "hola" } },
        { from: "5213312345678", id: "w2", type: "text", text: {} },
        { from: "5213312345678", id: "w3", type: "text", text: { body: "   " } },
        { from: "5213312345678", id: "w4", type: "image", image: { id: "z" } },
        { from: "5213312345678", id: "w5", type: "reaction", reaction: { emoji: "x" } },
      ],
      statuses: [null, 1, { id: 3, status: "read" }, { id: "s", status: 4 }],
    }),
  );
  assert.deepEqual(weird, empty);
});

test("botones e interactivos con texto cuentan como texto", () => {
  const parsed = parseWebhook(
    payload({
      messages: [
        { from: "523312345678", id: "b1", type: "button", button: { text: "Dar de baja", payload: "p" } },
        { from: "523312345678", id: "i1", type: "interactive", interactive: { type: "button_reply", button_reply: { id: "1", title: "BAJA" } } },
        { from: "523312345678", id: "i2", type: "interactive", interactive: { type: "list_reply", list_reply: { id: "1", title: "Stop" } } },
        { from: "523312345678", id: "i3", type: "interactive", interactive: { type: "nfm_reply" } },
      ],
    }),
  );
  assert.deepEqual(
    parsed.inbound.map((m) => [m.messageId, m.text]),
    [["b1", "Dar de baja"], ["i1", "BAJA"], ["i2", "Stop"]],
  );
});

test("números: 521…, 52… y 10 dígitos se normalizan; los no mexicanos se descartan", () => {
  const msg = (id: string, from: string) => ({ from, id, type: "text", text: { body: "hola" } });
  const parsed = parseWebhook(
    payload({
      messages: [
        msg("n1", "5213312345678"),
        msg("n2", "523312345678"),
        msg("n3", "3312345678"),
        msg("n4", "14155551234"),
        msg("n5", "+52 1 33 1234 5678"),
        msg("n6", "abc"),
      ],
    }),
  );
  assert.deepEqual(
    parsed.inbound.map((m) => [m.messageId, m.from]),
    [["n1", "3312345678"], ["n2", "3312345678"], ["n3", "3312345678"], ["n5", "3312345678"]],
  );
});

test("varias entradas y cambios se acumulan; el texto largo se recorta", () => {
  const long = "a".repeat(5000);
  const parsed = parseWebhook({
    entry: [
      { changes: [{ value: { messages: [{ from: "3312345678", id: "m1", type: "text", text: { body: long } }] } }] },
      { changes: [{ value: { statuses: [{ id: "s1", status: "read" }] } }, { value: { messages: [{ from: "3312345679", id: "m2", type: "text", text: { body: "ok" } }] } }] },
    ],
  });
  assert.equal(parsed.inbound.length, 2);
  assert.equal(parsed.inbound[0].text.length, 1000);
  assert.equal(parsed.statuses.length, 1);
});

test("safeBusinessName: nombre normal intacto y espacios colapsados", () => {
  assert.equal(safeBusinessName("Cafe Sol"), "Cafe Sol");
  assert.equal(safeBusinessName("  Cafe \t  Sol  "), "Cafe Sol");
});

test("safeBusinessName: quita saltos de línea y caracteres de control", () => {
  assert.equal(safeBusinessName("Cafe\nSol\r\u0000\u0007"), "Cafe Sol");
  assert.equal(safeBusinessName("Cafe\u200bSol"), "CafeSol");
});

test("safeBusinessName: quita URLs y fragmentos http o www", () => {
  assert.equal(safeBusinessName("Cafe Sol https://malo.example/x?a=1"), "Cafe Sol");
  assert.equal(safeBusinessName("Cafe www.malo.mx Sol"), "Cafe Sol");
  assert.equal(safeBusinessName("HTTP://MALO.EXE Gym"), "Gym");
  assert.equal(safeBusinessName("http"), null);
  assert.equal(safeBusinessName("Cafe http: Sol"), "Cafe Sol");
});

test("safeBusinessName: máximo 60 puntos de código sin partir emojis", () => {
  const long = "☕".repeat(80);
  const out = safeBusinessName(long);
  assert.equal(Array.from(out ?? "").length, 60);
  assert.equal(out, "☕".repeat(60));
  assert.equal(Array.from(safeBusinessName("a".repeat(100)) ?? "").length, 60);
});

test("safeBusinessName: sin nada usable devuelve null", () => {
  assert.equal(safeBusinessName(null), null);
  assert.equal(safeBusinessName(""), null);
  assert.equal(safeBusinessName("   \n\t "), null);
  assert.equal(safeBusinessName("https://x.com"), null);
});

test("verifySignature acepta bytes (Buffer) y los firma exactos, incluso si no son UTF-8 válido", () => {
  const bytes = Buffer.from([0x7b, 0xff, 0xfe, 0x7d]);
  const header = `sha256=${createHmac("sha256", SECRET).update(bytes).digest("hex")}`;
  assert.equal(verifySignature(bytes, header, SECRET), true);
  // Decodificar y volver a codificar cambia los bytes: la firma ya no coincide.
  assert.equal(verifySignature(bytes.toString("utf8"), header, SECRET), false);
  assert.equal(verifySignature(Buffer.from(BODY), `sha256=${sign(BODY)}`, SECRET), true);
});

test("ignora los cambios de otro número de WhatsApp si el emisor está configurado", () => {
  const mine = { metadata: { phone_number_id: "111" }, messages: [{ from: "3312345678", id: "m1", type: "text", text: { body: "hola" } }] };
  const other = { metadata: { phone_number_id: "999" }, messages: [{ from: "3312345679", id: "m2", type: "text", text: { body: "BAJA" } }], statuses: [{ id: "s1", status: "failed" }] };
  const noMetadata = { messages: [{ from: "3312345670", id: "m3", type: "text", text: { body: "ok" } }] };
  const body = { entry: [{ changes: [{ value: mine }, { value: other }, { value: noMetadata }] }] };
  assert.deepEqual(parseWebhook(body, { phoneNumberId: "111" }).inbound.map((m) => m.messageId), ["m1", "m3"]);
  assert.deepEqual(parseWebhook(body, { phoneNumberId: "111" }).statuses, []);
  // Sin configuración no se filtra nada.
  assert.equal(parseWebhook(body).inbound.length, 3);
  assert.equal(parseWebhook(body).statuses.length, 1);
});
