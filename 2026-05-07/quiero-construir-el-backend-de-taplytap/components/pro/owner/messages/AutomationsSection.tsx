"use client";

import { useState } from "react";
import { buildTemplate, planAllows, renderPreview } from "@/lib/pro/messaging";
import type { AutomationSettings } from "@/lib/pro/messages-owner";
import type { PlanId } from "@/lib/pro/plans";
import { Bezel, SectionHeading } from "../Bezel";
import { AutomationRow } from "./AutomationRow";
import { lockedLabel } from "./copy";
import { useMessagesApi } from "./useMessagesApi";

const ROWS = [
  { key: "welcomeOn", kind: "welcome", title: "Bienvenida", description: "Al registrarse en tu placa." },
  { key: "birthdayOn", kind: "birthday", title: "Cumpleaños", description: "El día de su cumpleaños." },
  { key: "inactiveOn", kind: "inactive", title: "Recuperar inactivos", description: "Cuando llevan un mes sin venir." },
] as const;

type Key = (typeof ROWS)[number]["key"];

export function AutomationsSection({ plan, businessName, initial }: { plan: PlanId | null; businessName: string; initial: AutomationSettings }) {
  const api = useMessagesApi();
  const [settings, setSettings] = useState(initial);
  const [pending, setPending] = useState<Key | null>(null);
  const [errors, setErrors] = useState<Partial<Record<Key, string>>>({});

  // Cambio optimista: se ve al instante y se regresa si el servidor no lo acepta.
  async function toggle(key: Key, next: boolean) {
    const previous = settings[key];
    setPending(key);
    setErrors((e) => ({ ...e, [key]: undefined }));
    setSettings((s) => ({ ...s, [key]: next }));
    const result = await api.saveSetting({ [key]: next });
    setPending(null);
    if (!result.ok) {
      setSettings((s) => ({ ...s, [key]: previous }));
      if (result.status !== 401) setErrors((e) => ({ ...e, [key]: result.error }));
    }
  }

  return (
    <section aria-labelledby="tt-automaticos">
      <SectionHeading id="tt-automaticos" title="Mensajes automáticos" lead="Salen por WhatsApp sin que hagas nada, solo a quien aceptó recibirlos." />
      <Bezel className="mt-5">
        <ul className="divide-y divide-[var(--tt-pelo)]">
          {ROWS.map((row) => {
            const allowed = planAllows(plan, row.kind);
            return (
              <AutomationRow
                key={row.key}
                id={`tt-auto-${row.kind}`}
                title={row.title}
                description={row.description}
                preview={renderPreview(buildTemplate(row.kind, { firstName: "Ana", businessName }))}
                businessName={businessName}
                on={allowed && settings[row.key]}
                lockedLabel={allowed ? null : lockedLabel(row.kind)}
                pending={pending === row.key}
                error={errors[row.key] ?? null}
                onToggle={(next) => toggle(row.key, next)}
              />
            );
          })}
        </ul>
      </Bezel>
    </section>
  );
}
