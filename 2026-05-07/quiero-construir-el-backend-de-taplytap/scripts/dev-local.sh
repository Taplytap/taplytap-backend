#!/usr/bin/env bash
# Levanta la app contra el Supabase LOCAL de pruebas (nunca contra producción).
# Usa su propia carpeta de compilación para convivir con otro `next dev`.
set -euo pipefail
cd "$(dirname "$0")/.."
if [ ! -f .env.test.local ]; then
  echo "Falta .env.test.local. Corre primero: npm run db:start" >&2
  exit 1
fi
set -a; . ./.env.test.local; set +a
case "$SUPABASE_TEST_URL" in
  http://127.0.0.1:*|http://localhost:*) ;;
  *) echo "SUPABASE_TEST_URL no es local; me detengo." >&2; exit 1 ;;
esac
PORT="${1:-3110}"
export NEXT_DIST_DIR=.next-local
export PRO_CAPTURE_ENABLED=true
# Mensajes solo en bitácora (nunca se llama a WhatsApp) y secreto de los trabajos, ambos solo locales.
export PRO_MESSAGING_MODE=log
export CRON_SECRET=secreto-local-de-pruebas
export WHATSAPP_APP_SECRET=secreto-webhook-local
export WHATSAPP_WEBHOOK_VERIFY_TOKEN=token-local
# Administrador local (solo pruebas): lo crea `npm run seed:local`.
export ADMIN_EMAILS=admin@prueba.local
export NEXT_PUBLIC_SITE_URL="http://localhost:${PORT}"
export NEXT_PUBLIC_SUPABASE_URL="$SUPABASE_TEST_URL"
export NEXT_PUBLIC_SUPABASE_ANON_KEY="$SUPABASE_TEST_ANON_KEY"
export SUPABASE_SERVICE_ROLE_KEY="$SUPABASE_TEST_SERVICE_ROLE_KEY"
exec npx next dev -p "$PORT"
