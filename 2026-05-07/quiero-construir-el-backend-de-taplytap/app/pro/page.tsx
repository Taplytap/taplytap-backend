import type { Metadata } from "next";
import { ProExperience } from "@/components/pro/ProExperience";
import { ProNav } from "@/components/pro/ProNav";
import { parseAudience } from "@/lib/pro/audience";
import { parseGoal } from "@/lib/pro/goals";
import { getPlans } from "@/lib/pro/plans";
import { isValidCode, normalizeCode } from "@/lib/security";

export const metadata: Metadata = {
  title: "TaplyTap Pro: enciende tu placa",
  description: "Tu placa junta a tus clientes y les vuelve a escribir por WhatsApp."
};

type SearchParams = Record<string, string | string[] | undefined>;

type PageProps = {
  searchParams?: SearchParams;
};

const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"] as const;
const UTM_MAX_LENGTH = 120;

function single(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function readPlateCode(value: string | string[] | undefined): string | null {
  const raw = single(value);
  if (raw === undefined) return null;
  const code = normalizeCode(raw);
  return isValidCode(code) ? code : null;
}

function readUtm(searchParams: SearchParams): Record<string, string> {
  const utm: Record<string, string> = {};
  for (const key of UTM_KEYS) {
    const value = single(searchParams[key])?.trim().slice(0, UTM_MAX_LENGTH);
    if (value) utm[key] = value;
  }
  return utm;
}

export default function ProPage({ searchParams = {} }: PageProps) {
  const plateCode = readPlateCode(searchParams.placa);
  const source = plateCode || single(searchParams.origen) === "base" ? "base" : "anuncio";

  return (
    <>
      <ProNav />
      <main className="mx-auto w-full max-w-6xl px-5 pb-16 pt-6 lg:px-10 lg:pb-28 lg:pt-20">
        <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,540px)] lg:gap-x-16">
          <ProExperience
            initialAudience={parseAudience(searchParams.publico, plateCode !== null)}
            initialGoal={parseGoal(searchParams.objetivo)}
            plans={getPlans(process.env.PRO_PLAN_PRICES)}
            plateCode={plateCode}
            source={source}
            utm={readUtm(searchParams)}
          />
        </div>
      </main>
    </>
  );
}
