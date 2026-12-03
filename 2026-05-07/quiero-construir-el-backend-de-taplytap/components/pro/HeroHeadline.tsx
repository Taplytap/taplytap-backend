"use client";

import { AudienceSwitch } from "@/components/pro/AudienceSwitch";
import { RotatingBusiness } from "@/components/pro/RotatingBusiness";
import type { Audience } from "@/lib/pro/audience";
import { AUDIENCE_COPY } from "@/lib/pro/audience-copy";

type HeroHeadlineProps = {
  audience: Audience;
  animate: boolean;
  onAudienceChange(next: Audience): void;
};

export function HeroHeadline({ audience, animate, onAudienceChange }: HeroHeadlineProps) {
  const copy = AUDIENCE_COPY[audience];

  return (
    <div>
      <AudienceSwitch value={audience} onChange={onAudienceChange} />
      <h1
        key={audience}
        className={`mt-4 text-balance font-display text-[38px] leading-[1.04] tracking-[-0.01em] sm:text-[48px] lg:mt-6 lg:text-[68px] lg:leading-[1.02] ${
          animate ? "tt-subir" : ""
        }`}
      >
        {copy.headline}{" "}
        <em className="rounded-lg bg-lima px-1.5 pb-0.5 not-italic text-[#0A0A0A] [box-decoration-break:clone] [-webkit-box-decoration-break:clone]">
          {copy.highlight}
        </em>
      </h1>
      <RotatingBusiness />
    </div>
  );
}
