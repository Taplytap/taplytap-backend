import { redirect } from "next/navigation";
import { ActivateAnotherPlate } from "@/components/ActivateAnotherPlate";
import { BoostLockedCard } from "@/components/BoostLockedCard";
import { CustomerBoostOverview } from "@/components/CustomerBoostOverview";
import { FacebookPlateSection, type FacebookPlateItem } from "@/components/FacebookPlateSection";
import { InstagramPlateSection, type InstagramPlateItem } from "@/components/InstagramPlateSection";
import { PlateCarousel, type PlateCarouselItem } from "@/components/PlateCarousel";
import { ProfilePlateSection, type ProfilePlateItem } from "@/components/ProfilePlateSection";
import { SupportWhatsAppBubble } from "@/components/SupportWhatsAppBubble";
import { Card } from "@/components/ui/card";
import { logServerError } from "@/lib/server-log";
import { isProCaptureEnabled } from "@/lib/pro/flags";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { ProfileLink } from "@/lib/types";

type FeedbackItem = {
  qr_code_id: string | null;
  rating: number;
  message: string;
  created_at: string;
};

type PageProps = {
  searchParams?: {
    boost?: string;
  };
};

export default async function DashboardPage({ searchParams }: PageProps) {
  try {
    return await renderDashboardPage({ searchParams });
  } catch (error) {
    if (isNextRedirectError(error)) {
      throw error;
    }

    logServerError("/dashboard render", error);
    throw error;
  }
}

async function renderDashboardPage({ searchParams }: PageProps) {
  const authClient = createSupabaseServerClient();
  const {
    data: { user },
    error: userError
  } = await authClient.auth.getUser();

  if (userError || !user?.email) {
    redirect("/login?error=session&message=No%20se%20encontr%C3%B3%20una%20sesi%C3%B3n%20activa.");
  }

  const supabase = createSupabaseAdminClient();
  const ownerEmail = user.email.toLowerCase();

  await supabase
    .from("qr_codes")
    .update({
      owner_user_id: user.id,
      claimed_at: new Date().toISOString()
    })
    .eq("owner_email", ownerEmail)
    .is("owner_user_id", null);

  await supabase
    .from("instagram_plates")
    .update({
      owner_user_id: user.id
    })
    .eq("owner_email", ownerEmail)
    .is("owner_user_id", null);

  await supabase
    .from("facebook_plates")
    .update({
      owner_user_id: user.id
    })
    .eq("owner_email", ownerEmail)
    .is("owner_user_id", null);

  await supabase
    .from("profile_plates")
    .update({
      owner_user_id: user.id
    })
    .eq("owner_email", ownerEmail)
    .is("owner_user_id", null);

  const { data: boostSubscription, error: boostSubscriptionError } = await supabase
    .from("boost_subscriptions")
    .select("status")
    .eq("user_id", user.id)
    .maybeSingle();

  if (boostSubscriptionError) {
    throw new Error(boostSubscriptionError.message);
  }

  const hasActiveBoostLicense = boostSubscription?.status === "active";
  const shouldEnableBoostAfterCheckout = hasActiveBoostLicense && searchParams?.boost === "success";

  if (shouldEnableBoostAfterCheckout) {
    const { error: enableBoostError } = await supabase
      .from("qr_codes")
      .update({ boost_enabled: true })
      .eq("owner_user_id", user.id)
      .eq("boost_enabled", false);

    if (enableBoostError) {
      throw new Error(enableBoostError.message);
    }
  }

  const { data: plates, error: platesError } = await supabase
    .from("qr_codes")
    .select("*")
    .eq("owner_user_id", user.id)
    .order("created_at", { ascending: true });

  if (platesError) {
    throw new Error(platesError.message);
  }

  const { data: instagramPlates, error: instagramPlatesError } = await supabase
    .from("instagram_plates")
    .select("*")
    .eq("owner_user_id", user.id)
    .order("created_at", { ascending: true });

  if (instagramPlatesError) {
    throw new Error(instagramPlatesError.message);
  }

  const { data: facebookPlates, error: facebookPlatesError } = await supabase
    .from("facebook_plates")
    .select("*")
    .eq("owner_user_id", user.id)
    .order("created_at", { ascending: true });

  if (facebookPlatesError) {
    throw new Error(facebookPlatesError.message);
  }

  const { data: profilePlates, error: profilePlatesError } = await supabase
    .from("profile_plates")
    .select("*")
    .eq("owner_user_id", user.id)
    .order("created_at", { ascending: true });

  if (profilePlatesError) {
    throw new Error(profilePlatesError.message);
  }

  const profilePlateIds = (profilePlates ?? []).map((plate) => plate.id);
  const { data: profileLinks, error: profileLinksError } = profilePlateIds.length > 0
    ? await supabase
        .from("profile_links")
        .select("*")
        .in("profile_plate_id", profilePlateIds)
        .order("sort_order", { ascending: true })
    : { data: [], error: null };

  if (profileLinksError) {
    throw new Error(profileLinksError.message);
  }

  const plateIds = (plates ?? []).map((plate) => plate.id);
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
  const thirtyDaysAgoIso = thirtyDaysAgo.toISOString();

  const { data: scans, error: scansError } = plateIds.length > 0
    ? await supabase
        .from("scan_events")
        .select("qr_code_id,created_at")
        .in("qr_code_id", plateIds)
    : { data: [], error: null };

  if (scansError) {
    throw new Error(scansError.message);
  }

  const { data: feedback, error: feedbackError } = plateIds.length > 0
    ? await supabase
        .from("boost_feedback")
        .select("qr_code_id,rating,message,created_at")
        .in("qr_code_id", plateIds)
        .order("created_at", { ascending: false })
        .limit(50)
    : { data: [], error: null };

  if (feedbackError) {
    throw new Error(feedbackError.message);
  }

  const scanTotals = new Map<string, number>();
  const scanRecent = new Map<string, number>();
  const latestScan = new Map<string, string>();
  const feedbackByPlate = new Map<string, FeedbackItem[]>();

  for (const scan of scans ?? []) {
    if (!scan.qr_code_id) continue;
    scanTotals.set(scan.qr_code_id, (scanTotals.get(scan.qr_code_id) ?? 0) + 1);

    if (scan.created_at >= thirtyDaysAgoIso) {
      scanRecent.set(scan.qr_code_id, (scanRecent.get(scan.qr_code_id) ?? 0) + 1);
    }

    const currentLatestScan = latestScan.get(scan.qr_code_id);

    if (!currentLatestScan || scan.created_at > currentLatestScan) {
      latestScan.set(scan.qr_code_id, scan.created_at);
    }
  }

  for (const item of feedback ?? []) {
    if (!item.qr_code_id) continue;
    const currentFeedback = feedbackByPlate.get(item.qr_code_id) ?? [];
    currentFeedback.push(item);
    feedbackByPlate.set(item.qr_code_id, currentFeedback);
  }

  const businessName =
    plates?.find((plate) => plate.business_name)?.business_name ??
    profilePlates?.find((plate) => plate.business_name)?.business_name ??
    "tu negocio";
  const feedbackCount = feedback?.length ?? 0;
  const allBoostEnabled = (plates ?? []).length > 0 && (plates ?? []).every((plate) => plate.boost_enabled);
  const carouselPlates: PlateCarouselItem[] = (plates ?? []).map((plate) => ({
    id: plate.id,
    code: plate.code,
    status: plate.status,
    businessName: plate.business_name ?? "Placa TaplyTap",
    destinationUrl: plate.destination_url,
    boostEnabled: plate.boost_enabled,
    createdAt: plate.created_at,
    scanTotal: scanTotals.get(plate.id) ?? 0,
    scanRecent: scanRecent.get(plate.id) ?? 0,
    lastScanAt: latestScan.get(plate.id) ?? null
  }));
  const instagramPlateItems: InstagramPlateItem[] = (instagramPlates ?? []).map((plate) => ({
    id: plate.id,
    code: plate.code,
    status: plate.status,
    destinationUrl: plate.destination_url
  }));
  const facebookPlateItems: FacebookPlateItem[] = (facebookPlates ?? []).map((plate) => ({
    id: plate.id,
    code: plate.code,
    status: plate.status,
    destinationUrl: plate.destination_url
  }));
  const profileLinksByPlate = new Map<string, ProfileLink[]>();

  for (const link of profileLinks ?? []) {
    const currentLinks = profileLinksByPlate.get(link.profile_plate_id) ?? [];
    currentLinks.push(link);
    profileLinksByPlate.set(link.profile_plate_id, currentLinks);
  }

  const profilePlateItems: ProfilePlateItem[] = (profilePlates ?? []).map((plate) => ({
    id: plate.id,
    code: plate.code,
    status: plate.status,
    publicUrl: plate.public_url,
    profileImagePath: plate.profile_image_path,
    profileImageUrl: getProfileImagePublicUrl(supabase, plate.profile_image_path),
    businessName: plate.business_name,
    description: plate.description,
    links: (profileLinksByPlate.get(plate.id) ?? []).map((link) => ({
      id: link.id,
      type: link.type,
      label: link.label,
      source_value: link.source_value,
      url: link.url,
      bank_account_type: link.bank_account_type,
      bank_name: link.bank_name,
      account_holder: link.account_holder,
      enabled: link.enabled,
      sort_order: link.sort_order
    }))
  }));
  const hasAnyPlates =
    carouselPlates.length > 0 ||
    instagramPlateItems.length > 0 ||
    facebookPlateItems.length > 0 ||
    profilePlateItems.length > 0;

  return (
    <main className="min-h-screen bg-[radial-gradient(circle_at_top_left,#EEF6FF_0%,#F8FAFC_34%,#FFFFFF_100%)] px-5 py-8 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-3xl">
        <p className="text-base font-bold tracking-tight text-brand">TaplyTap</p>
        <div className="taply-fade-up mt-8">
          <h1 className="text-4xl font-bold leading-tight tracking-tight text-ink sm:text-5xl">
            ¡Bienvenido, <span className="text-brand">{businessName}</span>!
          </h1>
          <p className="mt-4 max-w-xl text-lg leading-8 text-slateText">
            Administra tus placas de Google, Instagram, Facebook y Perfil desde un solo lugar.
          </p>
        </div>

        {hasActiveBoostLicense ? (
          <CustomerBoostOverview
            feedbackCount={feedbackCount}
            allBoostEnabled={allBoostEnabled}
          />
        ) : (
          <BoostLockedCard />
        )}

        {isProCaptureEnabled() ? <ProEntryCard /> : null}

        {carouselPlates.length > 0 ? (
          <>
            <ActivateAnotherPlate />
            <PlateCarousel
              plates={carouselPlates}
              hasActiveBoostLicense={hasActiveBoostLicense}
            />
          </>
        ) : null}

        <InstagramPlateSection plates={instagramPlateItems} />
        <FacebookPlateSection plates={facebookPlateItems} />
        <ProfilePlateSection plates={profilePlateItems} />

        {!hasAnyPlates ? <EmptyPlatesCard /> : null}

        <a
          href="https://taplytap.io"
          className="taply-fade-up mt-8 inline-flex min-h-14 w-full items-center justify-center rounded-2xl bg-brand px-5 py-3 text-center text-base font-semibold text-white shadow-[0_18px_44px_rgba(0,109,255,0.28)] transition hover:-translate-y-0.5 hover:bg-brandHover sm:w-auto sm:min-w-80"
        >
          Comprar otra placa
        </a>
      </div>
      <SupportWhatsAppBubble />
    </main>
  );
}

function ProEntryCard() {
  return (
    <Card className="taply-fade-up mt-5 overflow-hidden p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-lg font-bold text-ink">TaplyTap Pro</h3>
          <p className="mt-2 text-sm leading-6 text-slateText">Enciende tu placa y junta a tus clientes.</p>
        </div>
        <a
          href="/dashboard/pro"
          className="inline-flex min-h-11 items-center justify-center rounded-2xl bg-brand px-5 py-2.5 text-sm font-semibold text-white shadow-[0_14px_30px_rgba(0,109,255,0.22)] transition hover:bg-brandHover"
        >
          Abrir
        </a>
      </div>
    </Card>
  );
}

function EmptyPlatesCard() {
  return (
    <Card className="taply-fade-up mt-8 overflow-hidden rounded-[2rem] p-6 sm:p-8">
      <h2 className="text-2xl font-bold tracking-tight text-ink">Aún no encontramos placas.</h2>
      <p className="mt-3 max-w-xl text-sm leading-6 text-slateText">
        Verifica que la placa haya sido activada con el mismo email con el que iniciaste sesión.
      </p>
      <a
        href="https://taplytap.io"
        className="mt-6 inline-flex min-h-11 items-center justify-center rounded-2xl bg-brand px-4 py-2.5 text-sm font-semibold text-white shadow-[0_14px_30px_rgba(0,109,255,0.22)] transition hover:bg-brandHover"
      >
        Comprar una placa
      </a>
    </Card>
  );
}

function isNextRedirectError(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    "digest" in error &&
    typeof (error as { digest?: unknown }).digest === "string" &&
    (error as { digest: string }).digest.startsWith("NEXT_REDIRECT")
  );
}

function getProfileImagePublicUrl(
  supabase: ReturnType<typeof createSupabaseAdminClient>,
  profileImagePath: string | null
) {
  if (!profileImagePath) return null;

  return supabase.storage.from("profile-plate-images").getPublicUrl(profileImagePath).data.publicUrl;
}
