import { test } from "node:test";
import assert from "node:assert/strict";
import { REVIEW_AFTER_MS } from "@/lib/pro/capture";
import { firstName, initialStep, parseRevealedBenefits, parseStoredVisitor, storageKey, type StoredVisitor } from "@/lib/pro/capture-visitor";

const NOW = Date.parse("2026-11-24T15:00:00Z");
const CONTACT_ID = "0f8fad5b-d9cb-469f-a165-70867728950e";
const visitor = (lastSeen: string): StoredVisitor => ({ contactId: CONTACT_ID, name: "Ana López", lastSeen });

test("llave de almacenamiento por placa", () => {
  assert.equal(storageKey("demo1234"), "tt_capture_demo1234");
});

test("parseStoredVisitor: entrada válida", () => {
  const raw = JSON.stringify(visitor("2026-11-24T14:00:00.000Z"));
  assert.deepEqual(parseStoredVisitor(raw), visitor("2026-11-24T14:00:00.000Z"));
});

test("parseStoredVisitor: ignora campos extra", () => {
  const raw = JSON.stringify({ ...visitor("2026-11-24T14:00:00.000Z"), extra: 1 });
  assert.deepEqual(parseStoredVisitor(raw), visitor("2026-11-24T14:00:00.000Z"));
});

test("parseStoredVisitor: nulo, JSON inválido o forma equivocada → null", () => {
  const bad: (string | null)[] = [
    null,
    "",
    "{",
    "null",
    "42",
    '"texto"',
    "[]",
    JSON.stringify({ name: "Ana", lastSeen: "2026-11-24T14:00:00Z" }),
    JSON.stringify({ contactId: "no-es-uuid", name: "Ana", lastSeen: "2026-11-24T14:00:00Z" }),
    JSON.stringify({ contactId: CONTACT_ID, name: 5, lastSeen: "2026-11-24T14:00:00Z" }),
    JSON.stringify({ contactId: CONTACT_ID, name: "Ana", lastSeen: 5 }),
    JSON.stringify({ contactId: CONTACT_ID, lastSeen: "2026-11-24T14:00:00Z" }),
  ];
  for (const raw of bad) assert.equal(parseStoredVisitor(raw), null, String(raw));
});

test("initialStep: sin dato guardado → formulario", () => {
  assert.equal(initialStep(null, NOW), "form");
});

test("initialStep: visto hace menos de 2 horas → beneficios", () => {
  assert.equal(initialStep(visitor(new Date(NOW - 60_000).toISOString()), NOW), "benefits");
  assert.equal(initialStep(visitor(new Date(NOW - REVIEW_AFTER_MS + 1).toISOString()), NOW), "benefits");
});

test("initialStep: 2 horas o más → invitación a reseñar", () => {
  assert.equal(initialStep(visitor(new Date(NOW - REVIEW_AFTER_MS).toISOString()), NOW), "review");
  assert.equal(initialStep(visitor(new Date(NOW - 3 * 60 * 60 * 1000).toISOString()), NOW), "review");
});

test("firstName: primera palabra del nombre", () => {
  assert.equal(firstName("  Ana   López "), "Ana");
  assert.equal(firstName("Beto"), "Beto");
  assert.equal(firstName("   "), "");
});

test("initialStep: lastSeen ilegible → invitación a reseñar", () => {
  assert.equal(initialStep(visitor("ayer"), NOW), "review");
});

test("parseRevealedBenefits: conserva solo beneficios bien formados", () => {
  const good = { id: "b1", kind: "wifi", title: "WiFi gratis", value: "RomaCafe2026" };
  const list = [good, { ...good, id: "b2", kind: "nada" }, { id: "b3", kind: "cupon", title: "Cupón" }, null, "x"];
  assert.deepEqual(parseRevealedBenefits(list), [good]);
  assert.deepEqual(parseRevealedBenefits(undefined), []);
  assert.deepEqual(parseRevealedBenefits({}), []);
});
