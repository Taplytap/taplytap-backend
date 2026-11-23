type WhatsappLinkInput = {
  phone: string;
  businessName: string;
  goalChip: string;
  planName: string;
};

export function buildWhatsappLink({ phone, businessName, goalChip, planName }: WhatsappLinkInput): string {
  const digits = phone.replace(/\D/g, "");
  const text = `Hola, soy de ${businessName}. Quiero acceso anticipado a TaplyTap Pro. Objetivo: ${goalChip}. Plan: ${planName}.`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}
