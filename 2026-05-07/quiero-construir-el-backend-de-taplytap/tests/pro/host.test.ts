import assert from "node:assert/strict";
import test from "node:test";
import { isProHost, proRewritePath } from "@/lib/pro/host";

test("reconoce el dominio de Pro", () => {
  assert.equal(isProHost("pro.taplytap.io"), true);
  assert.equal(isProHost("PRO.taplytap.io"), true);
  assert.equal(isProHost("pro.localhost:3000"), true);
  assert.equal(isProHost("pro.localhost:3107"), true);
  for (const h of ["app.taplytap.io", "taplytap.io", "pro.taplytap.io.evil.com", "pro.taplytap.io:3000", "pro.localhost", "pro.localhost:abc", "", null]) {
    assert.equal(isProHost(h), false);
  }
});

test("solo reescribe la raíz del dominio de Pro", () => {
  assert.equal(proRewritePath("pro.taplytap.io", "/"), "/pro");
  assert.equal(proRewritePath("pro.taplytap.io", "/login"), null);
  assert.equal(proRewritePath("app.taplytap.io", "/"), null);
});
