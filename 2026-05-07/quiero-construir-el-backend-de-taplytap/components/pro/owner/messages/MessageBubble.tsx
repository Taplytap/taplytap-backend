// El mensaje tal como lo verá el cliente en WhatsApp: burbuja blanca sobre el fondo del chat,
// con el mismo encabezado que la tarjeta de mensaje de PlateStage.
export function MessageBubble({ businessName, text, id }: { businessName: string; text: string; id?: string }) {
  const name = businessName.trim() || "Tu negocio";
  return (
    <div id={id} className="rounded-[22px] bg-[var(--tt-cascara)] p-3 shadow-[inset_0_0_0_1px_var(--tt-pelo)] sm:p-4">
      <div className="max-w-[440px] rounded-[18px] rounded-tl-[6px] bg-white px-3.5 pb-3 pt-2.5 text-[#0A0A0A] shadow-[0_1px_1px_rgba(0,0,0,.08),0_10px_24px_-18px_rgba(0,0,0,.4)]">
        <div className="flex items-center gap-2 text-[13px] font-semibold">
          <span aria-hidden="true" className="grid h-6 w-6 flex-none place-items-center rounded-full bg-lima text-[12px] text-[#0A0A0A]">
            {name.charAt(0).toUpperCase()}
          </span>
          <p className="min-w-0 truncate">
            {name}
            <span className="font-normal text-[#7B7B76]"> · ahora</span>
          </p>
        </div>
        <p className="mt-2 whitespace-pre-wrap break-words text-[15px] leading-[1.45]">{text}</p>
      </div>
    </div>
  );
}
