import Link from "next/link";
import { Bezel, PRIMARY_BUTTON } from "@/components/pro/owner/Bezel";
import { OwnerHeader } from "@/components/pro/owner/OwnerHeader";

export default function ContactNotFound() {
  return (
    <main className="mx-auto w-full max-w-[720px] px-4 pb-20 pt-4 sm:px-6 lg:pt-8">
      <OwnerHeader backHref="/dashboard/pro/clientes" backLabel="Clientes" />
      <Bezel className="mt-8">
        <p className="text-[15px] text-humo">No encontramos a esta persona.</p>
        <Link href="/dashboard/pro/clientes" className={`${PRIMARY_BUTTON} mt-4 w-full sm:w-auto`}>
          Ver clientes
        </Link>
      </Bezel>
    </main>
  );
}
