import { MetaPixel } from "@/components/pro/MetaPixel";
import "./pro.css";

const PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID;

export default function ProLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="tt-pro min-h-[100dvh] overflow-x-clip bg-papel font-texto text-tinta">
      {PIXEL_ID && /^\d+$/.test(PIXEL_ID) ? <MetaPixel pixelId={PIXEL_ID} /> : null}
      {children}
    </div>
  );
}
