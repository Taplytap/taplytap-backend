import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  birthdayWhatsappLink,
  formatWhatsapp,
  isBirthdayToday,
  segmentOf,
  toCsv,
  type ContactRow,
} from "@/lib/pro/contacts";

const NOW = new Date("2026-06-15T18:00:00Z");
const DAY = 24 * 60 * 60 * 1000;
const person = (over: Partial<{ visitCount: number; lastVisitAt: string; birthday: string | null }> = {}) => ({
  visitCount: 1,
  lastVisitAt: new Date(NOW.getTime() - DAY).toISOString(),
  birthday: null,
  ...over,
});

describe("segmentOf", () => {
  it("siempre incluye todos", () => assert.deepEqual(segmentOf(person(), NOW), ["todos"]));
  it("frecuentes desde 2 visitas, no con 1", () => {
    assert.ok(segmentOf(person({ visitCount: 2 }), NOW).includes("frecuentes"));
    assert.ok(!segmentOf(person({ visitCount: 1 }), NOW).includes("frecuentes"));
  });
  it("inactivos con exactamente 30 días, no con 29", () => {
    const at = (days: number) => new Date(NOW.getTime() - days * DAY).toISOString();
    assert.ok(segmentOf(person({ lastVisitAt: at(30) }), NOW).includes("inactivos"));
    assert.ok(!segmentOf(person({ lastVisitAt: at(29) }), NOW).includes("inactivos"));
  });
  it("cumple-mes según el mes en Ciudad de México", () => {
    assert.ok(segmentOf(person({ birthday: "1990-06-30" }), NOW).includes("cumple-mes"));
    assert.ok(!segmentOf(person({ birthday: "1990-07-01" }), NOW).includes("cumple-mes"));
    // 1 de julio 02:00 UTC sigue siendo 30 de junio en México.
    const edge = new Date("2026-07-01T02:00:00Z");
    assert.ok(segmentOf(person({ birthday: "1990-06-10" }), edge).includes("cumple-mes"));
  });
});

describe("isBirthdayToday", () => {
  const tz = "America/Mexico_City";
  it("23:30 del 14 en México sigue siendo el 14 aunque en UTC ya sea 15", () => {
    const now = new Date("2026-06-15T05:30:00Z");
    assert.equal(isBirthdayToday("1990-06-14", now, tz), true);
    assert.equal(isBirthdayToday("1990-06-15", now, tz), false);
  });
  it("29 de febrero cuenta el 28 en años no bisiestos", () => {
    assert.equal(isBirthdayToday("1992-02-29", new Date("2027-02-28T18:00:00Z"), tz), true);
    assert.equal(isBirthdayToday("1992-02-29", new Date("2027-03-01T18:00:00Z"), tz), false);
  });
  it("29 de febrero cuenta el 29 en años bisiestos, y no el 28", () => {
    assert.equal(isBirthdayToday("1992-02-29", new Date("2028-02-29T18:00:00Z"), tz), true);
    assert.equal(isBirthdayToday("1992-02-29", new Date("2028-02-28T18:00:00Z"), tz), false);
  });
  it("null o inválido es falso", () => {
    assert.equal(isBirthdayToday(null, NOW, tz), false);
    assert.equal(isBirthdayToday("", NOW, tz), false);
  });
});

describe("birthdayWhatsappLink", () => {
  it("lleva el mensaje exacto, 52 y solo dígitos", () => {
    const link = birthdayWhatsappLink({ whatsapp: "33 1234-5678", name: "Ana", businessName: "Café Roma" });
    const url = new URL(link);
    assert.equal(url.origin + url.pathname, "https://wa.me/523312345678");
    assert.equal(
      url.searchParams.get("text"),
      "¡Feliz cumpleaños, Ana! De parte de Café Roma, hoy tenemos un detalle para ti.",
    );
  });
  it("da formato 33 1234 5678", () => assert.equal(formatWhatsapp("3312345678"), "33 1234 5678"));
});

describe("toCsv", () => {
  const row = (over: Partial<ContactRow> = {}): ContactRow => ({
    name: "Ana",
    whatsapp: "3312345678",
    email: null,
    birthday: "1990-06-14",
    visit_count: 3,
    created_at: "2026-03-01T15:00:00Z",
    last_visit_at: "2026-06-01T15:00:00Z",
    ...over,
  });

  it("BOM, CRLF y encabezado", () => {
    const csv = toCsv([row()]);
    assert.ok(csv.startsWith("﻿Nombre,WhatsApp,Correo,Cumpleaños,Visitas,Primera visita,Última visita\r\n"));
    assert.ok(csv.includes("\r\nAna,3312345678,,1990-06-14,3,2026-03-01,2026-06-01\r\n"));
    assert.ok(!csv.replace(/\r\n/g, "").includes("\n"));
  });
  it("entrecomilla comas, comillas y saltos de línea", () => {
    const csv = toCsv([row({ name: 'Ana "La Jefa", Pérez', email: "a\nb@x.com" })]);
    assert.ok(csv.includes('"Ana ""La Jefa"", Pérez"'));
    assert.ok(csv.includes('"a\nb@x.com"'));
  });
  it("neutraliza fórmulas en cada carácter inicial", () => {
    for (const lead of ["=", "+", "-", "@", "\t", "\r"]) {
      const csv = toCsv([row({ name: `${lead}cmd` })]);
      const cell = lead === "\r" ? `"'${lead}cmd"` : `'${lead}cmd`;
      assert.ok(csv.includes(`\r\n${cell},`), `no neutralizó ${JSON.stringify(lead)}`);
    }
  });
  it("conserva acentos", () => assert.ok(toCsv([row({ name: "José Ñandú" })]).includes("José Ñandú")));
});
