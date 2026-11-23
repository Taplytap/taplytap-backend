"use client";

import { useEffect, useRef, useState } from "react";
import type { EarlyAccessErrors } from "@/lib/pro/early-access";
import { trackLead } from "@/lib/pro/pixel";

export type EarlyAccessPayload = {
  businessName: string;
  whatsapp: string;
  plateCode?: string | null;
  hasPlate: boolean;
  goal: string;
  plan: string;
  source: "base" | "anuncio";
  utm: Record<string, string>;
  website: string;
};

type FieldErrors = Omit<EarlyAccessErrors, "plan">;

const SUBMIT_TIMEOUT_MS = 15000;
const GENERIC_ERROR = "No pudimos guardar tu registro. Intenta de nuevo.";

function readRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function readText(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() !== "" ? value : undefined;
}

export function useEarlyAccessSubmit() {
  const inFlight = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [errorFocusTick, setErrorFocusTick] = useState(0);

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      abortRef.current?.abort();
    },
    [],
  );

  function applyResponse(status: number, data: Record<string, unknown> | null) {
    if (status === 200 && data?.ok === true) {
      setDone(true);
      trackLead();
      return;
    }
    const errors = readRecord(data?.errors);
    if (status === 400 && errors) {
      const next: FieldErrors = { businessName: readText(errors.businessName), whatsapp: readText(errors.whatsapp) };
      setFieldErrors(next);
      if (next.businessName || next.whatsapp) setErrorFocusTick((tick) => tick + 1);
      const planError = readText(errors.plan);
      if (planError) setGeneralError(planError);
      else if (!next.businessName && !next.whatsapp) setGeneralError(GENERIC_ERROR);
      return;
    }
    setGeneralError(readText(data?.error) ?? GENERIC_ERROR);
  }

  async function submit(payload: EarlyAccessPayload) {
    if (inFlight.current) return;
    inFlight.current = true;
    setSubmitting(true);
    setFieldErrors({});
    setGeneralError(null);
    const controller = new AbortController();
    abortRef.current = controller;
    timerRef.current = setTimeout(() => controller.abort(), SUBMIT_TIMEOUT_MS);
    try {
      const response = await fetch("/api/pro/early-access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      let data: Record<string, unknown> | null = null;
      try {
        data = readRecord(await response.json());
      } catch {
        data = null;
      }
      if (data === null) setGeneralError(GENERIC_ERROR);
      else applyResponse(response.status, data);
    } catch {
      setGeneralError(GENERIC_ERROR);
    } finally {
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = null;
      abortRef.current = null;
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  function clearFieldError(field: keyof FieldErrors) {
    setFieldErrors((current) => (current[field] ? { ...current, [field]: undefined } : current));
  }

  return { submit, submitting, done, fieldErrors, generalError, errorFocusTick, clearFieldError };
}
