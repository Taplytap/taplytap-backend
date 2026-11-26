"use client";

import { useEffect, useRef, useState } from "react";
import { SEGMENTS } from "@/lib/pro/contacts";
import type { CampaignRow } from "@/lib/pro/messages-owner";
import type { CampaignStatus } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Bezel, ErrorText, QUIET_BUTTON, SectionHeading } from "../Bezel";
import { ConfirmBar } from "./ConfirmBar";
import { STATUS_LABEL, campaignDate, people } from "./copy";
import { useMessagesApi } from "./useMessagesApi";

const CHIP: Record<CampaignStatus, string> = {
  scheduled: "bg-[var(--tt-cascara)] text-tinta shadow-[inset_0_0_0_1px_var(--tt-pelo)]",
  queued: "bg-lima text-[#0A0A0A]",
  sent: "bg-tinta text-papel",
  cancelled: "text-humo shadow-[inset_0_0_0_1px_var(--tt-pelo)]",
};

function HistoryRow({ campaign, cancellable }: { campaign: CampaignRow; cancellable: boolean }) {
  const api = useMessagesApi();
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const opened = useRef(false);

  useEffect(() => {
    if (!confirming && opened.current) triggerRef.current?.focus();
    opened.current = confirming;
  }, [confirming]);

  async function cancel() {
    setPending(true);
    setError(null);
    const result = await api.cancelCampaign(campaign.id);
    setPending(false);
    setConfirming(false);
    if (!result.ok && result.status !== 401) setError(result.error);
  }

  const segment = SEGMENTS.find((s) => s.id === campaign.segment)?.label ?? "";
  const meta = [segment, campaignDate(campaign.scheduledFor), campaign.recipientsCount === null ? "" : people(campaign.recipientsCount)];
  return (
    <li className="py-4 first:pt-0 last:pb-0">
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 break-words text-[15px] font-medium leading-[1.4]">{campaign.text}</p>
        <span className={cn("flex-none rounded-full px-3 py-1 text-[12px] font-semibold", CHIP[campaign.status])}>{STATUS_LABEL[campaign.status]}</span>
      </div>
      <p className="mt-1 text-[13px] text-humo">{meta.filter(Boolean).join(" · ")}</p>
      {cancellable ? (
        <div className="mt-2">
          {confirming ? (
            <ConfirmBar
              question="¿Cancelar esta campaña?"
              confirmLabel="Sí, cancelar"
              cancelLabel="No"
              pendingLabel="Cancelando…"
              pending={pending}
              onConfirm={cancel}
              onCancel={() => setConfirming(false)}
            />
          ) : (
            <button ref={triggerRef} type="button" onClick={() => setConfirming(true)} className={cn(QUIET_BUTTON, "h-11 -ml-3 text-humo shadow-none hover:text-tinta")}>
              Cancelar
              <span className="sr-only"> campaña: {campaign.text}</span>
            </button>
          )}
        </div>
      ) : null}
      <ErrorText message={error} />
    </li>
  );
}

// Últimas 20 campañas. Solo una programada a futuro se puede cancelar.
export function CampaignHistory({ campaigns, nowIso }: { campaigns: CampaignRow[]; nowIso: string }) {
  const now = new Date(nowIso).getTime();
  return (
    <section aria-labelledby="tt-historial">
      <SectionHeading id="tt-historial" title="Historial" />
      <Bezel className="mt-5">
        {campaigns.length === 0 ? (
          <p className="text-[14px] text-humo">Aún no has enviado campañas.</p>
        ) : (
          <ul className="divide-y divide-[var(--tt-pelo)]">
            {campaigns.map((c) => (
              <HistoryRow key={c.id} campaign={c} cancellable={c.status === "scheduled" && new Date(c.scheduledFor).getTime() > now} />
            ))}
          </ul>
        )}
      </Bezel>
    </section>
  );
}
