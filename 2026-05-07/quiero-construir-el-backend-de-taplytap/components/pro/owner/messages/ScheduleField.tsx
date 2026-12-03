"use client";

const MIN_LEAD_MS = 10 * 60_000;
const MAX_LEAD_MS = 60 * 24 * 60 * 60_000;

// Valor de <input type="datetime-local"> en la hora local del navegador.
function toLocalInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function scheduleBounds(now: Date): { min: string; max: string } {
  // +1 minuto de margen: el servidor vuelve a medir los 10 minutos al recibirla.
  return { min: toLocalInput(new Date(now.getTime() + MIN_LEAD_MS + 60_000)), max: toLocalInput(new Date(now.getTime() + MAX_LEAD_MS)) };
}

// La fecha elegida (hora local del navegador) como ISO, o null si está vacía o no es válida.
export function localInputToIso(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

type ScheduleFieldProps = {
  value: string;
  bounds: { min: string; max: string };
  disabled: boolean;
  onChange(next: string): void;
};

export function ScheduleField({ value, bounds, disabled, onChange }: ScheduleFieldProps) {
  return (
    <div className="tt-subir">
      <label htmlFor="tt-programar" className="text-[14px] font-semibold">
        Fecha y hora de envío
      </label>
      <input
        id="tt-programar"
        type="datetime-local"
        value={value}
        min={bounds.min}
        max={bounds.max}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        aria-describedby="tt-programar-ayuda"
        className="mt-2 block h-14 w-full min-w-0 appearance-none rounded-2xl bg-papel px-4 text-[16px] text-tinta shadow-[inset_0_0_0_1px_var(--tt-pelo),0_1px_2px_rgba(0,0,0,.04)] outline-none transition-shadow duration-300 ease-suave focus:shadow-[inset_0_0_0_2px_var(--tt-tinta)] disabled:opacity-60 sm:max-w-[320px]"
      />
      <p id="tt-programar-ayuda" className="mt-1.5 text-[13px] text-humo">
        Desde 10 minutos hasta 60 días a partir de ahora.
      </p>
    </div>
  );
}
