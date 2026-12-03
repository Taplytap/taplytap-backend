export function ContactsStats({ total, inactive, birthdayThisMonth, clientWord }: { total: number; inactive: number; birthdayThisMonth: number; clientWord: string }) {
  const items = [
    { label: clientWord.charAt(0).toUpperCase() + clientWord.slice(1), value: total },
    { label: "Inactivos", value: inactive },
    { label: "Cumplen este mes", value: birthdayThisMonth },
  ];
  return (
    <dl className="grid grid-cols-3 gap-2 sm:gap-4">
      {items.map((item) => (
        <div key={item.label} className="min-w-0 rounded-2xl bg-[var(--tt-cascara)] px-3 py-3 sm:px-5 sm:py-4">
          <dt className="text-[12px] leading-[1.25] text-humo sm:text-[13px]">{item.label}</dt>
          <dd className="mt-1 font-display text-[26px] leading-none sm:text-[32px]">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
