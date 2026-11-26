// Códigos de Postgres y de PostgREST que significan "esto todavía no existe en la base":
// 42P01 tabla, 42883 función, 42703 columna (Postgres); PGRST202 función, PGRST205 tabla,
// PGRST204 columna (PostgREST, que responde así cuando su caché de esquema no conoce el objeto).
const MISSING_SCHEMA_CODES = new Set(["42P01", "42883", "42703", "PGRST202", "PGRST205", "PGRST204"]);

// Verdadero si el error indica que faltan tablas, funciones o columnas (migraciones sin aplicar).
// Acepta el error de supabase-js o cualquier objeto/Error con la propiedad `code`.
export function isMissingSchemaError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" && MISSING_SCHEMA_CODES.has(code);
}
