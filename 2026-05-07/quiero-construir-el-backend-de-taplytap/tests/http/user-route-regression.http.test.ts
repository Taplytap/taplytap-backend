import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { createPlate, createUser, randomId, serviceClient } from "../db/helpers";

// Prueba HTTP de la ruta de escaneo contra la app corriendo con la base LOCAL.
// Primero: `npm run db:start` y `npm run dev:local`. Luego: `npm run test:http`.
const APP_URL = (process.env.APP_TEST_URL ?? "http://localhost:3110").replace(/\/$/, "");
const db = serviceClient();
const userIds: string[] = [];
const codes: string[] = [];

function get(path: string): Promise<Response> {
  return fetch(`${APP_URL}${path}`, { redirect: "manual" });
}

function location(res: Response): string | null {
  return res.headers.get("location");
}

function isRedirect(res: Response): boolean {
  return res.status === 307 || res.status === 308;
}

async function newOwner(): Promise<string> {
  const id = await createUser(db);
  userIds.push(id);
  return id;
}

async function plate(owner: string, overrides: Record<string, unknown> = {}): Promise<string> {
  const code = await createPlate(db, owner, overrides);
  codes.push(code);
  return code;
}

async function scanCount(code: string): Promise<{ total: number; statuses: string[] }> {
  const { data, error } = await db.from("scan_events").select("status_at_scan").eq("code", code);
  assert.equal(error, null, `scan_events: ${error?.message}`);
  return { total: data?.length ?? 0, statuses: (data ?? []).map((r) => r.status_at_scan as string) };
}

async function captureSetup(
  owner: string,
  opts: { businessName: string; value: string; active: boolean },
): Promise<string> {
  const { data: business, error } = await db
    .from("businesses")
    .insert({ owner_user_id: owner, name: opts.businessName, giro: "restaurante" })
    .select("id")
    .single();
  assert.equal(error, null, `businesses: ${error?.message}`);
  const { error: benefitError } = await db.from("benefits").insert({
    business_id: business?.id,
    kind: "wifi",
    title: "WiFi de prueba",
    value: opts.value,
    is_active: opts.active,
  });
  assert.equal(benefitError, null, `benefits: ${benefitError?.message}`);
  return plate(owner, { mode: "capture", business_id: business?.id, business_name: opts.businessName });
}

before(async () => {
  try {
    await fetch(`${APP_URL}/`, { redirect: "manual" });
  } catch {
    throw new Error(
      `No pude conectar con la app en ${APP_URL}. Corre \`npm run dev:local\` en otra terminal ` +
        "(o define APP_TEST_URL) y vuelve a lanzar `npm run test:http`.",
    );
  }
});

// Borrar usuarios borra en cascada negocios y beneficios; las placas y escaneos se limpian aparte.
after(async () => {
  if (codes.length > 0) {
    await db.from("scan_events").delete().in("code", codes);
    await db.from("qr_codes").delete().in("code", codes);
  }
  for (const id of userIds) await db.auth.admin.deleteUser(id);
});

describe("/user/[code] sigue igual para placas que no son de captura", () => {
  it("activa en reseña, sin Boost: redirige a destination_url y registra un escaneo", async () => {
    const owner = await newOwner();
    const destination = `https://g.page/r/${randomId("r")}/review`;
    const code = await plate(owner, { destination_url: destination });
    const res = await get(`/user/${code}`);
    assert.ok(isRedirect(res), `esperaba 307/308 y llegó ${res.status}`);
    assert.equal(location(res), destination);
    const scans = await scanCount(code);
    assert.equal(scans.total, 1);
    assert.deepEqual(scans.statuses, ["active"]);
  });

  it("inactiva: redirige a /activate/<code>", async () => {
    const owner = await newOwner();
    const code = await plate(owner, { status: "inactive" });
    const res = await get(`/user/${code}`);
    assert.ok(isRedirect(res), `esperaba 307/308 y llegó ${res.status}`);
    assert.equal(location(res), `/activate/${code}`);
  });

  it("bloqueada: 200, 'Placa bloqueada' y sin la hoja de estilos de captura", async () => {
    const owner = await newOwner();
    const code = await plate(owner, { status: "blocked" });
    const res = await get(`/user/${code}`);
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.ok(html.includes("Placa bloqueada"));
    assert.ok(!html.includes("fonts.googleapis.com"), "la página de reseña no debe cargar los estilos de /pro");
  });

  it("código desconocido: 200 y 'Placa no encontrada'", async () => {
    const res = await get(`/user/${randomId("nox")}`);
    assert.equal(res.status, 200);
    assert.ok((await res.text()).includes("Placa no encontrada"));
  });
});

describe("placa en captura", () => {
  it("con beneficio activo: /user redirige a /c, escanea, y /c no filtra el valor", async () => {
    const owner = await newOwner();
    const businessName = `Cafe ${randomId("n")}`;
    const value = randomId("SECRETO");
    const code = await captureSetup(owner, { businessName, value, active: true });

    const scan = await get(`/user/${code}`);
    assert.ok(isRedirect(scan), `esperaba 307/308 y llegó ${scan.status}`);
    assert.equal(location(scan), `/c/${code}`);
    assert.equal((await scanCount(code)).total, 1);

    const page = await get(`/c/${code}`);
    assert.equal(page.status, 200);
    const html = await page.text();
    assert.ok(html.includes(businessName), "debe mostrar el nombre del negocio");
    assert.ok(!html.includes(value), "el valor del beneficio no debe estar en el HTML antes de registrarse");
  });

  it("cuyo único beneficio está inactivo: se comporta como reseña", async () => {
    const owner = await newOwner();
    const destination = `https://g.page/r/${randomId("r")}/review`;
    const code = await captureSetup(owner, { businessName: "Cafe Sin Beneficios", value: randomId("OFF"), active: false });
    await db.from("qr_codes").update({ destination_url: destination }).eq("code", code);
    const res = await get(`/user/${code}`);
    assert.ok(isRedirect(res), `esperaba 307/308 y llegó ${res.status}`);
    assert.equal(location(res), destination);
  });

  it("/c/<code> desconocido: 200 y 'Placa no disponible'", async () => {
    const res = await get(`/c/${randomId("nox")}`);
    assert.equal(res.status, 200);
    assert.ok((await res.text()).includes("Placa no disponible"));
  });

  it("/c/<code> de una placa bloqueada: 200, 'Placa no disponible' y sin redirección", async () => {
    const owner = await newOwner();
    const code = await plate(owner, { status: "blocked" });
    const res = await get(`/c/${code}`);
    assert.equal(res.status, 200);
    assert.equal(location(res), null);
    assert.ok((await res.text()).includes("Placa no disponible"));
  });

  it("/c/<code> de una placa inactiva: 200 y 'Placa no disponible'", async () => {
    const owner = await newOwner();
    const code = await plate(owner, { status: "inactive" });
    const res = await get(`/c/${code}`);
    assert.equal(res.status, 200);
    assert.equal(location(res), null);
    assert.ok((await res.text()).includes("Placa no disponible"));
  });

  it("/c/<code> de una placa activa en reseña: redirige a /user/<code>, nunca al destino", async () => {
    const owner = await newOwner();
    const code = await plate(owner, { destination_url: `https://g.page/r/${randomId("r")}/review` });
    const res = await get(`/c/${code}`);
    assert.ok(isRedirect(res), `esperaba 307/308 y llegó ${res.status}`);
    assert.equal(location(res), `/user/${code}`);
  });

  it("/c/<code> publica noindex", async () => {
    const owner = await newOwner();
    const code = await captureSetup(owner, { businessName: "Cafe Noindex", value: randomId("V"), active: true });
    const html = await (await get(`/c/${code}`)).text();
    assert.match(html, /<meta name="robots" content="noindex, nofollow"/);
  });
});
