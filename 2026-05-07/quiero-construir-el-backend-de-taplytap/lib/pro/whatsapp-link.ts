type WhatsappLinkInput = {
  phone: string;
  businessName: string;
  goalChip: string;
  planName: string;
  hasPlate?: boolean;
};

export function buildWhatsappLink({ phone, businessName, goalChip, planName, hasPlate = true }: WhatsappLinkInput): string {
  const digits = phone.replace(/\D/g, "");
  const intent = hasPlate ? "Quiero acceso anticipado a TaplyTap Pro." : "Aún no tengo placa y quiero TaplyTap Pro.";
  const text = `Hola, soy de ${businessName}. ${intent} Objetivo: ${goalChip}. Plan: ${planName}.`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

// Enlace del panel de mensajes para pedirle un plan a TaplyTap.
export function buildPlanRequestLink({ phone, businessName }: { phone: string; businessName: string }): string {
  const digits = phone.replace(/\D/g, "");
  const text = `Hola, soy de ${businessName}. Quiero activar los mensajes de TaplyTap Pro.`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}
