"use client";

type MessageSwitchProps = {
  on: boolean;
  disabled: boolean;
  labelledBy: string;
  describedBy: string;
  onChange(next: boolean): void;
};

// Mismo interruptor que PowerSwitch (forma, lima y rebote), con nombre propio para cada mensaje:
// PowerSwitch se anuncia como "Encender o apagar la placa", que aquí sería engañoso.
export function MessageSwitch({ on, disabled, labelledBy, describedBy, onChange }: MessageSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className="relative h-11 w-[78px] flex-none cursor-pointer rounded-full transition-transform duration-200 ease-suave active:scale-[.96] disabled:cursor-default disabled:opacity-50 disabled:active:scale-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-tinta"
    >
      <span aria-hidden="true" className="absolute inset-0 rounded-full bg-[var(--tt-apagado)]" />
      <span
        aria-hidden="true"
        className={`absolute inset-0 rounded-full bg-lima shadow-[0_0_0_5px_var(--tt-brillo)] transition-opacity duration-500 ease-suave ${
          on ? "opacity-100" : "opacity-0"
        }`}
      />
      <span
        aria-hidden="true"
        className={`absolute left-1 top-1 h-9 w-9 rounded-full bg-white shadow-[0_2px_6px_rgba(0,0,0,.28),inset_0_1px_1px_rgba(255,255,255,.6)] transition-transform duration-[550ms] ease-rebote ${
          on ? "translate-x-[34px]" : "translate-x-0"
        }`}
      />
    </button>
  );
}
