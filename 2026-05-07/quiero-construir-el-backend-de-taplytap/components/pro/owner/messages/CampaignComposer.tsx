"use client";

import { useRef, useState } from "react";
import type { ContactSegment } from "@/lib/pro/contacts";
import { buildTemplate, renderPreview } from "@/lib/pro/messaging";
import { ErrorText, PRIMARY_BUTTON, QUIET_BUTTON } from "../Bezel";
import { ConfirmBar } from "./ConfirmBar";
import { people } from "./copy";
import { MessageBubble } from "./MessageBubble";
import { ScheduleField, localInputToIso, scheduleBounds } from "./ScheduleField";
import { SegmentPicker } from "./SegmentPicker";
import { useMessagesApi } from "./useMessagesApi";

const MAX = 160;

type ComposerProps = {
  businessName: string;
  counts: Record<ContactSegment, number>;
  remaining: number;
  // Envíos que le quedan al negocio este mes (lo calcula el servidor).
  remainingSends: number;
  messagingOff: boolean;
  canSchedule: boolean;
};

export function CampaignComposer({ businessName, counts, remaining, remainingSends, messagingOff, canSchedule }: ComposerProps) {
  const api = useMessagesApi();
  const [segment, setSegment] = useState<ContactSegment>("todos");
  const [text, setText] = useState("");
  const [scheduling, setScheduling] = useState(false);
  const [bounds, setBounds] = useState({ min: "", max: "" });
  const [when, setWhen] = useState("");
  const [confirming, setConfirming] = useState<"now" | "later" | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const sendRef = useRef<HTMLButtonElement>(null);

  const length = Array.from(text).length;
  const recipients = counts[segment];
  const noQuota = remaining <= 0;
  const noSends = remainingSends <= 0;
  const blocked = noQuota || noSends || messagingOff;
  const capped = recipients > remainingSends;
  const preview = renderPreview(buildTemplate("campaign", { firstName: "Ana", businessName, campaignText: text.trim() || "…" }));

  function ask(kind: "now" | "later") {
    setError(null);
    setDone(null);
    if (!text.trim()) return setError("Escribe tu mensaje.");
    if (recipients < 1) return setError("No hay clientes en ese grupo.");
    if (kind === "later" && !scheduling) {
      setBounds(scheduleBounds(new Date()));
      setScheduling(true);
      return;
    }
    if (kind === "later" && !localInputToIso(when)) return setError("Elige la fecha y hora de envío.");
    setConfirming(kind);
  }

  function close() {
    setConfirming(null);
    sendRef.current?.focus();
  }

  async function send() {
    const later = confirming === "later";
    setPending(true);
    const result = await api.createCampaign({ segment, text: text.trim(), scheduledFor: later ? localInputToIso(when) : null });
    setPending(false);
    setConfirming(null);
    if (!result.ok) {
      if (result.status !== 401) setError(result.error);
      return;
    }
    setText("");
    setWhen("");
    setScheduling(false);
    setDone(later ? "Listo. Tu campaña quedó programada." : "Listo. Tu campaña está en camino.");
  }

  const busy = pending || confirming !== null;
  return (
    <div className="grid gap-6">
      <SegmentPicker value={segment} counts={counts} disabled={busy} onChange={setSegment} />

      <div>
        <div className="flex items-baseline justify-between gap-3">
          <label htmlFor="tt-campana-texto" className="text-[14px] font-semibold">
            Tu mensaje
          </label>
          <span id="tt-campana-contador" className="text-[13px] tabular-nums text-humo">
            {length}/{MAX}
          </span>
        </div>
        <input
          id="tt-campana-texto"
          type="text"
          value={text}
          maxLength={MAX}
          disabled={busy}
          autoComplete="off"
          enterKeyHint="done"
          placeholder="Hoy 2x1 en cafés de 4 a 6."
          aria-describedby="tt-campana-contador"
          onChange={(event) => setText(event.target.value.replace(/[\r\n\t]+/g, " "))}
          className="mt-2 block h-14 w-full min-w-0 appearance-none rounded-2xl bg-papel px-4 text-[16px] text-tinta shadow-[inset_0_0_0_1px_var(--tt-pelo),0_1px_2px_rgba(0,0,0,.04)] outline-none transition-shadow duration-300 ease-suave placeholder:text-humo focus:shadow-[inset_0_0_0_2px_var(--tt-tinta)] disabled:opacity-60"
        />
      </div>

      <div>
        <p className="text-[14px] font-semibold">Así lo recibe Ana</p>
        <div className="mt-2">
          <MessageBubble businessName={businessName} text={preview} />
        </div>
      </div>

      {scheduling ? <ScheduleField value={when} bounds={bounds} disabled={busy} onChange={setWhen} /> : null}

      <div className="grid gap-3">
        <p className="text-[14px] font-medium">
          {noQuota ? "Ya usaste tus campañas de este mes." : remaining === 1 ? "Te queda 1 campaña este mes." : `Te quedan ${remaining} campañas este mes.`}
        </p>
        {noSends && !noQuota ? <p className="text-[14px] font-medium">Ya no te quedan envíos este mes.</p> : null}
        {confirming ? (
          <ConfirmBar
            question={
              capped
                ? `Se enviará a los primeros ${remainingSends} de ${recipients}: es lo que queda de tu plan este mes. ¿Confirmas?`
                : `Se enviará a ${people(recipients)}. ¿Confirmas?`
            }
            confirmLabel="Sí, enviar"
            cancelLabel="Cancelar"
            pendingLabel="Enviando…"
            pending={pending}
            onConfirm={send}
            onCancel={close}
          />
        ) : (
          <div className="flex flex-col gap-2 sm:flex-row">
            <button ref={sendRef} type="button" disabled={blocked || pending} onClick={() => ask("now")} className={`${PRIMARY_BUTTON} w-full sm:w-auto`}>
              Enviar ahora
            </button>
            {canSchedule ? (
              <button type="button" disabled={blocked || pending} onClick={() => ask("later")} className={`${QUIET_BUTTON} h-12 w-full px-6 text-[15px] sm:w-auto`}>
                Programar
              </button>
            ) : null}
          </div>
        )}
        <ErrorText message={error} />
        <p role="status" className="text-[15px] font-semibold">
          {done ?? ""}
        </p>
      </div>
    </div>
  );
}
