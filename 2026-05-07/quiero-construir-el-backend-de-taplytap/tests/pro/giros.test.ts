import { test } from "node:test";
import assert from "node:assert/strict";
import { GIROS, parseGiro } from "@/lib/pro/giros";

test("lista de giros con vocabulario", () => {
  assert.deepEqual(GIROS.map((g) => [g.id, g.label, g.clientWord]), [
    ["restaurante", "Restaurante", "comensales"],
    ["barberia", "Barbería", "clientes"],
    ["salon-spa", "Salón y spa", "clientas"],
    ["gimnasio", "Gimnasio", "miembros"],
    ["clinica", "Clínica", "pacientes"],
    ["otro", "Otro", "clientes"],
  ]);
});

test("beneficios sugeridos", () => {
  const byId = Object.fromEntries(GIROS.map((g) => [g.id, g.suggestedBenefits.map((b) => `${b.kind}/${b.title}`)]));
  assert.deepEqual(byId["restaurante"], ["wifi/WiFi gratis", "menu/Menú digital", "cupon/Cortesía en tu próxima visita"]);
  assert.deepEqual(byId["barberia"], ["cupon/Descuento en tu próximo corte", "otro/Bebida de cortesía"]);
  assert.deepEqual(byId["salon-spa"], ["cupon/Descuento en tu próxima cita", "menu/Catálogo de servicios"]);
  assert.deepEqual(byId["gimnasio"], ["cupon/Clase de prueba gratis", "wifi/WiFi gratis"]);
  assert.deepEqual(byId["clinica"], ["cupon/Descuento en tu próxima consulta", "wifi/WiFi gratis"]);
  assert.deepEqual(byId["otro"], ["cupon/Descuento en tu próxima visita", "wifi/WiFi gratis"]);
});

test("parseGiro: válido pasa, desconocido cae en otro", () => {
  for (const g of GIROS) assert.equal(parseGiro(g.id), g.id);
  for (const bad of ["pizzeria", "", null, undefined, 3, {}, "Restaurante"]) assert.equal(parseGiro(bad), "otro");
});
