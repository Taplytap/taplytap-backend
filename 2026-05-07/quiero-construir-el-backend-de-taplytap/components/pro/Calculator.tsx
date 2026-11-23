"use client";

import { useId, useState } from "react";
import { estimate } from "@/lib/pro/calculator";

const NUMBER = new Intl.NumberFormat("es-MX");

function toNumber(value: string): number {
  const parsed = Number(value);
  return value.trim() === "" || !Number.isFinite(parsed) ? 0 : parsed;
}

type FieldProps = {
  label: string;
  value: string;
  onChange(next: string): void;
  prefix?: string;
};

function Field({ label, value, onChange, prefix }: FieldProps) {
  const id = useId();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="block text-[13px] font-medium text-humo lg:text-[14px]">
        {label}
      </label>
      <div className="mt-2 flex h-14 items-center rounded-2xl bg-papel px-4 shadow-[inset_0_0_0_1px_var(--tt-pelo),0_1px_2px_rgba(0,0,0,.04)] transition-shadow duration-300 ease-suave focus-within:shadow-[inset_0_0_0_2px_var(--tt-tinta)]">
        {prefix ? (
          <span aria-hidden="true" className="mr-1 font-display text-[22px] text-humo">
            {prefix}
          </span>
        ) : null}
        <input
          id={id}
          type="number"
          inputMode="numeric"
          min={0}
          step={1}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="w-full min-w-0 appearance-none bg-transparent font-display text-[22px] text-tinta outline-none [-moz-appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
      </div>
    </div>
  );
}

export function Calculator() {
  const [customers, setCustomers] = useState("300");
  const [ticket, setTicket] = useState("250");
  const result = estimate({ customersPerWeek: toNumber(customers), ticketMxn: toNumber(ticket) });

  return (
    <section aria-labelledby="tt-cuanto">
      <h2 id="tt-cuanto" className="font-display text-[30px] leading-[1.05] tracking-[-0.01em] lg:text-[44px]">
        Cuánto puede dejarte
      </h2>
      <div className="mt-6 rounded-[30px] bg-[var(--tt-cascara)] p-[5px] shadow-[0_0_0_1px_var(--tt-pelo)] lg:mt-10 lg:rounded-[36px] lg:p-[7px]">
        <div className="grid gap-[5px] lg:grid-cols-2 lg:gap-[7px]">
          <div className="grid grid-cols-2 gap-3 rounded-[25px] p-4 lg:content-center lg:gap-5 lg:rounded-[29px] lg:p-8">
            <Field label="Clientes por semana" value={customers} onChange={setCustomers} />
            <Field label="Ticket promedio" value={ticket} onChange={setTicket} prefix="$" />
          </div>
          <div
            aria-live="polite"
            className="rounded-[25px] bg-tinta px-5 pb-6 pt-5 text-papel shadow-[inset_0_1px_1px_rgba(255,255,255,.12),0_26px_44px_-26px_rgba(0,0,0,.45)] lg:rounded-[29px] lg:px-8 lg:pb-8 lg:pt-7"
          >
            <p className="font-display leading-[1.05]">
              <span className="block text-[16px] opacity-70 lg:text-[18px]">Hasta </span>
              <span className="mt-1 block text-[46px] tracking-[-0.02em] text-lima lg:text-[64px]">
                ${NUMBER.format(result.extraRevenueMxn)}
              </span>
              <span className="block text-[20px] lg:text-[24px]"> más al mes</span>
            </p>
            <p className="mt-4 text-[14px] leading-[1.4] opacity-75 lg:text-[15px]">
              {NUMBER.format(result.contactsPerMonth)} contactos nuevos al mes · {NUMBER.format(result.extraVisitsPerMonth)}{" "}
              visitas de regreso
            </p>
          </div>
        </div>
      </div>
      <p className="mt-4 max-w-[52ch] text-[13px] leading-[1.5] text-humo lg:text-[14px]">
        Estimación: 3 de cada 10 clientes se registran y 1 de cada 10 regresa por un mensaje. Tu resultado puede variar.
      </p>
    </section>
  );
}
