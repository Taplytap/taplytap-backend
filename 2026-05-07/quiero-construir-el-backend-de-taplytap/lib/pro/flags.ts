// Interruptor global de "encender la placa". Apagado por defecto: el código puede publicarse
// antes de aplicar la migración y Pro se abre a propósito con PRO_CAPTURE_ENABLED=true.
export function isProCaptureEnabled(): boolean {
  return process.env.PRO_CAPTURE_ENABLED === "true";
}
