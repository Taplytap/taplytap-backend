import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ClientsEntryCard } from "@/components/pro/owner/ClientsEntryCard";
import { MessagesEntryCard } from "@/components/pro/owner/messages/MessagesEntryCard";
import { OwnerPanel } from "@/components/pro/owner/OwnerPanel";
import type { OwnerBenefit, OwnerBusiness, OwnerPlate } from "@/components/pro/owner/types";
import { contactTotal } from "@/lib/pro/contacts-server";
import { isProCaptureEnabled } from "@/lib/pro/flags";
import { getOwnerBusiness, listBenefits, requireOwner } from "@/lib/pro/owner";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

async function loadPlates(db: ReturnType<typeof createSupabaseAdminClient>, userId: string): Promise<OwnerPlate[]> {
  const { data, error } = await db
    .from("qr_codes")
    .select("code, business_name, mode")
    .eq("owner_user_id", userId)
    .eq("status", "active")
    .order("created_at", { ascending: true });
  if (error) throw new Error("No se pudieron leer las placas.");
  return (data ?? []).map((plate) => ({
    code: plate.code,
    businessName: plate.business_name?.trim() || "Placa TaplyTap",
    on: plate.mode === "capture",
  }));
}

export default async function OwnerProPage() {
  if (!isProCaptureEnabled()) notFound();

  const owner = await requireOwner();
  if (!owner) {
    redirect("/login?error=session&message=No%20se%20encontr%C3%B3%20una%20sesi%C3%B3n%20activa.");
  }

  const db = createSupabaseAdminClient();
  const [plates, business, benefitRows, clientsTotal] = await Promise.all([
    loadPlates(db, owner.userId),
    getOwnerBusiness(db, owner.userId),
    listBenefits(db, owner.userId),
    contactTotal(db, owner.userId),
  ]);

  const benefits: OwnerBenefit[] = benefitRows.map((b) => ({
    id: b.id,
    kind: b.kind,
    title: b.title,
    value: b.value,
    isActive: b.is_active,
  }));
  const ownerBusiness: OwnerBusiness | null = business
    ? { name: business.name, giro: business.giro, googleReviewUrl: business.google_review_url }
    : null;

  return (
    <main className="mx-auto w-full max-w-[1120px] px-4 pb-20 pt-4 sm:px-6 lg:px-10 lg:pt-8">
      <header className="flex items-center justify-between gap-4">
        <Link
          href="/dashboard"
          className="-ml-2 inline-flex min-h-11 items-center gap-1.5 rounded-full px-2 text-[14px] font-medium text-humo transition-colors hover:text-tinta focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tinta"
        >
          <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" className="h-4 w-4">
            <path d="M12.5 8H3.5M7.5 3.8 3.3 8l4.2 4.2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          Mis placas
        </Link>
        <h1 className="font-display text-[20px] leading-none tracking-[-0.01em]">TaplyTap Pro</h1>
      </header>
      <div className="mt-8 lg:mt-12">
        <OwnerPanel plates={plates} benefits={benefits} business={ownerBusiness} />
        <div className="mt-12 grid gap-5 lg:mt-14 lg:grid-cols-2">
          <ClientsEntryCard total={clientsTotal} />
          <MessagesEntryCard />
        </div>
      </div>
    </main>
  );
}
