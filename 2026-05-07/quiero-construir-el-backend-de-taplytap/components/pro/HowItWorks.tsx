import { Reveal } from "@/components/pro/Reveal";

/** El último paso (la automatización) va en lima; con cuatro pasos la fila de escritorio crece a cuatro columnas. */
export function HowItWorks({ steps }: { steps: readonly string[] }) {
  const last = steps.length - 1;

  return (
    <section aria-labelledby="tt-como-funciona">
      <h2 id="tt-como-funciona" className="font-display text-[30px] leading-[1.05] tracking-[-0.01em] lg:text-[44px]">
        Cómo funciona
      </h2>
      <ol className={`mt-6 grid gap-3 lg:mt-10 lg:gap-5 ${steps.length > 3 ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}>
        {steps.map((step, index) => (
          <li key={step}>
            <Reveal delayMs={index * 90}>
              <div className="h-full rounded-[26px] bg-[var(--tt-cascara)] p-[5px] shadow-[0_0_0_1px_var(--tt-pelo)]">
                <div className="flex h-full items-center gap-4 rounded-[21px] bg-papel px-4 py-4 shadow-[0_1px_2px_rgba(0,0,0,.04)] lg:flex-col lg:items-start lg:gap-10 lg:px-6 lg:py-6">
                  <span
                    aria-hidden="true"
                    className={`grid h-11 w-11 flex-none place-items-center rounded-full font-display text-[18px] ${
                      index === last ? "bg-lima text-[#0A0A0A]" : "bg-tinta text-papel"
                    }`}
                  >
                    {index + 1}
                  </span>
                  <p className="text-[16px] font-medium leading-[1.35] lg:text-[19px]">{step}</p>
                </div>
              </div>
            </Reveal>
          </li>
        ))}
      </ol>
    </section>
  );
}
