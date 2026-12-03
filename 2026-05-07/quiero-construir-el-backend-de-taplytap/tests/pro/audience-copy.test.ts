import { test } from "node:test";
import assert from "node:assert/strict";
import { AUDIENCE_COPY } from "@/lib/pro/audience-copy";

test("sin placa agrega un primer paso y conserva los demás", () => {
  assert.deepEqual(AUDIENCE_COPY["sin-placa"].steps, ["Pones la placa en tu mostrador", ...AUDIENCE_COPY["con-placa"].steps]);
  assert.equal(AUDIENCE_COPY["con-placa"].steps.length, 3);
});

test("ningún texto promete reseñas, lealtad, Boost ni tiempos de envío", () => {
  const all = Object.values(AUDIENCE_COPY).map((c) => Object.values(c).flat().join(" ")).join(" ").toLowerCase();
  for (const banned of ["reseña", "lealtad", "boost", "días hábiles", "envío gratis", "$"]) assert.ok(!all.includes(banned), banned);
  assert.ok(all.includes("acceso anticipado"));
});
