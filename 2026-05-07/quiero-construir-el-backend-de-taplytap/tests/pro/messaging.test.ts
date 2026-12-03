import { test } from "node:test";
import assert from "node:assert/strict";
import {
  TEMPLATES,
  TEMPLATE_LANGUAGE,
  buildTemplate,
  campaignsPerMonth,
  canSchedule,
  dedupeKey,
  firstNameOf,
  isOptOutText,
  messagingMode,
  monthlyCap,
  planAllows,
  renderPreview,
  validateCampaignText,
  type MessageKind,
} from "@/lib/pro/messaging";
import { getPlans } from "@/lib/pro/plans";

const KINDS: MessageKind[] = ["welcome", "birthday", "inactive", "campaign"];

test("messagingMode: apagado por defecto y con valores desconocidos", () => {
  assert.equal(messagingMode({}), "off");
  assert.equal(messagingMode({ PRO_CAPTURE_ENABLED: "true" }), "off");
  assert.equal(messagingMode({ PRO_CAPTURE_ENABLED: "true", PRO_MESSAGING_MODE: "" }), "off");
  assert.equal(messagingMode({ PRO_CAPTURE_ENABLED: "true", PRO_MESSAGING_MODE: "sms" }), "off");
  assert.equal(messagingMode({ PRO_CAPTURE_ENABLED: "true", PRO_MESSAGING_MODE: "LOG" }), "off");
});

test("messagingMode: log y whatsapp solo con PRO_CAPTURE_ENABLED=true", () => {
  assert.equal(messagingMode({ PRO_CAPTURE_ENABLED: "true", PRO_MESSAGING_MODE: "log" }), "log");
  assert.equal(messagingMode({ PRO_CAPTURE_ENABLED: "true", PRO_MESSAGING_MODE: " whatsapp " }), "whatsapp");
  assert.equal(messagingMode({ PRO_MESSAGING_MODE: "whatsapp" }), "off");
  assert.equal(messagingMode({ PRO_CAPTURE_ENABLED: "false", PRO_MESSAGING_MODE: "log" }), "off");
  assert.equal(messagingMode({ PRO_CAPTURE_ENABLED: "TRUE", PRO_MESSAGING_MODE: "log" }), "off");
});

test("messagingMode: log en producción se apaga, whatsapp no", () => {
  assert.equal(messagingMode({ PRO_CAPTURE_ENABLED: "true", PRO_MESSAGING_MODE: "log", NODE_ENV: "production" }), "off");
  assert.equal(messagingMode({ PRO_CAPTURE_ENABLED: "true", PRO_MESSAGING_MODE: "whatsapp", NODE_ENV: "production" }), "whatsapp");
  assert.equal(messagingMode({ PRO_CAPTURE_ENABLED: "true", PRO_MESSAGING_MODE: "log", NODE_ENV: "development" }), "log");
});

test("planAllows: qué mensajes permite cada plan", () => {
  for (const kind of KINDS) assert.equal(planAllows(null, kind), false);
  assert.deepEqual(KINDS.filter((k) => planAllows("basico", k)), ["birthday"]);
  assert.deepEqual(KINDS.filter((k) => planAllows("intermedio", k)), KINDS);
  assert.deepEqual(KINDS.filter((k) => planAllows("pro", k)), KINDS);
});

test("monthlyCap sale de getPlans y vale 0 sin plan", () => {
  assert.equal(monthlyCap(null), 0);
  for (const plan of getPlans()) assert.equal(monthlyCap(plan.id), plan.monthlySendCap);
  assert.deepEqual([monthlyCap("basico"), monthlyCap("intermedio"), monthlyCap("pro")], [100, 400, 1000]);
});

test("campaignsPerMonth y canSchedule", () => {
  assert.deepEqual([null, "basico", "intermedio", "pro"].map((p) => campaignsPerMonth(p as never)), [0, 0, 1, 4]);
  assert.deepEqual([null, "basico", "intermedio", "pro"].map((p) => canSchedule(p as never)), [false, false, false, true]);
});

test("plantillas: textos exactos y número de parámetros", () => {
  assert.equal(TEMPLATE_LANGUAGE, "es_MX");
  assert.deepEqual(Object.keys(TEMPLATES).sort(), ["taplytap_aviso", "taplytap_bienvenida", "taplytap_cumpleanos", "taplytap_te_extranamos"]);
  assert.equal(TEMPLATES.taplytap_bienvenida.text, "Hola {{1}}, gracias por registrarte en {{2}}. Guarda este número: por aquí te avisaremos de tus beneficios. Responde BAJA para no recibir más.");
  assert.equal(TEMPLATES.taplytap_cumpleanos.text, "¡Feliz cumpleaños, {{1}}! En {{2}} tenemos un detalle para ti. Pasa a visitarnos. Responde BAJA para no recibir más.");
  assert.equal(TEMPLATES.taplytap_te_extranamos.text, "Hola {{1}}, hace tiempo que no te vemos en {{2}}. Pasa esta semana, te esperamos. Responde BAJA para no recibir más.");
  assert.equal(TEMPLATES.taplytap_aviso.text, "Hola {{1}}, {{2}} te avisa: {{3}} Responde BAJA para no recibir más.");
  assert.deepEqual(Object.values(TEMPLATES).map((t) => t.paramCount), [2, 2, 2, 3]);
});

test("buildTemplate: nombre y parámetros por tipo", () => {
  const base = { firstName: "Ana", businessName: "Café Sol" };
  assert.deepEqual(buildTemplate("welcome", base), { templateName: "taplytap_bienvenida", params: ["Ana", "Café Sol"] });
  assert.deepEqual(buildTemplate("birthday", base), { templateName: "taplytap_cumpleanos", params: ["Ana", "Café Sol"] });
  assert.deepEqual(buildTemplate("inactive", base), { templateName: "taplytap_te_extranamos", params: ["Ana", "Café Sol"] });
  assert.deepEqual(buildTemplate("campaign", { ...base, campaignText: "2x1 hoy." }), { templateName: "taplytap_aviso", params: ["Ana", "Café Sol", "2x1 hoy."] });
});

test("buildTemplate: campaña sin texto lanza error", () => {
  assert.throws(() => buildTemplate("campaign", { firstName: "Ana", businessName: "Café Sol" }));
  assert.throws(() => buildTemplate("campaign", { firstName: "Ana", businessName: "Café Sol", campaignText: "   " }));
});

test("buildTemplate: normaliza saltos, tabulaciones y espacios largos", () => {
  const msg = buildTemplate("campaign", {
    firstName: " Ana\n",
    businessName: "Café\t\tSol\r\nCentro",
    campaignText: "  Hoy      2x1\nen todo   ",
  });
  assert.deepEqual(msg.params, ["Ana", "Café Sol Centro", "Hoy 2x1 en todo"]);
  for (const p of msg.params) assert.ok(!/[\r\n\t]/.test(p) && !/ {5,}/.test(p));
});

test("buildTemplate: negocio vacío usa tu negocio favorito", () => {
  assert.deepEqual(buildTemplate("welcome", { firstName: "Ana", businessName: "  \n " }).params, ["Ana", "tu negocio favorito"]);
});

test("renderPreview sustituye los parámetros", () => {
  assert.equal(
    renderPreview(buildTemplate("welcome", { firstName: "Ana", businessName: "Café Sol" })),
    "Hola Ana, gracias por registrarte en Café Sol. Guarda este número: por aquí te avisaremos de tus beneficios. Responde BAJA para no recibir más.",
  );
  assert.equal(
    renderPreview(buildTemplate("campaign", { firstName: "Ana", businessName: "Café Sol", campaignText: "Hoy 2x1." })),
    "Hola Ana, Café Sol te avisa: Hoy 2x1. Responde BAJA para no recibir más.",
  );
  assert.equal(
    renderPreview(buildTemplate("birthday", { firstName: "Luis", businessName: "Gym Fuerte" })),
    "¡Feliz cumpleaños, Luis! En Gym Fuerte tenemos un detalle para ti. Pasa a visitarnos. Responde BAJA para no recibir más.",
  );
});

test("renderPreview no reinterpreta marcadores dentro de los valores", () => {
  const out = renderPreview(buildTemplate("welcome", { firstName: "{{2}}", businessName: "Sol" }));
  assert.ok(out.startsWith("Hola {{2}}, gracias por registrarte en Sol."));
});

test("validateCampaignText: válido recorta", () => {
  assert.deepEqual(validateCampaignText("  Hoy 2x1 en cafés. "), { ok: true, text: "Hoy 2x1 en cafés." });
  assert.deepEqual(validateCampaignText("a"), { ok: true, text: "a" });
});

test("validateCampaignText: vacío, no texto y solo espacios", () => {
  for (const raw of ["", "   ", null, undefined, 5, {}]) {
    assert.deepEqual(validateCampaignText(raw), { ok: false, error: "Escribe tu mensaje." });
  }
});

test("validateCampaignText: límite de 160 puntos de código", () => {
  assert.equal(validateCampaignText("a".repeat(160)).ok, true);
  assert.deepEqual(validateCampaignText("a".repeat(161)), { ok: false, error: "Máximo 160 caracteres." });
  assert.equal(validateCampaignText("😀".repeat(160)).ok, true);
  assert.deepEqual(validateCampaignText("😀".repeat(161)), { ok: false, error: "Máximo 160 caracteres." });
});

test("validateCampaignText: una sola línea y sin controles", () => {
  assert.deepEqual(validateCampaignText("uno\ndos"), { ok: false, error: "Escribe el mensaje en una sola línea." });
  assert.deepEqual(validateCampaignText("uno\r\ndos"), { ok: false, error: "Escribe el mensaje en una sola línea." });
  assert.deepEqual(validateCampaignText("uno\tdos"), { ok: false, error: "Escribe el mensaje en una sola línea." });
  assert.equal(validateCampaignText("uno\u0000dos").ok, false);
});

test("validateCampaignText: sin enlaces", () => {
  const err = { ok: false, error: "No incluyas enlaces en el mensaje." };
  for (const t of ["mira http://x.mx", "HTTPS://x.mx", "entra a www.cafe.mx", "WWW.cafe.mx", "cafe.com/oferta", "Cafe.COM/oferta"]) {
    assert.deepEqual(validateCampaignText(t), err, t);
  }
  // Un dominio suelto, aunque no tenga "/", también es un enlace.
  assert.equal(validateCampaignText("Ven por tu café.com amigos").ok, false);
});

test("dedupeKey: formato por tipo", () => {
  assert.equal(dedupeKey("welcome", { contactId: "c1" }), "welcome:c1");
  assert.equal(dedupeKey("birthday", { contactId: "c1", year: 2026 }), "birthday:c1:2026");
  assert.equal(dedupeKey("inactive", { contactId: "c1", lastVisitDate: "2026-09-01" }), "inactive:c1:2026-09-01");
  assert.equal(dedupeKey("campaign", { contactId: "c1", campaignId: "k9" }), "campaign:k9:c1");
});

test("dedupeKey: falta un campo requerido", () => {
  assert.throws(() => dedupeKey("welcome", { contactId: "" }));
  assert.throws(() => dedupeKey("birthday", { contactId: "c1" }));
  assert.throws(() => dedupeKey("inactive", { contactId: "c1" }));
  assert.throws(() => dedupeKey("campaign", { contactId: "c1" }));
});

test("isOptOutText: palabras de baja exactas", () => {
  for (const t of ["BAJA", "baja", " Baja ", "STOP", "stop.", "ALTO", "alto!", "Cancelar", "cancelar", "no quiero", "NO QUIERO", "No  quiero", "ya no", "Ya no.", "darme de baja", "dar de baja", "¡BAJA!", "  stop  \n"]) {
    assert.equal(isOptOutText(t), true, t);
  }
});

test("isOptOutText: acentos y mayúsculas", () => {
  assert.equal(isOptOutText("BÁJA"), true);
  assert.equal(isOptOutText("CANCÉLAR"), true);
});

test("isOptOutText: empieza con baja o stop", () => {
  assert.equal(isOptOutText("baja por favor"), true);
  assert.equal(isOptOutText("Stop ya"), true);
});

test("isOptOutText: la palabra dentro de una frase no cuenta", () => {
  for (const t of ["a qué hora baja el precio", "trabajan hasta alto de la noche", "gracias", "", "   ", "hola", "bajas", "stopper", "quiero reservar"]) {
    assert.equal(isOptOutText(t), false, t);
  }
});

test("firstNameOf: primer nombre", () => {
  assert.equal(firstNameOf("Ana López"), "Ana");
  assert.equal(firstNameOf("  María   José  "), "María");
  assert.equal(firstNameOf("José-Luis Pérez"), "José-Luis");
  assert.equal(firstNameOf("Ana\tLópez"), "Ana");
});

test("firstNameOf: quita puntuación de los extremos", () => {
  assert.equal(firstNameOf("¡Ana! López"), "Ana");
  assert.equal(firstNameOf("\"Ana\""), "Ana");
  assert.equal(firstNameOf("O'Neil"), "O'Neil");
});

test("firstNameOf: máximo 30 puntos de código", () => {
  assert.equal(firstNameOf("a".repeat(50)), "a".repeat(30));
  assert.equal(Array.from(firstNameOf("é".repeat(40))).length, 30);
});

test("firstNameOf: sin nada usable devuelve cliente", () => {
  for (const t of ["", "   ", "😀", "😀 Ana", "...", "---", "!!! ???"]) {
    assert.equal(firstNameOf(t), "cliente", t);
  }
  assert.equal(firstNameOf("Ana 😀"), "Ana");
});

// --- Enlaces y dominios en el texto de una campaña ------------------------------------------------

const LINK_ERROR = "No incluyas enlaces en el mensaje.";

test("validateCampaignText rechaza enlaces y dominios", () => {
  const rejected = [
    "Entra a http://promo.mx hoy",
    "Mira https://x.co/abc",
    "Visita www.cafesol.mx",
    "Visita WWW.cafesol.mx",
    "bit.ly/x",
    "Escríbenos en promo.mx",
    "Compra en tienda.com ya",
    "Ve a tienda.com.",
    "Ve a tienda.com/ofertas",
    "Ve a tienda.com, es gratis",
    "Visita cafe.sol.mx hoy",
    "Ve a pro​mo.mx hoy",
    "Ve a h​ttp://x",
    "Sigue en insta.gram/cafe",
    "Mira tienda.shop!",
    "Mira promo.MX",
  ];
  for (const text of rejected) {
    assert.deepEqual(validateCampaignText(text), { ok: false, error: LINK_ERROR }, text);
  }
});

test("validateCampaignText permite precios, abreviaturas y puntuación normal", () => {
  const allowed = [
    "Hoy 2x1 en cafés de 4 p.m. a 6 p.m.",
    "Café a 2.50 solo hoy",
    "Pregunta por Sr. Juan en caja",
    "Dr. López te espera",
    "Llega a las 5.30 y llévate un postre",
    "Hola, 20% de descuento. Ven pronto",
    "Descuento del 10.5% en todo",
    "Tel 33.1234.5678 para reservar",
    "etc. etc. y más",
    "Ven a las 9 a.m. por tu café",
    "Promo válida del 1.o al 5.o de mes",
    "Lic. Ana te atiende hoy",
    "Sra. Pérez, te esperamos con pan fresco",
    "Ing. Ruiz abre a las 8 a.m. en punto",
    "Agua de 1.5 L por solo 12.90",
    "Pasa a las 7 p.m. por tu pan dulce",
  ];
  for (const text of allowed) {
    assert.deepEqual(validateCampaignText(text), { ok: true, text }, text);
  }
});

test("buildTemplate limpia el nombre del negocio como los avisos del webhook", () => {
  const long = "N".repeat(80);
  assert.equal(buildTemplate("welcome", { firstName: "Ana", businessName: long }).params[1], "N".repeat(60));
  assert.equal(buildTemplate("welcome", { firstName: "Ana", businessName: "Café https://evil.mx Sol" }).params[1], "Café Sol");
  assert.equal(buildTemplate("welcome", { firstName: "Ana", businessName: "www.evil.mx" }).params[1], "tu negocio favorito");
  assert.equal(buildTemplate("birthday", { firstName: "Ana", businessName: "   " }).params[1], "tu negocio favorito");
  assert.equal(buildTemplate("welcome", { firstName: "Ana", businessName: "😀".repeat(70) }).params[1], "😀".repeat(60));
});
