"use client";

import type { Plan, PlanId } from "@/lib/pro/plans";

type PlanCardsProps = {
  plans: Plan[];
  recommended: PlanId;
  selected: PlanId;
  onSelect(id: PlanId): void;
};

const PRICE = new Intl.NumberFormat("es-MX");

function CheckIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" className="mt-[3px] h-4 w-4 flex-none">
      <circle cx="8" cy="8" r="8" className="fill-[var(--tt-cascara)]" />
      <path d="M4.8 8.2 7 10.3l4.2-4.6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function PlanCard({ plan, isRecommended, isSelected, onSelect }: {
  plan: Plan;
  isRecommended: boolean;
  isSelected: boolean;
  onSelect(id: PlanId): void;
}) {
  const nameId = `tt-plan-${plan.id}`;
  return (
    <div
      className={`relative rounded-[28px] p-[5px] transition-[background-color,box-shadow,transform] duration-500 ease-suave ${
        isSelected
          ? "bg-tinta shadow-[0_26px_44px_-26px_rgba(0,0,0,.45)]"
          : "bg-[var(--tt-cascara)] shadow-[0_0_0_1px_var(--tt-pelo)]"
      }`}
    >
      <input
        type="radio"
        name="tt-plan"
        value={plan.id}
        checked={isSelected}
        onChange={() => onSelect(plan.id)}
        aria-labelledby={nameId}
        className="absolute inset-0 z-10 h-full w-full cursor-pointer appearance-none rounded-[28px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-tinta"
      />
      <div className="relative h-full rounded-[23px] bg-papel px-5 pb-5 pt-5 shadow-[inset_0_1px_1px_rgba(255,255,255,.12)] lg:px-6 lg:pb-6 lg:pt-6">
        <span
          aria-hidden="true"
          className={`absolute right-5 top-5 grid h-[22px] w-[22px] place-items-center rounded-full transition-colors duration-300 ease-suave lg:right-6 lg:top-6 ${
            isSelected ? "bg-tinta" : "shadow-[inset_0_0_0_1.5px_var(--tt-pelo)]"
          }`}
        >
          <span className={`h-2 w-2 rounded-full bg-lima transition-transform duration-500 ease-rebote ${isSelected ? "scale-100" : "scale-0"}`} />
        </span>
        {isRecommended ? (
          <span className="tt-subir mb-3 inline-flex h-[24px] items-center rounded-full bg-lima px-2.5 text-[11px] font-semibold tracking-[.02em] text-[#0A0A0A]">
            Recomendado para tu objetivo
          </span>
        ) : (
          <span aria-hidden="true" className="mb-3 hidden h-[24px] lg:block" />
        )}
        <h3 id={nameId} className="pr-8 font-display text-[26px] leading-none tracking-[-0.01em]">
          {plan.name}
        </h3>
        <p className="mt-1.5 text-[14px] text-humo">{plan.tagline}</p>
        <p className="mt-4">
          <span className="font-display text-[36px] leading-none tracking-[-0.02em]">${PRICE.format(plan.priceMxn)}</span>
          <span className="text-[14px] text-humo"> al mes</span>
        </p>
        <ul className="mt-4 grid gap-2 border-t border-[var(--tt-pelo)] pt-4 text-[14px] leading-[1.4]">
          {plan.features.map((feature) => (
            <li key={feature} className="flex gap-2.5">
              <CheckIcon />
              {feature}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function PlanCards({ plans, recommended, selected, onSelect }: PlanCardsProps) {
  return (
    <section aria-labelledby="tt-planes">
      <h2 id="tt-planes" className="font-display text-[30px] leading-[1.05] tracking-[-0.01em] lg:text-[44px]">
        Planes
      </h2>
      <div role="radiogroup" aria-labelledby="tt-planes" className="mt-6 grid gap-3 lg:mt-10 lg:grid-cols-3 lg:gap-5">
        {plans.map((plan) => (
          <PlanCard
            key={plan.id}
            plan={plan}
            isRecommended={plan.id === recommended}
            isSelected={plan.id === selected}
            onSelect={onSelect}
          />
        ))}
      </div>
      <p className="mt-4 text-[13px] leading-[1.5] text-humo lg:text-[14px]">
        Precios de acceso anticipado. Cada plan tiene un tope mensual de envíos.
      </p>
    </section>
  );
}
