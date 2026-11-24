import type { Metadata } from "next";
import "@/app/pro/pro.css";

export const metadata: Metadata = {
  title: "TaplyTap Pro · Tu panel",
  robots: { index: false, follow: false },
};

export default function OwnerProLayout({ children }: { children: React.ReactNode }) {
  return <div className="tt-pro min-h-[100dvh] overflow-x-clip bg-papel font-texto text-tinta">{children}</div>;
}
