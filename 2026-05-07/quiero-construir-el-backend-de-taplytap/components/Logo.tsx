import { cn } from "@/lib/utils";

// Logotipo: "Taply" ligero + "Tap" en negritas, en Poppins.
export function Logo({ className, suffix }: { className?: string; suffix?: string }) {
  return (
    <p className={cn("font-logo text-xl leading-none tracking-tight text-black", className)} aria-label={suffix ? `TaplyTap ${suffix}` : "TaplyTap"}>
      <span className="font-normal">Taply</span>
      <span className="font-bold">Tap</span>
      {suffix ? <span className="ml-1.5 font-normal">{suffix}</span> : null}
    </p>
  );
}
