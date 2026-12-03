import { test } from "node:test";
import assert from "node:assert/strict";
import { isMissingSchemaError } from "@/lib/pro/schema-guard";

test("reconoce los códigos de objeto inexistente de Postgres y PostgREST", () => {
  for (const code of ["42P01", "42883", "42703", "PGRST202", "PGRST205", "PGRST204"]) {
    assert.equal(isMissingSchemaError({ code, message: "x" }), true, code);
  }
});

test("reconoce un Error con la propiedad code", () => {
  const error = Object.assign(new Error("webhook: opt-out"), { code: "42P01" });
  assert.equal(isMissingSchemaError(error), true);
});

test("otros errores y valores no son esquema faltante", () => {
  for (const value of [{ code: "23505" }, { code: "PGRST116" }, { code: 42883 }, { message: "relation does not exist" }, new Error("boom"), null, undefined, "42P01", 5]) {
    assert.equal(isMissingSchemaError(value), false, JSON.stringify(value));
  }
});
