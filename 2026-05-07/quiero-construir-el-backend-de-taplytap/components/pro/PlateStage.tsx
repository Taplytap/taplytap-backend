"use client";

type PlateStageProps = {
  on: boolean;
  message: string;
  businessLabel?: string;
};

const SHELL =
  "rounded-[26px] bg-[var(--tt-cascara)] p-[5px] shadow-[0_0_0_1px_var(--tt-pelo),0_26px_44px_-26px_rgba(0,0,0,.35)] lg:rounded-[34px] lg:p-[7px]";
const CORE = "rounded-[21px] shadow-[inset_0_1px_1px_rgba(255,255,255,.12)] lg:rounded-[27px]";
const MOTION = "transition-[transform,opacity] ease-suave";

function NfcIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      className="h-[26px] w-[26px] opacity-90 lg:h-10 lg:w-10"
    >
      <path d="M7 8.5a6 6 0 0 1 0 7" />
      <path d="M10.5 6a10 10 0 0 1 0 12" />
      <path d="M14 3.5a14 14 0 0 1 0 17" />
    </svg>
  );
}

function Plate({ on }: { on: boolean }) {
  return (
    <div className="absolute left-1.5 top-2 w-[168px] -rotate-6 lg:left-2 lg:top-3 lg:w-[288px]">
      <div
        aria-hidden="true"
        className={`absolute inset-0 rounded-[26px] shadow-[0_0_54px_2px_var(--tt-brillo)] duration-700 lg:rounded-[34px] lg:shadow-[0_0_90px_4px_var(--tt-brillo)] ${MOTION} ${
          on ? "opacity-100" : "opacity-0"
        }`}
      />
      <div className={`relative ${SHELL}`}>
        <div
          className={`relative flex h-[114px] flex-col justify-between overflow-hidden bg-placa p-[13px] text-white lg:h-[192px] lg:p-[22px] ${CORE}`}
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_90%_at_0%_0%,rgba(255,255,255,.24),transparent_58%)]"
          />
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 bg-[#06153a] duration-700 ${MOTION} ${
              on ? "opacity-0" : "opacity-25"
            }`}
          />
          <div className="relative flex items-center justify-between font-display text-[13px] tracking-[-0.01em] lg:text-[21px]">
            TaplyTap
            <span aria-hidden="true" className="relative h-2 w-2 lg:h-3 lg:w-3">
              <span className="absolute inset-0 rounded-full bg-white/35" />
              <span
                className={`absolute inset-0 rounded-full bg-lima shadow-[0_0_0_4px_var(--tt-brillo)] duration-500 ${MOTION} ${
                  on ? "scale-100 opacity-100" : "scale-50 opacity-0"
                }`}
              />
            </span>
          </div>
          <div className="relative flex items-end gap-1.5 text-[10px] leading-[1.25] lg:gap-2.5 lg:text-[14px]">
            <NfcIcon />
            <span className="opacity-75">
              Acerca tu
              <br />
              celular aquí
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

function MessageCard({ on, message, businessLabel }: { on: boolean; message: string; businessLabel: string }) {
  return (
    <div
      aria-hidden={!on}
      className={`absolute right-1 top-[60px] w-[218px] duration-[800ms] lg:right-2 lg:top-[104px] lg:w-[352px] ${MOTION} ${SHELL} ${
        on
          ? "translate-y-0 rotate-[2.5deg] scale-100 opacity-100"
          : "pointer-events-none translate-y-[18px] rotate-[2.5deg] scale-[.96] opacity-0"
      }`}
    >
      <div className={`bg-white px-3 pb-3 pt-[11px] text-[#0A0A0A] lg:px-5 lg:pb-5 lg:pt-[18px] ${CORE}`}>
        <div className="flex items-center gap-[7px] text-[11px] font-semibold lg:gap-2.5 lg:text-[14px]">
          <span
            aria-hidden="true"
            className="grid h-5 w-5 place-items-center rounded-full bg-lima text-[10px] font-semibold text-[#0A0A0A] lg:h-7 lg:w-7 lg:text-[13px]"
          >
            {businessLabel.charAt(0).toUpperCase()}
          </span>
          <p>
            {businessLabel}
            <span className="font-normal text-[#7B7B76]"> · ahora</span>
          </p>
        </div>
        <p key={message} className="tt-subir mt-[7px] text-[12px] leading-[1.4] lg:mt-2.5 lg:text-[16px] lg:leading-[1.45]">
          {message}
        </p>
      </div>
    </div>
  );
}

export function PlateStage({ on, message, businessLabel = "Tu negocio" }: PlateStageProps) {
  return (
    <div className="relative h-[204px] w-full lg:h-[340px]">
      <Plate on={on} />
      <MessageCard on={on} message={message} businessLabel={businessLabel} />
    </div>
  );
}
