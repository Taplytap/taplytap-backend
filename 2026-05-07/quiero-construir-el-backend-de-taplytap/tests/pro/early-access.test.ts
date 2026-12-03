import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeWhatsapp, validateEarlyAccess } from "@/lib/pro/early-access";

test("normaliza WhatsApp mexicano", () => {
  for (const raw of ["3312345678", "33 1234 5678", "+52 33-1234-5678", "5213312345678", "(33) 1234.5678"]) {
    assert.equal(normalizeWhatsapp(raw), "3312345678");
  }
  for (const raw of ["", "12345", "33123456789", "abcdefghij", "+1 415 555 0100 99"]) {
    assert.equal(normalizeWhatsapp(raw), null);
  }
});

test("registro válido", () => {
  const r = validateEarlyAccess({ businessName: "  Café Roma ", whatsapp: "+52 33 1234 5678", plateCode: " YT2HZP9C ",
    goal: "inactivos", plan: "intermedio", source: "base", utm: { utm_source: "meta", otra: "x" } });
  assert.ok(r.ok);
  assert.deepEqual(r.ok && r.lead, { businessName: "Café Roma", whatsapp: "3312345678", plateCode: "yt2hzp9c",
    goal: "inactivos", plan: "intermedio", source: "base", utm: { utm_source: "meta" }, hasPlate: true });
});

test("errores por campo", () => {
  const r = validateEarlyAccess({ businessName: "a", whatsapp: "123", plan: "gratis" });
  assert.ok(!r.ok);
  assert.deepEqual(!r.ok && Object.keys(r.errors).sort(), ["businessName", "plan", "whatsapp"]);
});

test("placa inválida no bloquea y objetivo desconocido cae al default", () => {
  const r = validateEarlyAccess({ businessName: "Barbería Uno", whatsapp: "3312345678", plateCode: "!!", goal: "lealtad", plan: "basico" });
  assert.ok(r.ok && r.lead.plateCode === null && r.lead.goal === "regresen" && r.lead.source === "anuncio");
});

test("no objeto y campo trampa", () => {
  assert.ok(!validateEarlyAccess(null).ok);
  const r = validateEarlyAccess({ businessName: "Bot", whatsapp: "3312345678", plan: "pro", website: "http://x" });
  assert.ok(r.ok && r.honeypot === true);
});

test("el nombre del negocio se mide en caracteres, no en unidades UTF-16", () => {
  const single = validateEarlyAccess({ businessName: "🍕", whatsapp: "3312345678", plan: "basico" });
  assert.ok(!single.ok);
  assert.ok(!single.ok && single.errors.businessName);
  const pair = validateEarlyAccess({ businessName: "🍕🍕", whatsapp: "3312345678", plan: "basico" });
  assert.ok(pair.ok);
});

test("sin placa: hasPlate false y el código se descarta aunque llegue", () => {
  const r = validateEarlyAccess({ businessName: "Café Roma", whatsapp: "3312345678", plan: "basico", hasPlate: false, plateCode: "yt2hzp9c" });
  assert.ok(r.ok);
  assert.equal(r.ok && r.lead.hasPlate, false);
  assert.equal(r.ok && r.lead.plateCode, null);
});

test("hasPlate que no es booleano false cuenta como con placa", () => {
  for (const hasPlate of ["false", 0, null, undefined, true]) {
    const r = validateEarlyAccess({ businessName: "Café Roma", whatsapp: "3312345678", plan: "basico", hasPlate, plateCode: "yt2hzp9c" });
    assert.ok(r.ok && r.lead.hasPlate === true && r.lead.plateCode === "yt2hzp9c");
  }
});
