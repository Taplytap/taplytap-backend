#!/usr/bin/env bash
# Base de datos LOCAL (Supabase en Docker) para las pruebas de base.
#
# Uso:  scripts/db-local.sh start   -> arranca (si hace falta), aplica todo, escribe .env.test.local
#       scripts/db-local.sh reset   -> borra y reconstruye el esquema `public`, reaplica todo
#
# Orden de aplicación (determinista, lo hacemos nosotros con psql y NO el CLI):
#   1. supabase/schema.sql          (línea base, hecha a mano, no se edita)
#   2. supabase/migrations/*.sql    (en orden de nombre)
# Por qué no lo hace el CLI: `supabase start/reset` solo aplica la carpeta migrations
# (sin la línea base) y exige nombres con versión larga; los nuestros son YYYYMMDD_nombre.sql.
# Por eso config.toml trae [db.migrations] enabled = false y [db.seed] enabled = false.
#
# Aislamiento: project_id = taplytap-backend (contenedores *_taplytap-backend) y puertos 553xx,
# para convivir con otros proyectos de Supabase locales. Este script solo toca esos contenedores.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

SUPABASE="${SUPABASE_BIN:-/Users/isaaclopez/taplytap-pro/node_modules/.bin/supabase}"
DB_CONTAINER="supabase_db_taplytap-backend"
ENV_FILE=".env.test.local"
# Servicios que no necesitamos (la base, auth, rest, kong y storage sí).
EXCLUDE="analytics,edge-runtime,functions,imgproxy,inbucket,meta,realtime,studio,vector"

psql_db() {
  docker exec -i "$DB_CONTAINER" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q "$@"
}

is_running() {
  [ "$(docker inspect -f '{{.State.Running}}' "$DB_CONTAINER" 2>/dev/null || echo false)" = "true" ]
}

start_stack() {
  if is_running; then
    echo "Supabase local (taplytap-backend) ya está corriendo."
  else
    echo "Arrancando Supabase local (taplytap-backend)..."
    "$SUPABASE" start -x "$EXCLUDE"
  fi
}

reset_schema() {
  echo "Reconstruyendo esquema public..."
  psql_db <<'SQL'
drop schema if exists public cascade;
delete from auth.users;
create schema public;
grant usage on schema public to postgres, anon, authenticated, service_role;
grant all on schema public to postgres, service_role;
alter default privileges for role postgres in schema public grant all on tables to postgres, anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on functions to postgres, anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on sequences to postgres, anon, authenticated, service_role;
-- Fuera de public la línea base solo hace upsert del bucket y recrea su política
-- (drop policy if exists), así que es idempotente. Storage prohíbe borrar sus tablas con SQL.
SQL
}

apply_all() {
  echo "Aplicando supabase/schema.sql..."
  psql_db < supabase/schema.sql
  local f
  for f in $(ls supabase/migrations/*.sql | sort); do
    echo "Aplicando $f..."
    psql_db < "$f"
  done
  # PostgREST cachea el esquema: avisarle.
  psql_db -c "notify pgrst, 'reload schema';"
}

write_env() {
  local json
  json="$("$SUPABASE" status -o json 2>/dev/null)"
  JSON="$json" ENV_FILE="$ENV_FILE" node -e '
    const s = JSON.parse(process.env.JSON);
    const pick = (...ks) => ks.map((k) => s[k]).find(Boolean);
    const url = pick("API_URL");
    const anon = pick("ANON_KEY", "PUBLISHABLE_KEY");
    const service = pick("SERVICE_ROLE_KEY", "SECRET_KEY");
    if (!url || !anon || !service) { console.error("No pude leer URL/llaves de supabase status"); process.exit(1); }
    require("fs").writeFileSync(
      process.env.ENV_FILE,
      `SUPABASE_TEST_URL=${url}\nSUPABASE_TEST_ANON_KEY=${anon}\nSUPABASE_TEST_SERVICE_ROLE_KEY=${service}\n`,
      { mode: 0o600 },
    );
  '
  echo "Escribí $ENV_FILE (ignorado por git)."
}

wait_for_api() {
  local i url
  url="$(sed -n 's/^SUPABASE_TEST_URL=//p' "$ENV_FILE")"
  for i in $(seq 1 30); do
    if curl -fsS -o /dev/null "$url/rest/v1/" -H "apikey: $(sed -n 's/^SUPABASE_TEST_ANON_KEY=//p' "$ENV_FILE")" 2>/dev/null; then return 0; fi
    sleep 1
  done
  echo "PostgREST no respondió a tiempo" >&2
  return 1
}

case "${1:-start}" in
  start|reset)
    start_stack
    reset_schema
    apply_all
    write_env
    wait_for_api
    echo "Listo."
    ;;
  *)
    echo "Uso: $0 [start|reset]" >&2
    exit 2
    ;;
esac
