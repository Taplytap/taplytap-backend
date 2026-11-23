"use client";

import { useState } from "react";
import { PlateStage } from "@/components/pro/PlateStage";
import { PowerSwitch } from "@/components/pro/PowerSwitch";

export function HeroStage({ message }: { message: string }) {
  const [on, setOn] = useState(true);

  return (
    <div className="w-full lg:max-w-[540px]">
      <PlateStage on={on} message={message} />
      <div className="mt-5 flex items-center gap-3 lg:mt-8 lg:gap-4">
        <PowerSwitch on={on} onChange={setOn} />
        <p aria-live="polite" className="text-[13px] leading-[1.3] text-humo lg:text-[15px]">
          <b className="block text-[14px] font-semibold text-tinta lg:text-[16px]">{on ? "Encendida" : "Apagada"}</b>
          {on ? "Junta clientes y les escribe" : "Solo manda a Google"}
        </p>
      </div>
    </div>
  );
}
