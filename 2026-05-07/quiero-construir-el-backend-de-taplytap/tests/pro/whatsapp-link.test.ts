import { test } from "node:test";
import assert from "node:assert/strict";
import { buildPlanRequestLink, buildWhatsappLink } from "@/lib/pro/whatsapp-link";

test("arma el enlace de WhatsApp", () => {
  const url = buildWhatsappLink({ phone: "523327940448", businessName: "Café Roma & Co", goalChip: "Recuperar inactivos", planName: "Intermedio" });
  assert.ok(url.startsWith("https://wa.me/523327940448?text="));
  assert.equal(decodeURIComponent(url.split("text=")[1]),
    "Hola, me interesa TaplyTap Pro. Soy de Café Roma & Co. Ya tengo mi placa y quiero acceso anticipado. Objetivo: Recuperar inactivos. Plan: Intermedio.");
});

test("limpia el teléfono", () => {
  assert.ok(buildWhatsappLink({ phone: "+52 33 2794 0448", businessName: "X", goalChip: "Y", planName: "Z" }).startsWith("https://wa.me/523327940448?"));
});

test("arma el texto para quien aún no tiene placa", () => {
  const url = buildWhatsappLink({ phone: "523327940448", businessName: "Café Roma", goalChip: "Que regresen más", planName: "Básico", hasPlate: false });
  assert.equal(decodeURIComponent(url.split("text=")[1]),
    "Hola, me interesa TaplyTap Pro. Soy de Café Roma. Aún no tengo placa. Objetivo: Que regresen más. Plan: Básico.");
});

test("arma el enlace para pedir un plan", () => {
  const url = buildPlanRequestLink({ phone: "+52 33 2794 0448", businessName: "Café Roma & Co" });
  assert.ok(url.startsWith("https://wa.me/523327940448?text="));
  assert.equal(decodeURIComponent(url.split("text=")[1]),
    "Hola, soy de Café Roma & Co. Quiero activar los mensajes de TaplyTap Pro.");
});
