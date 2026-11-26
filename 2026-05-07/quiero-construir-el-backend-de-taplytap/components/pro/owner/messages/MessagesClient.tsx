"use client";

import type { MessagingOverview } from "@/lib/pro/messages-owner";
import { canSchedule } from "@/lib/pro/messaging";
import { Bezel, SectionHeading } from "../Bezel";
import { AutomationsSection } from "./AutomationsSection";
import { CampaignComposer } from "./CampaignComposer";
import { CampaignHistory } from "./CampaignHistory";
import { UsageCard } from "./UsageCard";

type MessagesClientProps = {
  overview: MessagingOverview;
  messagingOff: boolean;
  planRequestHref: string;
  nowIso: string;
};

function OffNotice() {
  return (
    <p role="status" className="flex items-start gap-3 rounded-2xl bg-[var(--tt-cascara)] px-4 py-3.5 text-[14px] font-medium leading-[1.45] shadow-[inset_0_0_0_1px_var(--tt-pelo)]">
      <span aria-hidden="true" className="mt-[6px] h-2 w-2 flex-none rounded-full bg-[var(--tt-apagado)] shadow-[0_0_0_3px_var(--tt-pelo)]" />
      Los mensajes aún no están activos en tu cuenta.
    </p>
  );
}

export function MessagesClient({ overview, messagingOff, planRequestHref, nowIso }: MessagesClientProps) {
  const { business, usage, settings, campaignsThisMonth, segmentCounts, remainingSends, campaigns } = overview;
  const remaining = Math.max(0, campaignsThisMonth.allowed - campaignsThisMonth.used);

  return (
    <div className="grid gap-10 lg:gap-12">
      <div className="grid gap-4">
        <UsageCard plan={business.plan} sent={usage.sent} cap={usage.cap} planRequestHref={planRequestHref} />
        {messagingOff ? <OffNotice /> : null}
      </div>

      <AutomationsSection plan={business.plan} businessName={business.name} initial={settings} />

      <section aria-labelledby="tt-campanas">
        <SectionHeading id="tt-campanas" title="Campañas" lead="Un aviso corto para tus clientes, cuando tú quieras." />
        <Bezel className="mt-5">
          {campaignsThisMonth.allowed === 0 ? (
            <p className="text-[15px] font-medium">Las campañas están disponibles desde el plan Intermedio.</p>
          ) : (
            <CampaignComposer
              businessName={business.name}
              counts={segmentCounts}
              remaining={remaining}
              remainingSends={remainingSends}
              messagingOff={messagingOff}
              canSchedule={canSchedule(business.plan)}
            />
          )}
        </Bezel>
      </section>

      <CampaignHistory campaigns={campaigns} nowIso={nowIso} />
    </div>
  );
}
