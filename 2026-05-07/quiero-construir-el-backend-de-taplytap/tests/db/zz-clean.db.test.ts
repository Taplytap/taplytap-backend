import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { serviceClient } from "./helpers";

const db = serviceClient();

// Corre al final (orden alfabético): ninguna prueba debe dejar basura en la base compartida.
describe("la base queda limpia tras la suite", () => {
  it("no quedan renglones de cola para el negocio sembrado Café Roma", async () => {
    const { data: businesses } = await db.from("businesses").select("id").eq("name", "Café Roma");
    const ids = (businesses ?? []).map((row) => row.id as string);
    if (ids.length === 0) return; // sin sembrado local no hay nada que proteger
    const { count, error } = await db.from("outbox_messages").select("id", { count: "exact", head: true }).in("business_id", ids);
    assert.equal(error, null, error?.message);
    assert.equal(count, 0);
  });

  it("no hay envíos con sent_at en la última hora del reloj real", async () => {
    const since = new Date(Date.now() - 3_600_000).toISOString();
    const until = new Date(Date.now() + 3_600_000).toISOString();
    const { count, error } = await db
      .from("outbox_messages")
      .select("id", { count: "exact", head: true })
      .eq("status", "sent")
      .gte("sent_at", since)
      .lte("sent_at", until);
    assert.equal(error, null, error?.message);
    assert.equal(count, 0);
  });
});
