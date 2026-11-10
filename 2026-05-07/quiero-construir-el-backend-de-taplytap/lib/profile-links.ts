export const profileLinkTypes = [
  "instagram",
  "whatsapp",
  "bank_transfer",
  "facebook",
  "google_reviews",
  "doctoralia",
  "tiktok",
  "website"
] as const;

export type ProfileLinkType = (typeof profileLinkTypes)[number];
export type BankTransferAccountType = "card" | "clabe";

export type ProfileLinkInput = {
  type: ProfileLinkType;
  value: string;
  enabled: boolean;
  sort_order: number;
  bank_account_type?: BankTransferAccountType;
  bank_name?: string;
  account_holder?: string;
};

export type NormalizedProfileLink = {
  type: ProfileLinkType;
  label: string;
  source_value: string;
  url: string | null;
  enabled: boolean;
  sort_order: number;
  bank_account_type: BankTransferAccountType | null;
  bank_name: string | null;
  account_holder: string | null;
};

export const profileLinkLabels: Record<ProfileLinkType, string> = {
  instagram: "Instagram",
  whatsapp: "WhatsApp",
  bank_transfer: "Transferencia",
  facebook: "Facebook",
  google_reviews: "Déjanos una reseña",
  doctoralia: "Doctoralia",
  tiktok: "TikTok",
  website: "Sitio web"
};

const allowedHosts: Record<Exclude<ProfileLinkType, "whatsapp" | "google_reviews" | "bank_transfer">, Set<string>> = {
  instagram: new Set(["instagram.com", "www.instagram.com"]),
  facebook: new Set(["facebook.com", "www.facebook.com", "m.facebook.com", "fb.com"]),
  doctoralia: new Set(["doctoralia.com", "www.doctoralia.com", "doctoralia.com.mx", "www.doctoralia.com.mx"]),
  tiktok: new Set(["tiktok.com", "www.tiktok.com", "m.tiktok.com", "vm.tiktok.com"]),
  website: new Set()
};

export function normalizeProfileLinks(inputs: ProfileLinkInput[]) {
  const links: NormalizedProfileLink[] = [];
  const errors: Record<string, string> = {};

  for (const input of inputs) {
    const rawValue = input.value.trim();

    if (!rawValue) continue;

    const normalized = normalizeProfileLink(input);

    if (!normalized.ok) {
      errors[input.type] = normalized.error;
      continue;
    }

    links.push(normalized.link);
  }

  return {
    links: links.sort((first, second) => first.sort_order - second.sort_order),
    errors
  };
}

export function getProfileLinkLabel(type: ProfileLinkType) {
  return profileLinkLabels[type];
}

export function normalizeProfilePlaceId(value: string) {
  const trimmed = value.trim();

  if (!trimmed) return "";

  try {
    const url = new URL(trimmed);
    const placeId = url.searchParams.get("placeid");

    if (placeId) {
      return placeId.replace(/\s/g, "");
    }
  } catch {
    // Plain Place IDs are supported.
  }

  const match = trimmed.match(/[?&]placeid=([^&\s]+)/i);

  if (match?.[1]) {
    return decodeURIComponent(match[1]).replace(/\s/g, "");
  }

  return trimmed.replace(/\s/g, "");
}

export function createProfileGoogleReviewUrl(placeId: string) {
  return `https://search.google.com/local/writereview?placeid=${encodeURIComponent(placeId)}`;
}

function normalizeProfileLink(input: ProfileLinkInput) {
  const enabled = Boolean(input.enabled);
  const sortOrder = Number.isInteger(input.sort_order) ? input.sort_order : 0;

  if (input.type === "whatsapp") {
    const digits = input.value.replace(/\D/g, "");

    if (digits.length < 10 || digits.length > 15) {
      return { ok: false as const, error: "Ingresa un WhatsApp válido de 10 a 15 dígitos." };
    }

    return {
      ok: true as const,
      link: {
        type: input.type,
        label: profileLinkLabels[input.type],
        source_value: digits,
        url: `https://wa.me/${digits}`,
        enabled,
        sort_order: sortOrder,
        bank_account_type: null,
        bank_name: null,
        account_holder: null
      }
    };
  }

  if (input.type === "bank_transfer") {
    const accountType = input.bank_account_type;
    const accountNumber = input.value.replace(/\D/g, "");
    const bankName = String(input.bank_name ?? "").trim();
    const accountHolder = String(input.account_holder ?? "").trim();

    if (accountType !== "card" && accountType !== "clabe") {
      return { ok: false as const, error: "Selecciona si compartirás una tarjeta o una CLABE." };
    }

    const expectedLength = accountType === "clabe" ? 18 : 16;
    if (accountNumber.length !== expectedLength) {
      return {
        ok: false as const,
        error: accountType === "clabe" ? "La CLABE debe tener 18 dígitos." : "La tarjeta debe tener 16 dígitos."
      };
    }

    if (!bankName || bankName.length > 80) {
      return { ok: false as const, error: "Ingresa el nombre del banco." };
    }

    if (!accountHolder || accountHolder.length > 120) {
      return { ok: false as const, error: "Ingresa el nombre del beneficiario." };
    }

    return {
      ok: true as const,
      link: {
        type: input.type,
        label: profileLinkLabels[input.type],
        source_value: accountNumber,
        url: null,
        enabled,
        sort_order: sortOrder,
        bank_account_type: accountType,
        bank_name: bankName,
        account_holder: accountHolder
      }
    };
  }

  if (input.type === "google_reviews") {
    const placeId = normalizeProfilePlaceId(input.value);

    if (!placeId) {
      return { ok: false as const, error: "Ingresa el Place ID de Google Maps." };
    }

    if (placeId.length > 220) {
      return { ok: false as const, error: "El Place ID es demasiado largo." };
    }

    return {
      ok: true as const,
      link: {
        type: input.type,
        label: profileLinkLabels[input.type],
        source_value: placeId,
        url: createProfileGoogleReviewUrl(placeId),
        enabled,
        sort_order: sortOrder,
        bank_account_type: null,
        bank_name: null,
        account_holder: null
      }
    };
  }

  return normalizeUrlLink(input.type, input.value, enabled, sortOrder);
}

function normalizeUrlLink(
  type: Exclude<ProfileLinkType, "whatsapp" | "google_reviews" | "bank_transfer">,
  value: string,
  enabled: boolean,
  sortOrder: number
) {
  try {
    const url = new URL(value.trim());
    const hostname = url.hostname.toLowerCase();

    if (url.protocol !== "https:") {
      return { ok: false as const, error: "El enlace debe empezar con https://." };
    }

    if (type !== "website" && !allowedHosts[type].has(hostname)) {
      return { ok: false as const, error: `Ingresa un enlace válido para ${profileLinkLabels[type]}.` };
    }

    return {
      ok: true as const,
      link: {
        type,
        label: profileLinkLabels[type],
        source_value: url.toString(),
        url: url.toString(),
        enabled,
        sort_order: sortOrder,
        bank_account_type: null,
        bank_name: null,
        account_holder: null
      }
    };
  } catch {
    return { ok: false as const, error: "Ingresa una URL válida." };
  }
}
