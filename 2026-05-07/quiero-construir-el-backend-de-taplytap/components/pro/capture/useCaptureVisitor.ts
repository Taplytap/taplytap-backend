"use client";

import { useEffect, useState } from "react";
import { initialStep, parseRevealedBenefits, type RevealedBenefit } from "@/lib/pro/capture-visitor";
import { forgetVisitor, loadVisitor, postCapture, readText, saveVisitor } from "./captureApi";

// Qué ve el comensal. "checking" solo dura lo que tarda /visit en responder a quien regresa.
export type VisitorView =
  | { step: "checking" }
  | { step: "form" }
  | { step: "revealed"; name: string; benefits: RevealedBenefit[] }
  | { step: "benefits"; name: string; benefits: RevealedBenefit[]; focus: boolean }
  | { step: "review"; name: string; benefits: RevealedBenefit[]; contactId: string; googleReviewUrl: string };

export function useCaptureVisitor(code: string) {
  const [view, setView] = useState<VisitorView>({ step: "checking" });

  useEffect(() => {
    const stored = loadVisitor(code);
    const step = initialStep(stored, Date.now());
    if (!stored || step === "form") {
      setView({ step: "form" });
      return;
    }

    const controller = new AbortController();
    void postCapture(code, "visit", { contactId: stored.contactId }, controller.signal).then(({ status, data }) => {
      if (controller.signal.aborted) return;
      if (status === 200 && data?.ok === true) {
        // El nombre es el que este teléfono guardó al registrarse; /visit nunca lo devuelve.
        const name = stored.name;
        const benefits = parseRevealedBenefits(data.benefits);
        // lastSeen = ahora: si se muestra la invitación, el próximo toque en 2 horas va directo a beneficios.
        saveVisitor(code, stored.contactId, name);
        const googleReviewUrl = readText(data.googleReviewUrl);
        if (step === "review" && googleReviewUrl?.startsWith("https://")) {
          setView({ step: "review", name, benefits, contactId: stored.contactId, googleReviewUrl });
        } else {
          setView({ step: "benefits", name, benefits, focus: false });
        }
        return;
      }
      // 404: contacto desconocido para esta placa (p. ej. cambió de negocio). Se olvida.
      if (status === 404) forgetVisitor(code);
      // Cualquier otra falla: el formulario sigue funcionando (registrarse de nuevo no duplica).
      setView({ step: "form" });
    });
    return () => controller.abort();
  }, [code]);

  function onRegistered(contactId: string | null, name: string, benefits: RevealedBenefit[]) {
    if (contactId) saveVisitor(code, contactId, name);
    setView({ step: "revealed", name, benefits });
  }

  function showBenefits() {
    setView((current) => (current.step === "review" ? { step: "benefits", name: current.name, benefits: current.benefits, focus: true } : current));
  }

  return { view, onRegistered, showBenefits };
}
