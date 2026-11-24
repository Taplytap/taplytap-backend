import { unstable_noStore as noStore } from "next/cache";
import { redirect } from "next/navigation";
import { CapturePage } from "@/components/pro/capture/CapturePage";
import { getCapturePreview } from "@/lib/pro/capture-server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSafeDestinationUrl, isValidCode, normalizeCode } from "@/lib/security";

export const dynamic = "force-dynamic";
export const revalidate = 0;

// Experiencia de captura de una placa en modo captura. Vive en su propia ruta para que los
// estilos de /pro nunca viajen con /user/[code] (placas en reseña y compuerta Boost).
// /user/[code] redirige aquí solo cuando la placa tiene vista previa; esta ruta nunca
// redirige de vuelta a /user para no formar un ciclo.
export default async function CaptureRoutePage({ params }: { params: { code: string } }) {
  noStore();

  const code = normalizeCode(params.code);
  if (!isValidCode(code)) return <Unavailable />;

  const db = createSupabaseAdminClient();
  const preview = await getCapturePreview(db, code);
  if (preview) return <CapturePage code={code} {...preview} googleReviewUrl={null} />;

  const { data } = await db.from("qr_codes").select("destination_url").eq("code", code).maybeSingle();
  if (data?.destination_url && isSafeDestinationUrl(data.destination_url)) redirect(data.destination_url);
  return <Unavailable />;
}

function Unavailable() {
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center px-6 py-16">
      <h1 className="text-2xl font-bold text-ink">Placa no disponible</h1>
      <p className="mt-3 text-gray-600">Esta placa no está recibiendo registros por ahora.</p>
    </main>
  );
}
