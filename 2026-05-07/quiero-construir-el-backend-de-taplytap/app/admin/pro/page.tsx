import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PlanTable } from "@/components/pro/admin/PlanTable";
import { requireAdmin } from "@/lib/auth";
import { listBusinessesForAdmin, type AdminBusinessRow } from "@/lib/pro/admin-plans";
import { isProCaptureEnabled } from "@/lib/pro/flags";
import { isMissingSchemaError } from "@/lib/pro/schema-guard";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export default async function AdminProPage() {
  await requireAdmin();
  let rows: AdminBusinessRow[] = [];
  let missingMigrations = false;
  try {
    rows = await listBusinessesForAdmin(createSupabaseAdminClient(), new Date());
  } catch (error) {
    if (!isMissingSchemaError(error)) throw error;
    missingMigrations = true;
  }

  return (
    <main className="min-h-screen bg-[#F8FAFC] px-4 py-8 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <Link href="/admin" className="inline-flex items-center gap-2 text-sm font-semibold text-gray-600 hover:text-ink">
          <ArrowLeft size={16} />
          Volver al dashboard
        </Link>
        <div className="mt-8">
          <p className="text-sm font-semibold uppercase tracking-wide text-brand">TaplyTap Admin</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-ink">Planes Pro</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slateText">
            Asigna el plan de cada negocio. Quitar el plan detiene los envíos y no borra nada.
          </p>
          {!isProCaptureEnabled() ? (
            <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              Pro está apagado (PRO_CAPTURE_ENABLED).
            </p>
          ) : null}
        </div>
        {missingMigrations ? (
          <p role="status" className="mt-8 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            Falta aplicar las migraciones de mensajes.
          </p>
        ) : (
        <div className="mt-8">
          <div className="mb-2 hidden gap-3 px-4 text-xs font-semibold uppercase tracking-wide text-slateText lg:grid lg:grid-cols-[2fr_2fr_repeat(2,0.7fr)_1.4fr_1fr_1fr]">
            <span>Negocio</span><span>Dueño</span><span>Placas</span><span>Clientes</span><span>Plan</span><span>Uso del mes</span><span>Último cambio</span>
          </div>
          <PlanTable rows={rows} />
        </div>
        )}
      </div>
    </main>
  );
}
