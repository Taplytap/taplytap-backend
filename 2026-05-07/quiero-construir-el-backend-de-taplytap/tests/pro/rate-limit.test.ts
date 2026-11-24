import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { captureRateKey, checkRateLimit, rateLimitFor, resetRateLimits } from "@/lib/pro/rate-limit";

const HOUR = 60 * 60 * 1000;

describe("checkRateLimit", () => {
  beforeEach(() => resetRateLimits());

  it("permite hasta el límite y bloquea la siguiente", () => {
    for (let i = 0; i < 20; i += 1) assert.equal(checkRateLimit("register:a", 20, HOUR, 1000 + i), true);
    assert.equal(checkRateLimit("register:a", 20, HOUR, 2000), false);
  });

  it("las peticiones bloqueadas no extienden la ventana", () => {
    for (let i = 0; i < 2; i += 1) checkRateLimit("k", 2, 1000, 0);
    assert.equal(checkRateLimit("k", 2, 1000, 500), false);
    assert.equal(checkRateLimit("k", 2, 1000, 1001), true);
  });

  it("la ventana se desliza: las viejas dejan de contar", () => {
    checkRateLimit("k", 1, HOUR, 0);
    assert.equal(checkRateLimit("k", 1, HOUR, HOUR - 1), false);
    assert.equal(checkRateLimit("k", 1, HOUR, HOUR + 1), true);
  });

  it("las claves son independientes", () => {
    assert.equal(checkRateLimit("register:a", 1, HOUR, 0), true);
    assert.equal(checkRateLimit("visit:a", 1, HOUR, 0), true);
    assert.equal(checkRateLimit("register:b", 1, HOUR, 0), true);
    assert.equal(checkRateLimit("register:a", 1, HOUR, 1), false);
  });
});

describe("rateLimitFor y captureRateKey", () => {
  it("límites por hora: register 30, visit 120, feedback 30", () => {
    assert.equal(rateLimitFor("register"), 30);
    assert.equal(rateLimitFor("visit"), 120);
    assert.equal(rateLimitFor("feedback"), 30);
  });

  it("una ruta desconocida usa el límite más estricto", () => {
    assert.equal(rateLimitFor("otra"), 30);
  });

  it("la llave incluye ruta, código e IP para no mezclar placas ni rutas", () => {
    assert.equal(captureRateKey("register", "abc123", "iphash"), "register:abc123:iphash");
    assert.notEqual(captureRateKey("register", "abc123", "iphash"), captureRateKey("register", "xyz789", "iphash"));
    assert.notEqual(captureRateKey("register", "abc123", "iphash"), captureRateKey("visit", "abc123", "iphash"));
  });
});
