"use client";

import { useState } from "react";
import { Calculator } from "@/components/pro/Calculator";
import { EarlyAccessForm } from "@/components/pro/EarlyAccessForm";
import { GoalPicker } from "@/components/pro/GoalPicker";
import { HeroHeadline } from "@/components/pro/HeroHeadline";
import { HowItWorks } from "@/components/pro/HowItWorks";
import { PlanCards } from "@/components/pro/PlanCards";
import { PlateStage } from "@/components/pro/PlateStage";
import { PowerSwitch } from "@/components/pro/PowerSwitch";
import { Reveal } from "@/components/pro/Reveal";
import { AUDIENCE_PARAM, DEFAULT_AUDIENCE, type Audience } from "@/lib/pro/audience";
import { AUDIENCE_COPY } from "@/lib/pro/audience-copy";
import { getGoal, type GoalId } from "@/lib/pro/goals";
import { recommendedPlan, type Plan, type PlanId } from "@/lib/pro/plans";

type ProExperienceProps = {
  initialAudience: Audience;
  initialGoal: GoalId;
  plans: Plan[];
  plateCode: string | null;
  source: "base" | "anuncio";
  utm: Record<string, string>;
};

const DIMMED = "transition-opacity duration-500 ease-suave";

function replaceParam(key: string, value: string | null) {
  const url = new URL(window.location.href);
  if (value === null) url.searchParams.delete(key);
  else url.searchParams.set(key, value);
  window.history.replaceState(null, "", url);
}

export function ProExperience(props: ProExperienceProps) {
  const [audience, setAudience] = useState<Audience>(props.initialAudience);
  const [audienceChanged, setAudienceChanged] = useState(false);
  const [on, setOn] = useState(true);
  const [goalId, setGoalId] = useState<GoalId>(props.initialGoal);
  const [pickedPlan, setPickedPlan] = useState<PlanId | null>(null);
  const goal = getGoal(goalId);
  const recommended = recommendedPlan(goalId);
  const selectedPlan = pickedPlan ?? recommended;
  const copy = AUDIENCE_COPY[audience];

  function chooseAudience(next: Audience) {
    if (next === audience) return;
    setAudience(next);
    setAudienceChanged(true);
    replaceParam(AUDIENCE_PARAM, next === DEFAULT_AUDIENCE ? null : next);
  }

  function chooseGoal(next: GoalId) {
    setGoalId(next);
    replaceParam("objetivo", next);
  }

  return (
    <>
      <HeroHeadline audience={audience} animate={audienceChanged} onAudienceChange={chooseAudience} />

      <p key={`sub-${goal.id}`} className="tt-subir mt-4 max-w-[34ch] text-[16px] leading-[1.5] text-humo lg:mt-6 lg:text-[19px]">
        {goal.sub}
      </p>

      <div className="mt-7 w-full lg:col-start-2 lg:row-span-3 lg:row-start-1 lg:mt-0 lg:max-w-[540px] lg:self-center">
        <div className={`${DIMMED} ${on ? "opacity-100" : "opacity-70"}`}>
          <PlateStage on={on} message={goal.message} />
        </div>
        <div className="mt-5 flex items-center gap-3 lg:mt-8 lg:gap-4">
          <PowerSwitch on={on} onChange={setOn} />
          <p aria-live="polite" className="text-[13px] leading-[1.3] text-humo lg:text-[15px]">
            <b className="block text-[14px] font-semibold text-tinta lg:text-[16px]">{on ? "Encendida" : "Apagada"}</b>
            {on ? "Junta clientes y les escribe" : copy.offDetail}
          </p>
        </div>
      </div>

      <fieldset
        disabled={!on}
        className={`m-0 mt-8 min-w-0 border-0 p-0 lg:mt-10 ${DIMMED} ${on ? "opacity-100" : "opacity-40"}`}
      >
        <legend className="p-0 text-[13px] font-semibold tracking-[.02em] text-tinta lg:text-[14px]">
          Elige qué quieres lograr
        </legend>
        <div className="mt-3">
          <GoalPicker value={goalId} onChange={chooseGoal} />
        </div>
        <p key={`proof-${goal.id}`} className="tt-subir mt-4 flex max-w-[40ch] gap-2.5 text-[14px] leading-[1.45] text-humo lg:text-[15px]">
          <span aria-hidden="true" className="mt-[7px] h-1.5 w-1.5 flex-none rounded-full bg-lima shadow-[0_0_0_3px_var(--tt-brillo)]" />
          {goal.proof}
        </p>
      </fieldset>

      <div className="mt-20 flex flex-col gap-20 pb-12 lg:col-span-2 lg:mt-32 lg:gap-28 lg:pb-0">
        <HowItWorks steps={copy.steps} />
        <Reveal>
          <Calculator />
        </Reveal>
        <Reveal>
          <PlanCards
            plans={props.plans}
            recommended={recommended}
            selected={selectedPlan}
            onSelect={setPickedPlan}
          />
        </Reveal>
        <EarlyAccessForm
          audience={audience}
          goal={goalId}
          plan={selectedPlan}
          plans={props.plans}
          plateCode={props.plateCode}
          source={props.source}
          utm={props.utm}
        />
      </div>
    </>
  );
}
