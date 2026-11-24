import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { BirthdaysToday } from "@/components/pro/owner/BirthdaysToday";
import { ContactsList } from "@/components/pro/owner/ContactsList";
import { ContactsStats } from "@/components/pro/owner/ContactsStats";
import { ContactsToolbar, clientesHref } from "@/components/pro/owner/ContactsToolbar";
import { Bezel, PRIMARY_BUTTON } from "@/components/pro/owner/Bezel";
import { OwnerHeader } from "@/components/pro/owner/OwnerHeader";
import { parseSegment } from "@/lib/pro/contacts";
import { birthdaysToday, contactStats, listContacts } from "@/lib/pro/contacts-server";
import { isProCaptureEnabled } from "@/lib/pro/flags";
import { GIROS } from "@/lib/pro/giros";
import { getOwnerBusiness, requireOwner } from "@/lib/pro/owner";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

type Params = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

export default async function ClientesPage({ searchParams }: { searchParams: Params }) {
  if (!isProCaptureEnabled()) notFound();

  const owner = await requireOwner();
  if (!owner) {
    redirect("/login?error=session&message=No%20se%20encontr%C3%B3%20una%20sesi%C3%B3n%20activa.");
  }

  const q = first(searchParams.q).trim().slice(0, 60);
  const segment = parseSegment(first(searchParams.segmento));
  const requestedPage = Number.parseInt(first(searchParams.pagina), 10);
  const page = Number.isInteger(requestedPage) && requestedPage >= 1 ? requestedPage : 1;

  const db = createSupabaseAdminClient();
  const business = await getOwnerBusiness(db, owner.userId);
  const clientWord = GIROS.find((g) => g.id === business?.giro)?.clientWord ?? "clientes";

  const header = <OwnerHeader backHref="/dashboard/pro" backLabel="Tu panel" />;
  const shell = (children: React.ReactNode) => (
    <main className="mx-auto w-full max-w-[1120px] px-4 pb-20 pt-4 sm:px-6 lg:px-10 lg:pt-8">
      {header}
      <div className="mt-8 grid gap-8 lg:mt-12">{children}</div>
    </main>
  );

  if (!business) {
    return shell(
      <Bezel>
        <p className="text-[15px] text-humo">Enciende una placa para empezar a juntar clientes.</p>
        <Link href="/dashboard/pro" className={`${PRIMARY_BUTTON} mt-4 w-full sm:w-auto`}>
          Ir a mi panel
        </Link>
      </Bezel>,
    );
  }

  const [stats, birthdays, list] = await Promise.all([
    contactStats(db, owner.userId),
    birthdaysToday(db, owner.userId),
    listContacts(db, owner.userId, { q, segment, page }),
  ]);

  const pages = Math.max(1, Math.ceil(list.total / list.pageSize));
  if (page > pages) redirect(clientesHref({ q, segmento: segment, pagina: pages }));

  const filtered = q !== "" || segment !== "todos";
  const emptyMessage = filtered || stats.total > 0 ? "Nadie coincide con tu búsqueda." : "Aún no tienes clientes registrados.";
  const exportParams = new URLSearchParams();
  if (q) exportParams.set("q", q);
  if (segment !== "todos") exportParams.set("segmento", segment);
  const exportQuery = exportParams.toString();
  const exportHref = `/api/dashboard/pro/contacts/export${exportQuery ? `?${exportQuery}` : ""}`;

  return shell(
    <>
      <h1 className="font-display text-[34px] leading-[1.02] tracking-[-0.015em] lg:text-[44px]">Tus {clientWord}</h1>
      <ContactsStats {...stats} clientWord={clientWord} />
      <BirthdaysToday people={birthdays} businessName={business.name} />
      <ContactsToolbar q={q} segment={segment} exportHref={exportHref} />
      <ContactsList rows={list.rows} total={list.total} page={page} pageSize={list.pageSize} q={q} segment={segment} emptyMessage={emptyMessage} />
    </>,
  );
}
