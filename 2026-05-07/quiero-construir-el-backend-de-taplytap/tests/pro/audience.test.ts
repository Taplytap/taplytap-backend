import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_AUDIENCE, parseAudience } from "@/lib/pro/audience";

test("el público por defecto es con placa", () => {
  assert.equal(DEFAULT_AUDIENCE, "con-placa");
});

test("parseAudience acepta sin-placa", () => {
  assert.equal(parseAudience("sin-placa", false), "sin-placa");
});

test("parseAudience tolera mayúsculas y espacios", () => {
  assert.equal(parseAudience("  SIN-Placa ", false), "sin-placa");
});

test("parseAudience cae al default con basura, arreglos o vacío", () => {
  const junk: (string | string[] | undefined)[] = [undefined, "", "basura", "con-placa", ["sin-placa"], "sin placa"];
  for (const v of junk) {
    assert.equal(parseAudience(v, false), "con-placa");
  }
});

test("si llega código de placa siempre es con placa", () => {
  assert.equal(parseAudience("sin-placa", true), "con-placa");
  assert.equal(parseAudience(undefined, true), "con-placa");
});
