import { ArrowRight } from "lucide-react";

const proUrl = process.env.NEXT_PUBLIC_PRO_URL ?? "https://pro.taplytap.io";

const mensajes = [
  "¡Feliz cumpleaños, Ana! Hoy tu postre va por nuestra cuenta 🎂",
  "Hola Luis, hace un mes que no te vemos. Te guardamos 15% esta semana.",
  "Gracias por tu visita, Sofi. Aquí tienes tu beneficio para la próxima."
];

export function ProCta() {
  return (
    <a
      href={proUrl}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Conocer TaplyTap Pro: recupera clientes por WhatsApp"
      className="pro-cta taply-fade-up group relative mt-6 block overflow-hidden rounded-3xl p-5 text-white shadow-lift transition-transform duration-300 ease-suave hover:scale-[1.01] active:scale-[0.99] focus:outline-none focus-visible:ring-4 focus-visible:ring-proLima/40 sm:p-6"
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -right-16 -top-24 h-56 w-56 rounded-full bg-proLima/20 blur-3xl transition-opacity duration-500 group-hover:opacity-80"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-28 -left-10 h-56 w-56 rounded-full bg-brand/30 blur-3xl"
      />

      <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-proLima ring-1 ring-inset ring-white/10">
            <span className="pro-cta-punto h-1.5 w-1.5 rounded-full bg-proLima" />
            TaplyTap Pro
          </span>
          <h2 className="mt-3 font-proDisplay text-2xl leading-tight tracking-normal sm:text-[1.75rem]">
            Recupera clientes por <span className="text-proLima">WhatsApp</span>
          </h2>
          <p className="mt-2 max-w-md text-sm leading-6 text-white/65">
            Tu placa junta los contactos de tus clientes y les vuelve a escribir por ti.
          </p>

          <div aria-hidden="true" className="relative mt-4 h-[3.25rem] max-w-md">
            {mensajes.map((mensaje, index) => (
              <p
                key={mensaje}
                style={{ animationDelay: `${index * 3}s`, animationDuration: "9s" }}
                className="pro-cta-burbuja absolute inset-x-0 top-0 w-fit max-w-full rounded-2xl rounded-bl-md bg-white/[0.08] px-3.5 py-2 text-[13px] leading-5 text-white/85 opacity-0 ring-1 ring-inset ring-white/10 backdrop-blur"
              >
                {mensaje}
              </p>
            ))}
          </div>
        </div>

        <span className="relative inline-flex min-h-12 shrink-0 items-center justify-center gap-2 overflow-hidden rounded-full bg-proLima px-6 text-sm font-semibold text-proTinta shadow-[0_0_0_4px_rgba(210,255,58,0.16)] transition-shadow duration-300 group-hover:shadow-[0_0_0_7px_rgba(210,255,58,0.20)]">
          <span
            aria-hidden="true"
            className="pro-cta-barrido pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/70 to-transparent"
          />
          <span className="relative">Conocer Pro</span>
          <ArrowRight
            size={16}
            className="relative transition-transform duration-300 ease-suave group-hover:translate-x-1"
          />
        </span>
      </div>
    </a>
  );
}
