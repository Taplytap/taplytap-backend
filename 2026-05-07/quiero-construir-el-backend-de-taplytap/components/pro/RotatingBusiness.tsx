"use client";

import { useEffect, useState } from "react";

const BUSINESSES = [
  "tu cafetería",
  "tu restaurante",
  "tu barbería",
  "tu salón",
  "tu gimnasio",
  "tu consultorio",
  "tu tienda"
] as const;

const TYPE_MS = 55;
const DELETE_MS = 30;
const HOLD_MS = 1500;
const GAP_MS = 250;

/**
 * Línea que se escribe y se borra: "Perfecto para tu cafetería", "tu restaurante"…
 * El servidor entrega la primera palabra completa; con "reducir movimiento" se queda fija.
 */
export function RotatingBusiness() {
  const [index, setIndex] = useState(0);
  const [length, setLength] = useState<number>(BUSINESSES[0].length);
  const [deleting, setDeleting] = useState(false);
  const [animate, setAnimate] = useState(false);

  useEffect(() => {
    setAnimate(!window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, []);

  useEffect(() => {
    if (!animate) return;
    const word = BUSINESSES[index];
    let delay = deleting ? DELETE_MS : TYPE_MS;
    if (!deleting && length === word.length) delay = HOLD_MS;
    if (deleting && length === 0) delay = GAP_MS;

    const timer = window.setTimeout(() => {
      if (!deleting && length === word.length) {
        setDeleting(true);
      } else if (deleting && length === 0) {
        setDeleting(false);
        setIndex((index + 1) % BUSINESSES.length);
      } else {
        setLength(length + (deleting ? -1 : 1));
      }
    }, delay);

    return () => window.clearTimeout(timer);
  }, [animate, index, length, deleting]);

  return (
    <p className="mt-4 text-[17px] font-medium leading-[1.4] text-tinta lg:mt-6 lg:text-[21px]">
      <span className="sr-only">Perfecto para tu negocio.</span>
      <span aria-hidden="true">
        Perfecto para{" "}
        <span className="whitespace-nowrap rounded-md bg-[var(--tt-cascara)] px-1.5 py-0.5 shadow-[0_0_0_1px_var(--tt-pelo)]">
          {BUSINESSES[index].slice(0, length) || "​"}
          <span className="tt-cursor ml-px inline-block h-[1.05em] w-[2px] translate-y-[0.18em] rounded-full bg-tinta" />
        </span>
      </span>
    </p>
  );
}
