import type { ReactNode } from "react";
import type { BenefitKind } from "@/lib/pro/capture";

function Svg({ children, className = "h-5 w-5" }: { children: ReactNode; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      {children}
    </svg>
  );
}

const KIND_PATHS: Record<BenefitKind, ReactNode> = {
  wifi: (
    <>
      <path d="M2.5 9a14 14 0 0 1 19 0" />
      <path d="M5.8 12.4a9.2 9.2 0 0 1 12.4 0" />
      <path d="M9.1 15.8a4.4 4.4 0 0 1 5.8 0" />
      <path d="M12 19.2h.01" strokeWidth="2.2" />
    </>
  ),
  menu: (
    <>
      <path d="M6 3.5h9.5a2.5 2.5 0 0 1 2.5 2.5v14.5H8.5A2.5 2.5 0 0 1 6 18V3.5Z" />
      <path d="M6 18a2.5 2.5 0 0 1 2.5-2.5H18" />
      <path d="M10 7.5h4M10 10.5h4" />
    </>
  ),
  cupon: (
    <>
      <path d="M3.5 7.5A1.5 1.5 0 0 1 5 6h14a1.5 1.5 0 0 1 1.5 1.5V10a2 2 0 0 0 0 4v2.5A1.5 1.5 0 0 1 19 18H5a1.5 1.5 0 0 1-1.5-1.5V14a2 2 0 0 0 0-4V7.5Z" />
      <path d="M14.5 6v12" strokeDasharray="1.6 2.2" />
    </>
  ),
  otro: (
    <>
      <path d="M4 10h16v10H4z" />
      <path d="M3 7h18v3H3zM12 7v13" />
      <path d="M12 7c-1.5-3-5-3.2-5-1.2C7 7 9.5 7 12 7Zm0 0c1.5-3 5-3.2 5-1.2C17 7 14.5 7 12 7Z" />
    </>
  ),
};

export function KindIcon({ kind, className }: { kind: BenefitKind; className?: string }) {
  return <Svg className={className}>{KIND_PATHS[kind]}</Svg>;
}

export function LockIcon({ className = "h-3.5 w-3.5" }: { className?: string }) {
  return (
    <Svg className={className}>
      <rect x="5" y="10.5" width="14" height="10" rx="2.5" />
      <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
    </Svg>
  );
}

export function CheckIcon({ className = "h-3.5 w-3.5" }: { className?: string }) {
  return (
    <Svg className={className}>
      <path d="m5.5 12.5 4 4 9-9.5" strokeWidth="2" />
    </Svg>
  );
}

export function CopyIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <Svg className={className}>
      <rect x="8.5" y="8.5" width="11" height="11" rx="2.5" />
      <path d="M15.5 8.5V6.5a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2" />
    </Svg>
  );
}

export function StarIcon({ filled, className = "h-7 w-7" }: { filled: boolean; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" className={className}>
      <path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8L12 3.6Z" />
    </svg>
  );
}
