import { test } from "node:test";
import assert from "node:assert/strict";
import { hasInvalidText, REVIEW_AFTER_MS, returningStep, validateBenefit, validateCapture } from "@/lib/pro/capture";

const TODAY = new Date("2026-11-24T15:00:00Z");
const valid = { name: "  Ana López ", whatsapp: "+52 33 1234 5678", email: "", birthday: "", consent: true };

test("captura válida: recorta, normaliza y trata vacíos como nulos", () => {
  const r = validateCapture(valid, TODAY);
  assert.ok(r.ok);
  assert.deepEqual(r.ok && r.data, { name: "Ana López", whatsapp: "3312345678", email: null, birthday: null });
  assert.equal(r.ok && r.honeypot, false);
});

test("captura válida con correo y cumpleaños", () => {
  const r = validateCapture({ ...valid, email: " ana@correo.mx ", birthday: "1990-02-28" }, TODAY);
  assert.ok(r.ok);
  assert.deepEqual(r.ok && r.data, { name: "Ana López", whatsapp: "3312345678", email: "ana@correo.mx", birthday: "1990-02-28" });
});

test("cumpleaños de hoy es válido; 29 feb bisiesto también", () => {
  assert.ok(validateCapture({ ...valid, birthday: "2026-11-24" }, TODAY).ok);
  assert.ok(validateCapture({ ...valid, birthday: "2000-02-29" }, TODAY).ok);
  assert.ok(validateCapture({ ...valid, birthday: "1900-01-01" }, TODAY).ok);
});

test("nombre: mínimo 2 y máximo 80 puntos de código", () => {
  for (const name of ["", " ", "a", " a ", "😀", 5, null]) {
    const r = validateCapture({ ...valid, name }, TODAY);
    assert.ok(!r.ok);
    assert.equal(!r.ok && r.errors.name, "Escribe tu nombre.");
  }
  assert.ok(validateCapture({ ...valid, name: "Al" }, TODAY).ok);
  assert.ok(validateCapture({ ...valid, name: "😀".repeat(80) }, TODAY).ok);
  assert.ok(!validateCapture({ ...valid, name: "😀".repeat(81) }, TODAY).ok);
  assert.ok(validateCapture({ ...valid, name: "a".repeat(80) }, TODAY).ok);
  assert.ok(!validateCapture({ ...valid, name: "a".repeat(81) }, TODAY).ok);
});

test("WhatsApp inválido", () => {
  for (const whatsapp of ["", "123", "33123456789", undefined, 3312345678]) {
    const r = validateCapture({ ...valid, whatsapp }, TODAY);
    assert.ok(!r.ok);
    assert.equal(!r.ok && r.errors.whatsapp, "Escribe tu WhatsApp a 10 dígitos.");
  }
});

test("correo inválido o demasiado largo", () => {
  for (const email of ["sin-arroba", "a@b", "a b@c.mx", "@c.mx", "a@.mx", 5, "a".repeat(116) + "@x.mx"]) {
    const r = validateCapture({ ...valid, email }, TODAY);
    assert.ok(!r.ok, String(email));
    assert.equal(!r.ok && r.errors.email, "Revisa tu correo.");
  }
  assert.ok(validateCapture({ ...valid, email: "a@b.co" }, TODAY).ok);
  assert.ok(validateCapture({ ...valid, email: null }, TODAY).ok);
  assert.ok(validateCapture({ ...valid, email: "a".repeat(115) + "@x.mx" }, TODAY).ok);
});

test("cumpleaños inválido: futuro, fecha irreal, anterior a 1900, formato", () => {
  for (const birthday of ["2026-11-25", "2027-01-01", "2023-02-30", "1899-12-31", "2026-13-01", "24/11/1990", "1990-2-3", 19900101]) {
    const r = validateCapture({ ...valid, birthday }, TODAY);
    assert.ok(!r.ok, String(birthday));
    assert.equal(!r.ok && r.errors.birthday, "Revisa tu fecha de cumpleaños.");
  }
});

test("consentimiento: solo true booleano", () => {
  for (const consent of ["true", 1, "on", false, null, undefined]) {
    const r = validateCapture({ ...valid, consent }, TODAY);
    assert.ok(!r.ok);
    assert.equal(!r.ok && r.errors.consent, "Marca la casilla para recibir tus beneficios.");
  }
});

test("campo trampa marca honeypot sin romper la validación", () => {
  const r = validateCapture({ ...valid, tt_hp_extra: "http://spam.example" }, TODAY);
  assert.ok(r.ok);
  assert.equal(r.ok && r.honeypot, true);
  assert.equal(validateCapture({ ...valid, tt_hp_extra: "" }, TODAY).ok && true, true);
  const empty = validateCapture({ ...valid, tt_hp_extra: "  " }, TODAY);
  assert.equal(empty.ok && empty.honeypot, false);
  // El nombre anterior ya no cuenta: Safari puede autocompletar "website" en clientes reales.
  const legacy = validateCapture({ ...valid, website: "http://autofill.example" }, TODAY);
  assert.equal(legacy.ok && legacy.honeypot, false);
});

test("errores solo de los campos con error; entrada no objeto", () => {
  const r = validateCapture({ ...valid, name: "a", consent: false }, TODAY);
  assert.ok(!r.ok);
  assert.deepEqual(!r.ok && Object.keys(r.errors).sort(), ["consent", "name"]);
  for (const bad of [null, undefined, "x", 5, []]) {
    const e = validateCapture(bad, TODAY);
    assert.ok(!e.ok);
    assert.deepEqual(!e.ok && Object.keys(e.errors).sort(), ["consent", "name", "whatsapp"]);
  }
});

test("beneficio válido", () => {
  const r = validateBenefit({ kind: "wifi", title: "  WiFi gratis ", value: " clave123 ", isActive: true });
  assert.ok(r.ok);
  assert.deepEqual(r.ok && r.data, { kind: "wifi", title: "WiFi gratis", value: "clave123", isActive: true });
  const off = validateBenefit({ kind: "cupon", title: "x", value: "y" });
  assert.deepEqual(off.ok && off.data.isActive, true);
  const inactive = validateBenefit({ kind: "cupon", title: "x", value: "y", isActive: false });
  assert.deepEqual(inactive.ok && inactive.data.isActive, false);
});

test("beneficio: errores por campo", () => {
  const r = validateBenefit({ kind: "regalo", title: " ", value: "" });
  assert.ok(!r.ok);
  assert.deepEqual(!r.ok && r.errors, {
    kind: "Elige un tipo de beneficio.", title: "Escribe un título.", value: "Escribe el beneficio.",
  });
  assert.ok(!validateBenefit({ kind: "otro", title: "a".repeat(61), value: "v" }).ok);
  assert.ok(validateBenefit({ kind: "otro", title: "a".repeat(60), value: "v" }).ok);
  assert.ok(!validateBenefit({ kind: "otro", title: "t", value: "v".repeat(501) }).ok);
  assert.ok(validateBenefit({ kind: "otro", title: "t", value: "v".repeat(500) }).ok);
  assert.ok(!validateBenefit(null).ok);
});

test("beneficio menú exige https://", () => {
  const bad = validateBenefit({ kind: "menu", title: "Menú", value: "http://menu.mx/carta" });
  assert.ok(!bad.ok);
  assert.equal(!bad.ok && bad.errors.value, "Pega un enlace que empiece con https://");
  assert.ok(!validateBenefit({ kind: "menu", title: "Menú", value: "menu.mx" }).ok);
  assert.ok(!validateBenefit({ kind: "menu", title: "Menú", value: "https://" }).ok);
  assert.ok(!validateBenefit({ kind: "menu", title: "Menú", value: "https://a b.mx" }).ok);
  assert.ok(validateBenefit({ kind: "menu", title: "Menú", value: "https://menu.mx/carta" }).ok);
  assert.ok(validateBenefit({ kind: "cupon", title: "Cupón", value: "http://lo-que-sea" }).ok);
});

test("returningStep: 2 horas exactas revisa; menos muestra beneficios", () => {
  assert.equal(REVIEW_AFTER_MS, 2 * 60 * 60 * 1000);
  const now = Date.parse("2026-11-24T12:00:00Z");
  assert.equal(returningStep(new Date(now - REVIEW_AFTER_MS).toISOString(), now), "review");
  assert.equal(returningStep(new Date(now - REVIEW_AFTER_MS + 1).toISOString(), now), "benefits");
  assert.equal(returningStep(new Date(now - 1000).toISOString(), now), "benefits");
  assert.equal(returningStep(null, now), "review");
  assert.equal(returningStep("basura", now), "review");
  assert.equal(returningStep("", now), "review");
});

test("hasInvalidText: controles C0, DEL y sustitutos sueltos", () => {
  assert.equal(hasInvalidText("Ana López 😀", false), false);
  assert.equal(hasInvalidText("a\u0000b", false), true);
  assert.equal(hasInvalidText("a\u0000b", true), true);
  assert.equal(hasInvalidText("a\u0007b", true), true);
  assert.equal(hasInvalidText("a\u007fb", true), true);
  assert.equal(hasInvalidText("a\ud800b", true), true);
  assert.equal(hasInvalidText("a\udc00", false), true);
  assert.equal(hasInvalidText("\ud800", false), true);
  assert.equal(hasInvalidText("a\nb\tc\r\nd", true), false);
  assert.equal(hasInvalidText("a\nb", false), true);
  assert.equal(hasInvalidText("a\tb", false), true);
});

test("captura: caracteres no válidos en nombre y correo", () => {
  for (const name of ["Ana\u0000", "Ana\nLópez", "Ana\ud800"]) {
    const r = validateCapture({ ...valid, name }, TODAY);
    assert.ok(!r.ok);
    assert.equal(!r.ok && r.errors.name, "Escribe tu nombre.");
  }
  for (const email of ["a\u0000@b.com", "a@b.com\u0001x", "a\ud800@b.com"]) {
    const r = validateCapture({ ...valid, email }, TODAY);
    assert.ok(!r.ok);
    assert.equal(!r.ok && r.errors.email, "Revisa tu correo.");
  }
});
