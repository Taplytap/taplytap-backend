import type { CapturePageProps } from "./CapturePage";
import { CheckIcon, KindIcon, LockIcon } from "./icons";

type LockedBenefitsProps = {
  benefits: CapturePageProps["benefits"];
  unlocked: boolean;
};

function columnsFor(count: number): string {
  if (count === 1) return "grid-cols-1";
  if (count === 2 || count === 4) return "grid-cols-2";
  return "grid-cols-3";
}

// Las fichas del hero: solo ícono y título. El valor nunca llega a esta parte de la página.
export function LockedBenefits({ benefits, unlocked }: LockedBenefitsProps) {
  return (
    <ul aria-label={unlocked ? "Beneficios desbloqueados" : "Beneficios por desbloquear"} className={`grid gap-2.5 ${columnsFor(benefits.length)}`}>
      {benefits.map((benefit, index) => (
        <li key={benefit.id} className="min-w-0">
          <div
            className={`h-full rounded-[22px] bg-white/[.06] p-[4px] shadow-[0_0_0_1px_rgba(255,255,255,.08),0_20px_30px_-22px_rgba(0,0,0,.9)] ${unlocked ? "" : "tt-flotar"}`}
            style={unlocked ? undefined : { animationDelay: `${index * -1.3}s` }}
          >
            <div className="relative flex h-full min-h-[120px] flex-col gap-3 justify-between overflow-hidden rounded-[18px] bg-[linear-gradient(160deg,rgba(255,255,255,.09),rgba(255,255,255,.02))] p-3 shadow-[inset_0_1px_0_rgba(255,255,255,.08)]">
              <span aria-hidden="true" className="grid h-10 w-10 place-items-center rounded-[14px] bg-lima text-[#0A0A0A] shadow-[0_0_0_4px_rgba(210,255,58,.12)]">
                <KindIcon kind={benefit.kind} className="h-[22px] w-[22px]" />
              </span>
              <span
                aria-hidden="true"
                className={`absolute right-2.5 top-2.5 grid h-6 w-6 place-items-center rounded-full transition-[transform,opacity] duration-500 ease-rebote ${
                  unlocked ? "bg-lima text-[#0A0A0A]" : "bg-white/10 text-white/70"
                }`}
              >
                {unlocked ? <CheckIcon className="h-3 w-3" /> : <LockIcon className="h-3 w-3" />}
              </span>
              <p className="line-clamp-3 break-words text-[13px] font-medium leading-[1.25] text-white">
                {benefit.title}
                <span className="sr-only">{unlocked ? " (desbloqueado)" : " (bloqueado)"}</span>
              </p>
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
