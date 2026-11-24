import type { Contact } from "@/lib/types";

// Piezas puras de la base de clientes: segmentos, cumpleaños, enlace de WhatsApp y CSV.

export type ContactSegment = "todos" | "frecuentes" | "inactivos" | "cumple-mes";

export const SEGMENTS: readonly { id: ContactSegment; label: string }[] = [
  { id: "todos", label: "Todos" },
  { id: "frecuentes", label: "Frecuentes" },
  { id: "inactivos", label: "Inactivos" },
  { id: "cumple-mes", label: "Cumplen este mes" },
];

export const MX_TIME_ZONE = "America/Mexico_City";
export const INACTIVE_DAYS = 30;
export const PAGE_SIZE = 50;
export const EXPORT_LIMIT = 5000;

const DAY_MS = 24 * 60 * 60 * 1000;

export type ContactRow = Pick<
  Contact,
  "name" | "whatsapp" | "email" | "birthday" | "visit_count" | "created_at" | "last_visit_at"
>;

export function parseSegment(value: unknown): ContactSegment {
  return SEGMENTS.find((s) => s.id === value)?.id ?? "todos";
}

export function inactiveCutoff(now: Date): Date {
  return new Date(now.getTime() - INACTIVE_DAYS * DAY_MS);
}

// Año, mes y día calendario de un instante en la zona horaria dada.
export function zonedParts(date: Date, timeZone: string): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const pick = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return { year: pick("year"), month: pick("month"), day: pick("day") };
}

export function birthdayParts(birthday: string | null): { month: number; day: number } | null {
  const match = /^\d{4}-(\d{2})-(\d{2})/.exec(birthday ?? "");
  if (!match) return null;
  return { month: Number(match[1]), day: Number(match[2]) };
}

function isLeap(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function isBirthdayThisMonth(birthday: string | null, now: Date, timeZone: string = MX_TIME_ZONE): boolean {
  const b = birthdayParts(birthday);
  return b !== null && b.month === zonedParts(now, timeZone).month;
}

export function isBirthdayToday(birthday: string | null, now: Date, timeZone: string = MX_TIME_ZONE): boolean {
  const b = birthdayParts(birthday);
  if (!b) return false;
  const today = zonedParts(now, timeZone);
  if (b.month === 2 && b.day === 29 && !isLeap(today.year)) return today.month === 2 && today.day === 28;
  return b.month === today.month && b.day === today.day;
}

export function segmentOf(
  c: { visitCount: number; lastVisitAt: string; birthday: string | null },
  now: Date,
): ContactSegment[] {
  const segments: ContactSegment[] = ["todos"];
  if (c.visitCount >= 2) segments.push("frecuentes");
  const last = new Date(c.lastVisitAt).getTime();
  if (Number.isFinite(last) && last <= inactiveCutoff(now).getTime()) segments.push("inactivos");
  if (isBirthdayThisMonth(c.birthday, now)) segments.push("cumple-mes");
  return segments;
}

export function whatsappDigits(whatsapp: string): string {
  const digits = whatsapp.replace(/\D/g, "");
  return digits.length > 10 ? digits.slice(-10) : digits;
}

export function formatWhatsapp(whatsapp: string): string {
  const d = whatsappDigits(whatsapp);
  return d.length === 10 ? `${d.slice(0, 2)} ${d.slice(2, 6)} ${d.slice(6)}` : whatsapp;
}

export function whatsappUrl(whatsapp: string): string {
  return `https://wa.me/52${whatsappDigits(whatsapp)}`;
}

export function birthdayWhatsappLink(input: { whatsapp: string; name: string; businessName: string }): string {
  const text = `¡Feliz cumpleaños, ${input.name}! De parte de ${input.businessName}, hoy tenemos un detalle para ti.`;
  return `${whatsappUrl(input.whatsapp)}?text=${encodeURIComponent(text)}`;
}

export function shortDate(value: string | null): string {
  if (!value) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const { year, month, day } = zonedParts(date, MX_TIME_ZONE);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

// Fecha legible ("3 mar 2026") a partir de una fecha o instante.
export function readableDate(value: string | null): string {
  const iso = shortDate(value);
  if (!iso) return "";
  const [year, month, day] = iso.split("-").map(Number);
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

const CSV_HEADER = ["Nombre", "WhatsApp", "Correo", "Cumpleaños", "Visitas", "Primera visita", "Última visita"];

function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /["\n\r,]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(rows: ContactRow[]): string {
  const lines = [CSV_HEADER, ...rows.map((r) => [
    r.name,
    r.whatsapp,
    r.email ?? "",
    shortDate(r.birthday),
    String(r.visit_count),
    shortDate(r.created_at),
    shortDate(r.last_visit_at),
  ])];
  return `﻿${lines.map((line) => line.map(csvCell).join(",")).join("\r\n")}\r\n`;
}
