import "@/app/pro/pro.css";
import type { GiroId } from "@/lib/pro/giros";
import type { BenefitKind } from "@/lib/pro/capture";

// Task 5 reemplaza este contenido. Nunca recibe ni muestra el `value` de un beneficio.
export type CapturePageProps = {
  code: string;
  businessName: string;
  giro: GiroId;
  benefits: { id: string; kind: BenefitKind; title: string }[];
  googleReviewUrl: string | null;
};

export function CapturePage({ businessName, benefits }: CapturePageProps) {
  return (
    <div className="tt-pro">
      <h1>{businessName}</h1>
      <ul>
        {benefits.map((benefit) => (
          <li key={benefit.id}>{benefit.title}</li>
        ))}
      </ul>
    </div>
  );
}
