import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Bezel, PRIMARY_BUTTON } from "@/components/pro/owner/Bezel";
import { OwnerHeader } from "@/components/pro/owner/OwnerHeader";
import { MessagesClient } from "@/components/pro/owner/messages/MessagesClient";
import { isProCaptureEnabled } from "@/lib/pro/flags";
import { getMessagingOverview, type MessagingOverview } from "@/lib/pro/messages-owner";
import { messagingMode } from "@/lib/pro/messaging";
import { requireOwner } from "@/lib/pro/owner";
import { isMissingSchemaError } from "@/lib/pro/schema-guard";
import { buildPlanRequestLink } from "@/lib/pro/whatsapp-link";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const PRO_WHATSAPP = process.env.NEXT_PUBLIC_PRO_WHATSAPP || "523327940448";

export default async function MensajesPage() {
  if (!isProCaptureEnabled()) notFound();

  const owner = await requireOwner();
  if (!owner) {
    redirect("/login?error=session&message=No%20se%20encontr%C3%B3%20una%20sesi%C3%B3n%20activa.");
  }

  const now = new Date();
  let overview: MessagingOverview | null = null;
  let unavailable = false;
  try {
    overview = await getMessagingOverview(createSupabaseAdminClient(), owner.userId, now);
  } catch (error) {
    // Migraciones de mensajes sin aplicar: un estado tranquilo en vez de un error 500.
    if (!isMissingSchemaError(error)) throw error;
    unavailable = true;
  }

  return (
    <main className="mx-auto w-full max-w-[880px] px-4 pb-20 pt-4 sm:px-6 lg:px-10 lg:pt-8">
      <OwnerHeader backHref="/dashboard/pro" backLabel="Tu panel" />
      <h1 className="mt-8 font-display text-[34px] leading-[1.02] tracking-[-0.015em] lg:mt-12 lg:text-[44px]">Mensajes</h1>
      <div className="mt-6 lg:mt-8">
        {unavailable ? (
          <Bezel>
            <p role="status" className="text-[15px] font-medium">
              Los mensajes aún no están disponibles.
            </p>
          </Bezel>
        ) : overview ? (
          <MessagesClient
            overview={overview}
            // Solo un booleano: el modo y las llaves de envío nunca llegan al navegador.
            messagingOff={messagingMode(process.env) === "off"}
            planRequestHref={buildPlanRequestLink({ phone: PRO_WHATSAPP, businessName: overview.business.name })}
            nowIso={now.toISOString()}
          />
        ) : (
          <Bezel>
            <p className="text-[15px] text-humo">Enciende una placa para empezar a juntar clientes.</p>
            <Link href="/dashboard/pro" className={`${PRIMARY_BUTTON} mt-4 w-full sm:w-auto`}>
              Ir a mi panel
            </Link>
          </Bezel>
        )}
      </div>
    </main>
  );
}
