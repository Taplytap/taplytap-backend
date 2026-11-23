"use client";

import { useEffect, useRef, useState } from "react";

type RevealProps = {
  children: React.ReactNode;
  delayMs?: number;
};

type Phase = "static" | "hidden" | "shown";

export function Reveal({ children, delayMs = 0 }: RevealProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<Phase>("static");

  useEffect(() => {
    const element = ref.current;
    if (!element || typeof IntersectionObserver === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (element.getBoundingClientRect().top < window.innerHeight) return;

    setPhase("hidden");
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        setPhase("shown");
        observer.disconnect();
      },
      { rootMargin: "0px 0px -12% 0px" }
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const state =
    phase === "hidden"
      ? "translate-y-6 opacity-0"
      : phase === "shown"
        ? "translate-y-0 opacity-100 transition-[opacity,transform] duration-700 ease-suave"
        : "";

  return (
    <div ref={ref} className={state} style={phase === "shown" && delayMs > 0 ? { transitionDelay: `${delayMs}ms` } : undefined}>
      {children}
    </div>
  );
}
