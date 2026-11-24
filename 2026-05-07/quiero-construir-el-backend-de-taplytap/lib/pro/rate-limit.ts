// Limitador de ventana deslizante en memoria, por proceso.
//
// Es de mejor esfuerzo: en serverless cada instancia tiene su propio contador, así que el
// límite real puede ser mayor que `limit` cuando hay varias instancias. Un limitador duradero
// (compartido entre instancias) queda para una tarea posterior. No hay columna de IP en
// `contacts`, por eso no se puede contar en la base como hace /api/pro/early-access.

const hits = new Map<string, number[]>();
const MAX_KEYS = 5000;

// Devuelve true si la petición está permitida (y la cuenta); false si excede el límite.
export function checkRateLimit(key: string, limit: number, windowMs: number, now: number = Date.now()): boolean {
  const cutoff = now - windowMs;
  const recent = (hits.get(key) ?? []).filter((t) => t > cutoff);

  if (recent.length >= limit) {
    hits.set(key, recent);
    return false;
  }

  recent.push(now);
  hits.set(key, recent);

  if (hits.size > MAX_KEYS) {
    hits.forEach((times, k) => {
      if (times.every((t) => t <= cutoff)) hits.delete(k);
    });
  }
  return true;
}

export function resetRateLimits(): void {
  hits.clear();
}
