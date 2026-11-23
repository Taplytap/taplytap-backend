import "./pro.css";

export default function ProLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="tt-pro min-h-[100dvh] overflow-x-clip bg-papel font-texto text-tinta">
      {children}
    </div>
  );
}
