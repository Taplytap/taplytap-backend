import { notFound, redirect } from "next/navigation";
import { Bezel, SectionHeading } from "@/components/pro/owner/Bezel";
import { OwnerHeader } from "@/components/pro/owner/OwnerHeader";
import { formatWhatsapp, readableDate, whatsappUrl } from "@/lib/pro/contacts";
import { getContact } from "@/lib/pro/contacts-server";
import { isProCaptureEnabled } from "@/lib/pro/flags";
import { requireOwner } from "@/lib/pro/owner";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

function Stars({ rating }: { rating: number | null }) {
  if (!rating) return null;
  return (
    <span role="img" aria-label={`${rating} de 5 estrellas`} className="font-semibold tracking-[0.1em]">
      {"★".repeat(rating)}
      <span className="text-[var(--tt-apagado)]">{"★".repeat(5 - rating)}</span>
    </span>
  );
}

export default async function ContactDetailPage({ params }: { params: { id: string } }) {
  if (!isProCaptureEnabled()) notFound();

  const owner = await requireOwner();
  if (!owner) {
    redirect("/login?error=session&message=No%20se%20encontr%C3%B3%20una%20sesi%C3%B3n%20activa.");
  }

  const detail = await getContact(createSupabaseAdminClient(), owner.userId, params.id);
  if (!detail) notFound();
  const { contact, feedback } = detail;

  const rows: { label: string; value: React.ReactNode }[] = [
    {
      label: "WhatsApp",
      value: (
        <a href={whatsappUrl(contact.whatsapp)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center underline underline-offset-4">
          {formatWhatsapp(contact.whatsapp)}
        </a>
      ),
    },
    { label: "Correo", value: contact.email ? <span className="break-all">{contact.email}</span> : "Sin registrar" },
    { label: "Cumpleaños", value: contact.birthday ? readableDate(contact.birthday).replace(/ \d{4}$/, "") : "Sin registrar" },
    { label: "Visitas", value: String(contact.visit_count) },
    { label: "Primera visita", value: readableDate(contact.created_at) },
    { label: "Última visita", value: readableDate(contact.last_visit_at) },
  ];

  return (
    <main className="mx-auto w-full max-w-[720px] px-4 pb-20 pt-4 sm:px-6 lg:pt-8">
      <OwnerHeader backHref="/dashboard/pro/clientes" backLabel="Clientes" />
      <h1 className="mt-8 break-words font-display text-[34px] leading-[1.02] tracking-[-0.015em] lg:mt-12 lg:text-[44px]">{contact.name}</h1>
      <Bezel className="mt-6">
        <dl className="grid gap-4 sm:grid-cols-2">
          {rows.map((row) => (
            <div key={row.label} className="min-w-0">
              <dt className="text-[13px] text-humo">{row.label}</dt>
              <dd className="mt-0.5 text-[16px] font-medium">{row.value}</dd>
            </div>
          ))}
        </dl>
      </Bezel>
      <section aria-labelledby="tt-comentarios" className="mt-10">
        <SectionHeading id="tt-comentarios" title="Comentarios privados" lead="Solo tú los ves." />
        <Bezel className="mt-4">
          {feedback.length === 0 ? (
            <p className="text-[15px] text-humo">Esta persona no ha dejado comentarios.</p>
          ) : (
            <ul className="grid gap-5">
              {feedback.map((item) => (
                <li key={item.id} className="min-w-0">
                  <p className="flex items-center gap-3 text-[13px] text-humo">
                    <Stars rating={item.rating} />
                    <time dateTime={item.created_at}>{readableDate(item.created_at)}</time>
                  </p>
                  {item.message ? <p className="mt-1 whitespace-pre-line break-words text-[15px] leading-[1.5]">{item.message}</p> : null}
                </li>
              ))}
            </ul>
          )}
        </Bezel>
      </section>
    </main>
  );
}
