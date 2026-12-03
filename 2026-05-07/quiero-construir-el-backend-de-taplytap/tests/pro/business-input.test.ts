import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { validateBusinessPatch } from "@/lib/pro/business-input";

describe("validateBusinessPatch", () => {
  it("entrada que no es un objeto: parche vacío", () => {
    for (const input of [null, undefined, "x", 3, ["name"]]) {
      assert.deepEqual(validateBusinessPatch(input), { ok: true, patch: {} });
    }
  });

  it("nombre: 2 a 80 caracteres, recortado", () => {
    assert.deepEqual(validateBusinessPatch({ name: "  Café Luna " }), { ok: true, patch: { name: "Café Luna" } });
    assert.deepEqual(validateBusinessPatch({ name: "ab" }), { ok: true, patch: { name: "ab" } });
    assert.deepEqual(validateBusinessPatch({ name: "a".repeat(80) }), { ok: true, patch: { name: "a".repeat(80) } });
    const error = { ok: false, errors: { name: "Escribe el nombre de tu negocio." } };
    assert.deepEqual(validateBusinessPatch({ name: "a" }), error);
    assert.deepEqual(validateBusinessPatch({ name: "   " }), error);
    assert.deepEqual(validateBusinessPatch({ name: "a".repeat(81) }), error);
    assert.deepEqual(validateBusinessPatch({ name: 42 }), error);
  });

  it("nombre: cuenta caracteres, no unidades UTF-16", () => {
    assert.deepEqual(validateBusinessPatch({ name: "😀".repeat(80) }), { ok: true, patch: { name: "😀".repeat(80) } });
    assert.equal(validateBusinessPatch({ name: "😀".repeat(81) }).ok, false);
    assert.equal(validateBusinessPatch({ name: "😀" }).ok, false);
  });

  it("enlace: solo https; vacío o null lo borra", () => {
    assert.deepEqual(validateBusinessPatch({ googleReviewUrl: " https://g.page/r/x/review " }), {
      ok: true,
      patch: { googleReviewUrl: "https://g.page/r/x/review" },
    });
    assert.deepEqual(validateBusinessPatch({ googleReviewUrl: null }), { ok: true, patch: { googleReviewUrl: null } });
    assert.deepEqual(validateBusinessPatch({ googleReviewUrl: "  " }), { ok: true, patch: { googleReviewUrl: null } });
    const error = { ok: false, errors: { googleReviewUrl: "Pega un enlace que empiece con https://" } };
    for (const bad of ["http://g.page/x", "javascript:alert(1)", "g.page/x", "https://a b.com", 5, "https://"]) {
      assert.deepEqual(validateBusinessPatch({ googleReviewUrl: bad }), error);
    }
  });

  it("giro desconocido cae en otro; giro válido pasa", () => {
    assert.deepEqual(validateBusinessPatch({ giro: "gimnasio" }), { ok: true, patch: { giro: "gimnasio" } });
    assert.deepEqual(validateBusinessPatch({ giro: "nave espacial" }), { ok: true, patch: { giro: "otro" } });
    assert.deepEqual(validateBusinessPatch({ giro: 7 }), { ok: true, patch: { giro: "otro" } });
  });

  it("reúne los errores de nombre y enlace juntos", () => {
    assert.deepEqual(validateBusinessPatch({ name: "", googleReviewUrl: "http://x" }), {
      ok: false,
      errors: {
        name: "Escribe el nombre de tu negocio.",
        googleReviewUrl: "Pega un enlace que empiece con https://",
      },
    });
  });
});
