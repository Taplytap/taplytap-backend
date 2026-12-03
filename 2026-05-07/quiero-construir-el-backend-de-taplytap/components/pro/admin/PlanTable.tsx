"use client";

import { useState } from "react";
import type { AdminBusinessRow } from "@/lib/pro/admin-plans";
import { getPlans, type PlanId } from "@/lib/pro/plans";

const OPTIONS: { value: "" | PlanId; label: string }[] = [
  { value: "", label: "Sin plan" },
  { value: "basico", label: "Básico" },
  { value: "intermedio", label: "Intermedio" },
  { value: "pro", label: "Pro" },
];

type RowState = { plan: "" | PlanId; pending: boolean; saved: boolean; error: string | null; planSetAt: string | null };

function formatDate(value: string | null): string {
  if (!value) return "-";
  return new Date(value).toLocaleDateString("es-MX", { timeZone: "America/Mexico_City" });
}

export function PlanTable({ rows }: { rows: AdminBusinessRow[] }) {
  const [state, setState] = useState<Record<string, RowState>>(() =>
    Object.fromEntries(rows.map((r) => [r.id, { plan: r.plan ?? "", pending: false, saved: false, error: null, planSetAt: r.planSetAt }])),
  );

  async function change(row: AdminBusinessRow, next: "" | PlanId) {
    const previous = state[row.id].plan;
    setState((s) => ({ ...s, [row.id]: { ...s[row.id], plan: next, pending: true, saved: false, error: null } }));
    try {
      const response = await fetch(`/api/admin/pro/businesses/${row.id}/plan`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan: next === "" ? null : next }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error ?? "No pudimos guardar el plan.");
      }
      setState((s) => ({ ...s, [row.id]: { ...s[row.id], pending: false, saved: true, planSetAt: new Date().toISOString() } }));
    } catch (error) {
      const message = error instanceof Error ? error.message : "No pudimos guardar el plan.";
      setState((s) => ({ ...s, [row.id]: { ...s[row.id], plan: previous, pending: false, saved: false, error: message } }));
    }
  }

  if (rows.length === 0) return <p className="text-sm text-slateText">Todavía no hay negocios.</p>;

  return (
    <ul className="grid gap-3">
      {rows.map((row) => {
        const current = state[row.id];
        const cap = current.plan === "" ? 0 : (getPlans().find((p) => p.id === current.plan)?.monthlySendCap ?? 0);
        return (
          <li key={row.id} className="grid gap-3 rounded-2xl border border-line bg-white p-4 shadow-sm lg:grid-cols-[2fr_2fr_repeat(2,0.7fr)_1.4fr_1fr_1fr] lg:items-center">
            <div>
              <p className="font-semibold text-ink">{row.name}</p>
              <p className="text-xs text-slateText lg:hidden">{row.ownerEmail ?? "Sin correo"}</p>
            </div>
            <p className="hidden break-all text-sm text-slateText lg:block">{row.ownerEmail ?? "Sin correo"}</p>
            <p className="text-sm text-slateText"><span className="lg:hidden">Placas encendidas: </span>{row.platesOn}</p>
            <p className="text-sm text-slateText"><span className="lg:hidden">Clientes: </span>{row.contacts}</p>
            <div>
              <select
                aria-label={`Plan de ${row.name}`}
                value={current.plan}
                disabled={current.pending}
                onChange={(event) => change(row, event.target.value as "" | PlanId)}
                className="min-h-11 w-full rounded-xl border border-line bg-white px-3 text-sm text-gray-900 disabled:opacity-60"
              >
                {OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
              <p className="mt-1 min-h-4 text-xs" role="status">
                {current.pending ? <span className="text-slateText">Guardando…</span> : null}
                {current.saved ? <span className="text-green-700">Guardado</span> : null}
                {current.error ? <span className="text-red-700">{current.error}</span> : null}
              </p>
            </div>
            <p className="text-sm text-slateText">
              <span className="lg:hidden">Uso del mes: </span>
              {`${row.sentThisMonth} / ${cap}`}
            </p>
            <p className="text-sm text-slateText"><span className="lg:hidden">Último cambio: </span>{formatDate(current.planSetAt)}</p>
          </li>
        );
      })}
    </ul>
  );
}
