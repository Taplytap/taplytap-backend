import { birthdayWhatsappLink, formatWhatsapp } from "@/lib/pro/contacts";
import { Bezel, LIMA_BUTTON, SectionHeading } from "./Bezel";

type Birthday = { id: string; name: string; whatsapp: string };

// Nada se envía solo: cada botón abre WhatsApp con el mensaje escrito para que el dueño lo mande.
export function BirthdaysToday({ people, businessName }: { people: Birthday[]; businessName: string }) {
  if (people.length === 0) return null;
  return (
    <section aria-labelledby="tt-cumples">
      <SectionHeading id="tt-cumples" title="Cumplen años hoy" />
      <Bezel className="mt-4">
        <ul className="grid gap-4">
          {people.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-[16px] font-semibold">{p.name}</p>
                <p className="text-[14px] text-humo">{formatWhatsapp(p.whatsapp)}</p>
              </div>
              <a
                href={birthdayWhatsappLink({ whatsapp: p.whatsapp, name: p.name, businessName })}
                target="_blank"
                rel="noopener noreferrer"
                className={`${LIMA_BUTTON} !h-12 w-full text-[15px] sm:w-auto`}
              >
                Felicitar por WhatsApp
              </a>
            </li>
          ))}
        </ul>
      </Bezel>
    </section>
  );
}
