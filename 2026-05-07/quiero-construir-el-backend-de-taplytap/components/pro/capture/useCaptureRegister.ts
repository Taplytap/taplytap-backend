"use client";

import { useEffect, useRef, useState } from "react";
import type { CaptureErrors } from "@/lib/pro/capture";
import { parseRevealedBenefits, type RevealedBenefit } from "@/lib/pro/capture-visitor";
import { GENERIC_ERROR, postCapture, readRecord, readText } from "./captureApi";

export type CapturePayload = {
  name: string;
  whatsapp: string;
  email: string;
  birthday: string;
  consent: boolean;
  tt_hp_extra: string;
};

export type FieldName = keyof CaptureErrors;
export const FIELD_ORDER: readonly FieldName[] = ["name", "whatsapp", "email", "birthday", "consent"];

type OnSuccess = (contactId: string | null, benefits: RevealedBenefit[]) => void;

export function useCaptureRegister(code: string, onSuccess: OnSuccess) {
  const inFlight = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<CaptureErrors>({});
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [errorFocusTick, setErrorFocusTick] = useState(0);

  useEffect(() => () => abortRef.current?.abort(), []);

  async function submit(payload: CapturePayload) {
    if (inFlight.current) return;
    inFlight.current = true;
    setSubmitting(true);
    setFieldErrors({});
    setGeneralError(null);
    const controller = new AbortController();
    abortRef.current = controller;
    const { status, data } = await postCapture(code, "register", payload, controller.signal);
    abortRef.current = null;
    inFlight.current = false;
    if (controller.signal.aborted) return;
    setSubmitting(false);

    if (status === 200 && data?.ok === true) {
      const contactId = readText(data.contactId) ?? null;
      onSuccess(contactId, parseRevealedBenefits(data.benefits));
      return;
    }
    const errors = readRecord(data?.errors);
    if (status === 400 && errors) {
      const next: CaptureErrors = {};
      for (const field of FIELD_ORDER) {
        const message = readText(errors[field]);
        if (message) next[field] = message;
      }
      setFieldErrors(next);
      if (Object.keys(next).length > 0) setErrorFocusTick((tick) => tick + 1);
      else setGeneralError(GENERIC_ERROR);
      return;
    }
    setGeneralError(readText(data?.error) ?? GENERIC_ERROR);
  }

  function clearFieldError(field: FieldName) {
    setFieldErrors((current) => (current[field] ? { ...current, [field]: undefined } : current));
  }

  return { submit, submitting, fieldErrors, generalError, errorFocusTick, clearFieldError };
}
