import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { isProCaptureEnabled } from "@/lib/pro/flags";

const original = process.env.PRO_CAPTURE_ENABLED;

afterEach(() => {
  if (original === undefined) delete process.env.PRO_CAPTURE_ENABLED;
  else process.env.PRO_CAPTURE_ENABLED = original;
});

describe("isProCaptureEnabled", () => {
  it("solo es verdadero con la cadena exacta \"true\"", () => {
    process.env.PRO_CAPTURE_ENABLED = "true";
    assert.equal(isProCaptureEnabled(), true);
  });

  it("apagado por defecto y con cualquier otro valor", () => {
    delete process.env.PRO_CAPTURE_ENABLED;
    assert.equal(isProCaptureEnabled(), false);
    for (const value of ["", "false", "TRUE", "True", "1", "yes", " true", "true "]) {
      process.env.PRO_CAPTURE_ENABLED = value;
      assert.equal(isProCaptureEnabled(), false, `valor ${JSON.stringify(value)}`);
    }
  });
});
