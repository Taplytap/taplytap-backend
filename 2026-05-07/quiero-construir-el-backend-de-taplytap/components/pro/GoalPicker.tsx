"use client";

import { GOALS, type GoalId } from "@/lib/pro/goals";

type GoalPickerProps = {
  value: GoalId;
  onChange(next: GoalId): void;
};

export function GoalPicker({ value, onChange }: GoalPickerProps) {
  return (
    <div
      role="group"
      aria-label="Objetivos"
      className="-mx-5 flex gap-2 overflow-x-auto px-5 py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:mx-0 lg:flex-wrap lg:px-0"
    >
      {GOALS.map((goal) => {
        const active = goal.id === value;
        return (
          <button
            key={goal.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(goal.id)}
            className={`h-11 flex-none cursor-pointer whitespace-nowrap rounded-full px-4 text-[14px] font-medium transition-[background-color,color,transform] duration-300 ease-suave active:scale-[.97] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tinta disabled:cursor-default lg:h-12 lg:px-5 lg:text-[15px] ${
              active
                ? "bg-tinta text-papel"
                : "bg-[var(--tt-cascara)] text-tinta shadow-[inset_0_0_0_1px_var(--tt-pelo)]"
            }`}
          >
            {goal.chip}
          </button>
        );
      })}
    </div>
  );
}
