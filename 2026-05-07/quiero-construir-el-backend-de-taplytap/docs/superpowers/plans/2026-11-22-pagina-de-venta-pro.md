# Página de venta de TaplyTap Pro: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Una página de venta móvil en `/pro` que se reescribe según el objetivo del dueño, muestra tres planes y registra solicitudes de acceso anticipado.

**Architecture:** Ruta nueva `app/pro` dentro del backend, con su propio layout, tipografías y tokens, aislada del resto de la app. La lógica (objetivos, planes, calculadora, validación, reglas del registro) vive en módulos puros en `lib/pro` con pruebas; la página es un componente de servidor que lee el objetivo de la URL y un cascarón de cliente que maneja la interacción. Los registros entran por `POST /api/pro/early-access` a una tabla nueva.

**Tech Stack:** Next 14 App Router, React 18, TypeScript, Tailwind 3, Supabase (cliente admin existente), framer-motion (ya instalado), `tsx --test` con `node:assert` para pruebas (sin dependencias nuevas).

**Spec:** `docs/superpowers/specs/2026-11-22-taplytap-pro-en-backend-design.md` (secciones 9.3, 9.4, 9.6, 9.7 y fase 1 de la sección 10). Maqueta aprobada: `docs/superpowers/specs/maquetas/identidad-lima-y-noche-lima.html`.

## Global Constraints

- No se publica nada, no se cambia DNS ni dominios, y no se toca la base de datos de producción. La migración de este plan solo se aplica a una base de pruebas; aplicarla en producción requiere aprobación de Isaac.
- La raíz de git es `~/Documents/Codex`; el backend vive en `2026-05-07/quiero-construir-el-backend-de-taplytap/`. Todas las rutas de este plan son relativas a esa carpeta. No tocar nada fuera de ella.
- Trabajar en la rama `pro-funnel`, en un worktree. La copia principal tiene cambios sin commit en `app/user/[code]/page.tsx` y `components/BoostRatingGate.tsx`: no tocarlos.
- Ninguna ruta, componente o estilo existente cambia de comportamiento. Lo único que se modifica fuera de `app/pro`, `components/pro`, `lib/pro` y `tests/pro` es: `package.json` (script `test`), `tailwind.config.ts` (solo agregar), `lib/types.ts` (solo agregar), `middleware.ts` (tarea 8) y `.env.example`.
- Sin dependencias nuevas de npm.
- Llaves solo en `.env.local`; la llave de servicio solo en servidor.
- Móvil primero: todo se diseña y verifica a 375 px de ancho.
- Textos en español de México, tuteo, sin emojis fuera de los mensajes de ejemplo de WhatsApp.
- La página dice "acceso anticipado". No promete fechas, ni funciones que hoy no envían, ni filtro de reseñas, ni lealtad. Boost no aparece.
- Identidad: tinta `#0A0A0A`, fondo `#FFFFFF`, acento lima `#D2FF3A`, gris `#7B7B76`; Noche lima con fondo `#120D1C`. Títulos en Cal Sans, texto en Geist. Prohibido el azul `#006DFF` en `/pro`, salvo en el dibujo de la placa física, que es azul.
- Movimiento solo con `transform` y `opacity`; curvas `cubic-bezier(.32,.72,0,1)` y `cubic-bezier(.34,1.56,.64,1)`; respetar `prefers-reduced-motion`.
- Animaciones de entrada con `IntersectionObserver` o `whileInView`, nunca con listeners de scroll.

## Review Focus

1. `?objetivo=` con un valor desconocido, vacío o repetido: la página abre con el objetivo por defecto, sin error. (Tarea 1)
2. WhatsApp escrito con espacios, guiones, `+52` o `521` al inicio: se normaliza a 10 dígitos; cualquier otra longitud da un error claro en el campo. (Tarea 3)
3. Doble toque en enviar, o reenvío del mismo número a los pocos minutos: un solo registro guardado y la misma respuesta de éxito. (Tareas 4 y 7)
4. Código de placa inexistente o mal escrito: el registro se acepta igual y nunca se revela si la placa existe ni de quién es. (Tareas 3 y 4)
5. `PRO_PLAN_PRICES` mal formado (texto, dos valores, negativos): se usan los precios por defecto. (Tarea 2)

---

### Task 1: Objetivos y corredor de pruebas

**Files:**
- Create: `lib/pro/goals.ts`
- Create: `tests/pro/goals.test.ts`
- Modify: `package.json` (agregar script `"test": "tsx --test tests/**/*.test.ts"`)

**Interfaces:**
- Produces:
  ```ts
  export type GoalId = "regresen" | "inactivos" | "dias-muertos" | "cumpleanos";
  export type Goal = { id: GoalId; chip: string; sub: string; message: string; proof: string };
  export const DEFAULT_GOAL: GoalId; // "regresen"
  export const GOALS: readonly Goal[]; // en este orden: regresen, inactivos, dias-muertos, cumpleanos
  export function parseGoal(value: string | string[] | undefined): GoalId;
  export function getGoal(id: GoalId): Goal;
  ```

Contenido exacto de `GOALS`:

| id | chip | sub | message | proof |
|---|---|---|---|---|
| `regresen` | Que regresen más | Cada cliente que toca tu placa recibe un motivo para volver. | Hola Ana 👋 Gracias por venir. Si vuelves esta semana, tu segundo café va por nuestra cuenta. | Un cliente que vuelve vale más que uno nuevo. |
| `inactivos` | Recuperar inactivos | A quien lleva 30 días sin venir le llega un mensaje. Solo. | Ana, hace un mes que no te vemos. Te guardamos un postre de cortesía hasta el domingo. | Ves cuántos clientes dejaron de venir y les escribes a todos a la vez. |
| `dias-muertos` | Llenar días muertos | Manda una promo a toda tu lista el día que más lo necesitas. | Martes de 2x1, solo hoy de 4 a 7. Enseña este mensaje en caja. | Tu lista es tuya: no dependes de que un algoritmo muestre tu publicación. |
| `cumpleanos` | Cumpleaños | Cada cumpleaños, un mensaje tuyo. Sin que hagas nada. | ¡Feliz cumpleaños, Ana! 🎂 Hoy tu rebanada de pastel va por nuestra cuenta. | Nadie celebra solo: quien cumple años llega acompañado. |

- [ ] **Step 1: Write the failing test**

```ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_GOAL, GOALS, getGoal, parseGoal } from "@/lib/pro/goals";

test("hay cuatro objetivos en orden y el primero es el default", () => {
  assert.deepEqual(GOALS.map((g) => g.id), ["regresen", "inactivos", "dias-muertos", "cumpleanos"]);
  assert.equal(DEFAULT_GOAL, "regresen");
});
test("parseGoal acepta ids válidos", () => {
  assert.equal(parseGoal("inactivos"), "inactivos");
  assert.equal(parseGoal("DIAS-MUERTOS "), "dias-muertos");
});
test("parseGoal cae al default con basura", () => {
  for (const v of [undefined, "", "lealtad", "<script>", ["x", "inactivos"]]) {
    assert.equal(parseGoal(v as never), "regresen");
  }
});
test("ningún texto promete lealtad, reseñas filtradas ni fechas", () => {
  const all = GOALS.map((g) => Object.values(g).join(" ")).join(" ").toLowerCase();
  for (const banned of ["lealtad", "reseña", "puntos", "boost"]) assert.ok(!all.includes(banned));
});
test("getGoal devuelve el objetivo pedido", () => {
  assert.equal(getGoal("cumpleanos").chip, "Cumpleaños");
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test`
Expected: FAIL, no encuentra `@/lib/pro/goals`. Si `tsx` no resuelve el alias `@/`, cambiar los imports de pruebas a rutas relativas (`../../lib/pro/goals`) en todas las tareas.

- [ ] **Step 3: Implement `lib/pro/goals.ts`** con la tabla de arriba. `parseGoal` toma solo cadenas (un arreglo cae al default), recorta espacios y pasa a minúsculas.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test` → PASS. Run: `npm run typecheck` → sin errores.

- [ ] **Step 5: Commit**

```bash
git add package.json lib/pro/goals.ts tests/pro/goals.test.ts
git commit -m "feat(pro): objetivos del funnel y corredor de pruebas"
```

---

### Task 2: Planes y calculadora

**Files:**
- Create: `lib/pro/plans.ts`, `lib/pro/calculator.ts`
- Create: `tests/pro/plans.test.ts`, `tests/pro/calculator.test.ts`
- Modify: `.env.example` (agregar `PRO_PLAN_PRICES=` con comentario `# opcional: "199,499,999"`)

**Interfaces:**
- Consumes: `GoalId` de `lib/pro/goals`.
- Produces:
  ```ts
  export type PlanId = "basico" | "intermedio" | "pro";
  export type Plan = { id: PlanId; name: string; priceMxn: number; monthlySendCap: number; tagline: string; features: string[] };
  export const DEFAULT_PRICES: readonly [number, number, number]; // [199, 499, 999]
  export function getPlans(priceOverride?: string): Plan[];
  export function recommendedPlan(goal: GoalId): PlanId;

  export const CAPTURE_RATE: number;   // 0.3
  export const RETURN_RATE: number;    // 0.1
  export const WEEKS_PER_MONTH: number; // 4.3
  export type Estimate = { contactsPerMonth: number; extraVisitsPerMonth: number; extraRevenueMxn: number };
  export function estimate(input: { customersPerWeek: number; ticketMxn: number }): Estimate;
  ```

Planes (nombre, tope, lema, características):
- `basico` · Básico · 100 · "Empieza a juntar tu lista" · Captura sin límite de clientes; Base de clientes con buscador; Mensaje de cumpleaños automático.
- `intermedio` · Intermedio · 400 · "Haz que regresen" · Todo lo del Básico; Mensaje de bienvenida; Recuperación de clientes inactivos; 1 campaña al mes.
- `pro` · Pro · 1000 · "Llena tu local cuando quieras" · Todo lo del Intermedio; 4 campañas al mes; Campañas programadas.

`recommendedPlan`: `cumpleanos` → `basico`; `regresen` e `inactivos` → `intermedio`; `dias-muertos` → `pro`.

`estimate`: `contactsPerMonth = round(customersPerWeek × 4.3 × 0.3)`, `extraVisitsPerMonth = round(contactsPerMonth × 0.1)`, `extraRevenueMxn = extraVisitsPerMonth × ticketMxn`. Entradas no finitas o negativas cuentan como 0; `customersPerWeek` se topa en 100000 y `ticketMxn` en 100000.

- [ ] **Step 1: Write the failing tests**

```ts
// tests/pro/plans.test.ts
test("precios por defecto", () => {
  assert.deepEqual(getPlans().map((p) => p.priceMxn), [199, 499, 999]);
  assert.deepEqual(getPlans().map((p) => p.monthlySendCap), [100, 400, 1000]);
});
test("override válido cambia precios", () => {
  assert.deepEqual(getPlans("149, 399,899").map((p) => p.priceMxn), [149, 399, 899]);
});
test("override mal formado cae al default", () => {
  for (const bad of ["", "abc", "199,499", "199,-1,999", "1,2,3,4", "199,499,NaN"]) {
    assert.deepEqual(getPlans(bad).map((p) => p.priceMxn), [199, 499, 999]);
  }
});
test("plan recomendado por objetivo", () => {
  assert.equal(recommendedPlan("cumpleanos"), "basico");
  assert.equal(recommendedPlan("regresen"), "intermedio");
  assert.equal(recommendedPlan("inactivos"), "intermedio");
  assert.equal(recommendedPlan("dias-muertos"), "pro");
});

// tests/pro/calculator.test.ts
test("ejemplo de referencia", () => {
  assert.deepEqual(estimate({ customersPerWeek: 300, ticketMxn: 250 }),
    { contactsPerMonth: 387, extraVisitsPerMonth: 39, extraRevenueMxn: 9750 });
});
test("entradas inválidas dan cero", () => {
  for (const v of [NaN, -5, Infinity]) {
    assert.equal(estimate({ customersPerWeek: v, ticketMxn: 200 }).extraRevenueMxn, 0);
  }
});
test("tope superior", () => {
  assert.equal(estimate({ customersPerWeek: 9e9, ticketMxn: 1 }).contactsPerMonth, 129000);
});
```

- [ ] **Step 2: Run** `npm test` → FAIL (módulos no existen).
- [ ] **Step 3: Implement** `lib/pro/plans.ts` y `lib/pro/calculator.ts`. Los precios válidos son tres enteros positivos separados por coma.
- [ ] **Step 4: Run** `npm test` y `npm run typecheck` → PASS.
- [ ] **Step 5: Commit** `feat(pro): planes y calculadora del funnel`.

---

### Task 3: Validación del registro de acceso anticipado

**Files:**
- Create: `lib/pro/early-access.ts`
- Create: `tests/pro/early-access.test.ts`

**Interfaces:**
- Consumes: `parseGoal`, `GoalId`, `PlanId`; `normalizeCode`, `isValidCode` de `lib/security`.
- Produces:
  ```ts
  export type LeadSource = "base" | "anuncio";
  export type EarlyAccessLead = {
    businessName: string; whatsapp: string; plateCode: string | null;
    goal: GoalId; plan: PlanId; source: LeadSource; utm: Record<string, string>;
  };
  export type EarlyAccessErrors = Partial<Record<"businessName" | "whatsapp" | "plan", string>>;
  export function normalizeWhatsapp(raw: string): string | null;
  export function validateEarlyAccess(input: unknown):
    | { ok: true; lead: EarlyAccessLead; honeypot: boolean }
    | { ok: false; errors: EarlyAccessErrors };
  ```

Reglas:
- Entrada esperada (JSON): `businessName`, `whatsapp`, `plateCode?`, `goal?`, `plan`, `source?`, `utm?`, `website?`.
- `businessName`: recortado, de 2 a 80 caracteres. Error: "Escribe el nombre de tu negocio."
- `whatsapp`: se quitan todos los no dígitos; si quedan 12 dígitos que empiezan con `52`, o 13 que empiezan con `521`, se quita el prefijo; deben quedar exactamente 10. Error: "Escribe tu WhatsApp a 10 dígitos."
- `plan`: uno de los tres ids. Error: "Elige un plan."
- `goal`: pasa por `parseGoal` (nunca es error).
- `plateCode`: opcional; se normaliza con `normalizeCode`; si no pasa `isValidCode` se guarda `null`. Nunca es error.
- `source`: `"base"` si es exactamente `"base"`; en cualquier otro caso `"anuncio"`.
- `utm`: solo las llaves `utm_source`, `utm_medium`, `utm_campaign`, `utm_content`, `utm_term`, con valores de texto recortados a 120 caracteres.
- `website` es el campo trampa: si llega con texto, `honeypot` es `true`.

- [ ] **Step 1: Write the failing test**

```ts
test("normaliza WhatsApp mexicano", () => {
  for (const raw of ["3312345678", "33 1234 5678", "+52 33-1234-5678", "5213312345678", "(33) 1234.5678"]) {
    assert.equal(normalizeWhatsapp(raw), "3312345678");
  }
  for (const raw of ["", "12345", "33123456789", "abcdefghij", "+1 415 555 0100 99"]) {
    assert.equal(normalizeWhatsapp(raw), null);
  }
});
test("registro válido", () => {
  const r = validateEarlyAccess({ businessName: "  Café Roma ", whatsapp: "+52 33 1234 5678", plateCode: " YT2HZP9C ",
    goal: "inactivos", plan: "intermedio", source: "base", utm: { utm_source: "meta", otra: "x" } });
  assert.ok(r.ok);
  assert.deepEqual(r.ok && r.lead, { businessName: "Café Roma", whatsapp: "3312345678", plateCode: "yt2hzp9c",
    goal: "inactivos", plan: "intermedio", source: "base", utm: { utm_source: "meta" } });
});
test("errores por campo", () => {
  const r = validateEarlyAccess({ businessName: "a", whatsapp: "123", plan: "gratis" });
  assert.ok(!r.ok);
  assert.deepEqual(!r.ok && Object.keys(r.errors).sort(), ["businessName", "plan", "whatsapp"]);
});
test("placa inválida no bloquea y objetivo desconocido cae al default", () => {
  const r = validateEarlyAccess({ businessName: "Barbería Uno", whatsapp: "3312345678", plateCode: "!!", goal: "lealtad", plan: "basico" });
  assert.ok(r.ok && r.lead.plateCode === null && r.lead.goal === "regresen" && r.lead.source === "anuncio");
});
test("no objeto y campo trampa", () => {
  assert.ok(!validateEarlyAccess(null).ok);
  const r = validateEarlyAccess({ businessName: "Bot", whatsapp: "3312345678", plan: "pro", website: "http://x" });
  assert.ok(r.ok && r.honeypot === true);
});
```

- [ ] **Step 2: Run** `npm test` → FAIL.
- [ ] **Step 3: Implement** `lib/pro/early-access.ts` según las reglas.
- [ ] **Step 4: Run** `npm test` y `npm run typecheck` → PASS.
- [ ] **Step 5: Commit** `feat(pro): validación del acceso anticipado`.

---

### Task 4: Tabla, reglas de guardado y endpoint

**Files:**
- Create: `supabase/migrations/20261122_pro_early_access.sql`
- Create: `lib/pro/early-access-handler.ts`
- Create: `app/api/pro/early-access/route.ts`
- Create: `tests/pro/early-access-handler.test.ts`
- Modify: `lib/types.ts` (agregar la tabla `pro_early_access` al tipo `Database`, siguiendo la forma de `boost_feedback`)

**Interfaces:**
- Consumes: `validateEarlyAccess`, `EarlyAccessLead`, `EarlyAccessErrors`.
- Produces:
  ```ts
  export type EarlyAccessRow = {
    business_name: string; whatsapp: string; plate_code: string | null; goal: string; plan: string;
    source: string; utm: Record<string, string>; user_agent: string | null; ip_hash: string | null;
  };
  export type EarlyAccessDeps = {
    now(): Date;
    countRecentByIp(ipHash: string, sinceIso: string): Promise<number>;
    existsRecentByWhatsapp(whatsapp: string, sinceIso: string): Promise<boolean>;
    insert(row: EarlyAccessRow): Promise<void>;
  };
  export type EarlyAccessResponse =
    | { status: 200; body: { ok: true } }
    | { status: 400; body: { ok: false; errors: EarlyAccessErrors } }
    | { status: 429; body: { ok: false; error: string } };
  export async function handleEarlyAccess(
    body: unknown, meta: { ipHash: string | null; userAgent: string | null }, deps: EarlyAccessDeps
  ): Promise<EarlyAccessResponse>;
  ```
- Endpoint: `POST /api/pro/early-access`, cuerpo JSON, respuestas idénticas a `EarlyAccessResponse`; JSON inválido → 400 con `errors: {}`; error de base de datos → 500 `{ ok: false, error: "No pudimos guardar tu registro. Intenta de nuevo." }` (sin filtrar el mensaje de la base).

Reglas de `handleEarlyAccess`, en este orden:
1. Validación falla → 400 con los errores.
2. Campo trampa lleno → 200 sin guardar.
3. Con `ipHash`, más de 5 registros de esa IP en la última hora → 429, `error: "Demasiados intentos. Prueba más tarde."`
4. Mismo WhatsApp registrado en los últimos 10 minutos → 200 sin guardar.
5. En otro caso, guarda y responde 200.

Migración (exacta):

```sql
create table if not exists public.pro_early_access (
  id uuid primary key default gen_random_uuid(),
  business_name text not null check (char_length(business_name) between 2 and 80),
  whatsapp text not null check (whatsapp ~ '^[0-9]{10}$'),
  plate_code text check (plate_code is null or plate_code ~ '^[a-z0-9_-]{4,64}$'),
  goal text not null check (goal in ('regresen', 'inactivos', 'dias-muertos', 'cumpleanos')),
  plan text not null check (plan in ('basico', 'intermedio', 'pro')),
  source text not null check (source in ('base', 'anuncio')),
  utm jsonb not null default '{}'::jsonb,
  user_agent text,
  ip_hash text,
  created_at timestamptz not null default now()
);
create index if not exists pro_early_access_created_at_idx on public.pro_early_access (created_at desc);
create index if not exists pro_early_access_whatsapp_idx on public.pro_early_access (whatsapp);
create index if not exists pro_early_access_ip_hash_idx on public.pro_early_access (ip_hash);
alter table public.pro_early_access enable row level security;
-- Sin políticas: solo el servidor, con la llave de servicio, lee y escribe.
```

- [ ] **Step 1: Write the failing test** con dependencias falsas en memoria:

```ts
function fakeDeps(over: Partial<EarlyAccessDeps> = {}) {
  const rows: EarlyAccessRow[] = [];
  const deps: EarlyAccessDeps = {
    now: () => new Date("2026-11-22T18:00:00Z"),
    countRecentByIp: async () => 0,
    existsRecentByWhatsapp: async () => false,
    insert: async (row) => { rows.push(row); },
    ...over,
  };
  return { deps, rows };
}
const good = { businessName: "Café Roma", whatsapp: "3312345678", plan: "intermedio", goal: "inactivos", source: "base" };
const meta = { ipHash: "h1", userAgent: "ua" };

test("guarda un registro válido", async () => {
  const { deps, rows } = fakeDeps();
  assert.deepEqual(await handleEarlyAccess(good, meta, deps), { status: 200, body: { ok: true } });
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0], { business_name: "Café Roma", whatsapp: "3312345678", plate_code: null, goal: "inactivos",
    plan: "intermedio", source: "base", utm: {}, user_agent: "ua", ip_hash: "h1" });
});
test("inválido responde 400 y no guarda", async () => {
  const { deps, rows } = fakeDeps();
  const r = await handleEarlyAccess({ ...good, whatsapp: "1" }, meta, deps);
  assert.equal(r.status, 400); assert.equal(rows.length, 0);
});
test("campo trampa responde 200 sin guardar", async () => {
  const { deps, rows } = fakeDeps();
  assert.equal((await handleEarlyAccess({ ...good, website: "x" }, meta, deps)).status, 200);
  assert.equal(rows.length, 0);
});
test("más de 5 por IP en una hora responde 429", async () => {
  let since = "";
  const { deps, rows } = fakeDeps({ countRecentByIp: async (_h, s) => { since = s; return 6; } });
  assert.equal((await handleEarlyAccess(good, meta, deps)).status, 429);
  assert.equal(since, "2026-11-22T17:00:00.000Z"); assert.equal(rows.length, 0);
});
test("5 por IP todavía pasa", async () => {
  const { deps, rows } = fakeDeps({ countRecentByIp: async () => 5 });
  assert.equal((await handleEarlyAccess(good, meta, deps)).status, 200); assert.equal(rows.length, 1);
});
test("mismo WhatsApp en 10 minutos no duplica", async () => {
  let since = "";
  const { deps, rows } = fakeDeps({ existsRecentByWhatsapp: async (_w, s) => { since = s; return true; } });
  assert.deepEqual(await handleEarlyAccess(good, meta, deps), { status: 200, body: { ok: true } });
  assert.equal(since, "2026-11-22T17:50:00.000Z"); assert.equal(rows.length, 0);
});
test("sin IP no consulta el límite", async () => {
  const { deps, rows } = fakeDeps({ countRecentByIp: async () => { throw new Error("no debe llamarse"); } });
  assert.equal((await handleEarlyAccess(good, { ipHash: null, userAgent: null }, deps)).status, 200);
  assert.equal(rows.length, 1);
});
```

- [ ] **Step 2: Run** `npm test` → FAIL.
- [ ] **Step 3: Implement** `lib/pro/early-access-handler.ts`.
- [ ] **Step 4: Implement** la migración, el tipo en `lib/types.ts` y `app/api/pro/early-access/route.ts`. La ruta arma `EarlyAccessDeps` con `createSupabaseAdminClient()`, obtiene IP con `getClientIp` y `hashIp` de `lib/security`, y rechaza con 403 si `getRequestOrigin(request)` es `null`. Lleva `export const runtime = "nodejs"` y `export const dynamic = "force-dynamic"`.
- [ ] **Step 5: Run** `npm test`, `npm run typecheck`, `npm run lint` → PASS.
- [ ] **Step 6: Commit** `feat(pro): tabla y endpoint de acceso anticipado`.

Nota: la prueba de punta a punta contra una base real queda pendiente hasta tener un proyecto de Supabase de pruebas. No aplicar la migración en producción.

---

### Task 5: Identidad, tipografías y portada

**Files:**
- Create: `app/pro/layout.tsx`, `app/pro/pro.css`, `app/pro/page.tsx`
- Create: `app/pro/fonts/CalSans-Regular.woff2`, `app/pro/fonts/Geist-Variable.woff2`
- Create: `components/pro/ProNav.tsx`, `components/pro/PlateStage.tsx`, `components/pro/PowerSwitch.tsx`
- Modify: `tailwind.config.ts` (solo agregar bajo `theme.extend`)

**Interfaces:**
- Consumes: `parseGoal`, `getGoal`, `Goal`.
- Produces:
  ```tsx
  // components/pro/PowerSwitch.tsx ("use client")
  export function PowerSwitch(props: { on: boolean; onChange(next: boolean): void }): JSX.Element;
  // components/pro/PlateStage.tsx ("use client")
  export function PlateStage(props: { on: boolean; message: string; businessLabel?: string }): JSX.Element;
  // components/pro/ProNav.tsx
  export function ProNav(): JSX.Element; // píldora flotante: marca "TaplyTap" y enlace "Entrar" a /login
  ```
- Clases de Tailwind nuevas: colores `tinta`, `papel`, `lima`, `humo`, `noche`; familias `font-display` y `font-texto`; curvas `ease-suave` y `ease-rebote`.

Tokens en `app/pro/pro.css`, bajo el selector `.tt-pro` (ningún estilo global):

```css
.tt-pro { --tt-tinta:#0A0A0A; --tt-papel:#FFFFFF; --tt-lima:#D2FF3A; --tt-humo:#7B7B76; --tt-noche:#120D1C;
  --tt-pelo:rgba(0,0,0,.07); --tt-cascara:rgba(0,0,0,.045); --tt-apagado:#E3E3DF; --tt-brillo:rgba(205,255,40,.6);
  --tt-placa:#0B5FE8; --tt-suave:cubic-bezier(.32,.72,0,1); --tt-rebote:cubic-bezier(.34,1.56,.64,1); }
.tt-pro[data-tema="noche"] { --tt-papel:#120D1C; --tt-tinta:#F6F1FF; --tt-humo:#A99FBE; --tt-pelo:rgba(255,255,255,.12);
  --tt-cascara:rgba(255,255,255,.07); --tt-apagado:#2C2440; --tt-brillo:rgba(205,255,40,.4); }
```

Tipografías: `next/font/local` en `app/pro/layout.tsx`, expuestas como variables `--font-display` (Cal Sans) y `--font-texto` (Geist). Los archivos se descargan de sus repositorios oficiales (`calcom/font` y `vercel/geist-font`, ambos con licencia SIL OFL). La descarga necesita el visto bueno de Isaac en el momento de ejecutar.

Portada (`app/pro/page.tsx`, componente de servidor): lee `searchParams.objetivo` con `parseGoal`. Contenido exacto:
- Etiqueta: `PARA QUIEN YA TIENE PLACA`
- Título: `Tu placa ya está en el mostrador. Enciéndela.` con "Enciéndela." resaltada con fondo lima.
- Subtítulo: el `sub` del objetivo activo.
- Escenario: placa azul inclinada con el texto "TaplyTap", el ícono de NFC y un foco; al lado, la tarjeta de mensaje de WhatsApp con encabezado `Tu negocio · ahora` y el `message` del objetivo.
- Interruptor con estados: `Encendida` / `Junta clientes y les escribe`, y `Apagada` / `Solo manda a Google`.
- `metadata`: título `TaplyTap Pro: enciende tu placa`, descripción `Tu placa junta a tus clientes y les vuelve a escribir por WhatsApp.`, `lang` español.

- [ ] **Step 1:** Descargar las dos tipografías a `app/pro/fonts/` (con aprobación) y verificar que cada archivo pesa más de 10 KB.
- [ ] **Step 2:** Agregar tokens, extensión de Tailwind, layout y los tres componentes. Tarjetas con doble borde (cáscara con `--tt-cascara` y `--tt-pelo`, núcleo con radio menor concéntrico), botón del interruptor con la perilla animada con `--tt-rebote`, y la tarjeta de mensaje que aparece con desvanecido y sube 18 px al encender.
- [ ] **Step 3: Verificar a la vista.** Run: `npm run dev`. Abrir `http://localhost:3000/pro` a 375×812. Esperado: sin desplazamiento horizontal; título en Cal Sans; al tocar el interruptor la placa pierde el brillo y el mensaje se oculta; con `?objetivo=cumpleanos` cambian subtítulo y mensaje; con `?objetivo=basura` se ve el objetivo por defecto.
- [ ] **Step 4: Verificar regresión.** Abrir `/login`: idéntico a antes (mismo fondo y tipografía). Run: `npm run typecheck && npm run lint && npm run build` → sin errores.
- [ ] **Step 5: Commit** `feat(pro): identidad Lima y portada del funnel`.

---

### Task 6: Selector de objetivo y secciones

**Files:**
- Create: `components/pro/ProExperience.tsx` (cascarón de cliente con el estado), `components/pro/GoalPicker.tsx`, `components/pro/HowItWorks.tsx`, `components/pro/Calculator.tsx`, `components/pro/PlanCards.tsx`, `components/pro/Reveal.tsx`
- Modify: `app/pro/page.tsx` (renderiza `ProExperience`)

**Interfaces:**
- Consumes: `GOALS`, `getGoal`, `GoalId`, `getPlans`, `Plan`, `PlanId`, `recommendedPlan`, `estimate`, `PowerSwitch`, `PlateStage`.
- Produces:
  ```tsx
  export function ProExperience(props: { initialGoal: GoalId; plans: Plan[]; plateCode: string | null; source: "base" | "anuncio"; utm: Record<string, string> }): JSX.Element;
  export function GoalPicker(props: { value: GoalId; onChange(next: GoalId): void }): JSX.Element;
  export function PlanCards(props: { plans: Plan[]; recommended: PlanId; selected: PlanId; onSelect(id: PlanId): void }): JSX.Element;
  export function Calculator(): JSX.Element;
  export function Reveal(props: { children: React.ReactNode; delayMs?: number }): JSX.Element; // aparición con IntersectionObserver
  ```
- `app/pro/page.tsx` calcula en servidor: `plans = getPlans(process.env.PRO_PLAN_PRICES)`, `plateCode` desde `searchParams.placa` (normalizado y validado, o `null`), `source = plateCode || searchParams.origen === "base" ? "base" : "anuncio"`, y `utm` con las cinco llaves permitidas.

Comportamiento:
- Elegir un objetivo cambia subtítulo, mensaje, frase de prueba y plan recomendado, y actualiza la URL con `history.replaceState` a `?objetivo=<id>` conservando los demás parámetros. No recarga ni salta el scroll.
- El selector es una fila con desplazamiento horizontal; el objetivo activo va en tinta sobre papel invertido.
- Si el interruptor está apagado, el selector y la demostración se atenúan y no responden.
- "Cómo funciona", tres pasos: `1. Tu cliente toca la placa` · `2. Deja su WhatsApp y recibe su beneficio` · `3. Tú le vuelves a escribir, en automático`.
- Calculadora: dos campos numéricos, `Clientes por semana` (inicial 300) y `Ticket promedio` (inicial 250). Resultado: `Hasta $9,750 más al mes`, con la línea `387 contactos nuevos al mes · 39 visitas de regreso`. Debajo, en gris: `Estimación: 3 de cada 10 clientes se registran y 1 de cada 10 regresa por un mensaje. Tu resultado puede variar.`
- Planes: tres tarjetas apiladas. Cada una muestra nombre, lema, precio `$199 al mes`, y sus características. La recomendada lleva la etiqueta `Recomendado para tu objetivo`. Tocar una la selecciona. Debajo: `Precios de acceso anticipado. Cada plan tiene un tope mensual de envíos.`
- Entrada para quien no tiene placa: enlace de texto `¿Aún no tienes placa? Consíguela aquí` a `https://taplytap.io`.

- [ ] **Step 1:** Implementar los componentes y conectar `ProExperience`.
- [ ] **Step 2: Verificar a la vista** a 375×812 en `http://localhost:3000/pro?placa=yt2hzp9c&utm_source=meta`. Esperado: tocar cada uno de los cuatro objetivos cambia subtítulo, mensaje, frase y tarjeta recomendada; la URL queda `?placa=yt2hzp9c&utm_source=meta&objetivo=<id>`; cambiar los campos de la calculadora actualiza las cifras; sin desplazamiento horizontal; con "reducir movimiento" activado no hay animaciones.
- [ ] **Step 3:** Run: `npm run typecheck && npm run lint && npm run build` → sin errores.
- [ ] **Step 4: Commit** `feat(pro): selector de objetivo, calculadora y planes`.

---

### Task 7: Formulario de acceso anticipado

**Files:**
- Create: `components/pro/EarlyAccessForm.tsx`, `lib/pro/whatsapp-link.ts`, `tests/pro/whatsapp-link.test.ts`
- Modify: `components/pro/ProExperience.tsx`, `.env.example` (agregar `NEXT_PUBLIC_PRO_WHATSAPP=523327940448`)

**Interfaces:**
- Consumes: `POST /api/pro/early-access`, `EarlyAccessErrors`, `GoalId`, `PlanId`, `getGoal`, `Plan`.
- Produces:
  ```ts
  export function buildWhatsappLink(input: { phone: string; businessName: string; goalChip: string; planName: string }): string;
  ```
  ```tsx
  export function EarlyAccessForm(props: { goal: GoalId; plan: PlanId; plans: Plan[]; plateCode: string | null; source: "base" | "anuncio"; utm: Record<string, string> }): JSX.Element;
  ```

Comportamiento:
- Botón fijo abajo en la página: `Quiero acceso anticipado`, píldora en tinta con el círculo de la flecha anidado. Al tocarlo lleva al formulario.
- Campos: `Nombre de tu negocio`, `Tu WhatsApp` (teclado numérico), `Código de tu placa (opcional)` con ayuda `Está en el enlace de tu placa. Si no lo tienes, déjalo vacío.` y prellenado con `plateCode`. Un campo `website` oculto a la vista y a lectores de pantalla (campo trampa).
- Resumen visible encima del botón de envío: `Objetivo: <chip> · Plan: <nombre>`.
- Todos los campos de texto llevan color de texto explícito (tinta).
- Al enviar: el botón se deshabilita y dice `Enviando…`. Con 400 se muestran los errores bajo cada campo. Con 429 o 500 se muestra el `error` de la respuesta. Con 200 aparece el estado de éxito.
- Estado de éxito: título `Listo, estás en la lista.`, texto `Te escribimos por WhatsApp para encender tu placa.`, y botón `Escribirnos ahora` que abre el enlace de `buildWhatsappLink`.
- `buildWhatsappLink` devuelve `https://wa.me/<phone>?text=<texto codificado>` con el texto exacto: `Hola, soy de <businessName>. Quiero acceso anticipado a TaplyTap Pro. Objetivo: <goalChip>. Plan: <planName>.`
- Aviso bajo el botón: `Acceso anticipado: te avisamos cuando tu placa pueda encenderse. Sin cobros hoy.`

- [ ] **Step 1: Write the failing test**

```ts
test("arma el enlace de WhatsApp", () => {
  const url = buildWhatsappLink({ phone: "523327940448", businessName: "Café Roma & Co", goalChip: "Recuperar inactivos", planName: "Intermedio" });
  assert.ok(url.startsWith("https://wa.me/523327940448?text="));
  assert.equal(decodeURIComponent(url.split("text=")[1]),
    "Hola, soy de Café Roma & Co. Quiero acceso anticipado a TaplyTap Pro. Objetivo: Recuperar inactivos. Plan: Intermedio.");
});
test("limpia el teléfono", () => {
  assert.ok(buildWhatsappLink({ phone: "+52 33 2794 0448", businessName: "X", goalChip: "Y", planName: "Z" }).startsWith("https://wa.me/523327940448?"));
});
```

- [ ] **Step 2: Run** `npm test` → FAIL.
- [ ] **Step 3: Implement** `lib/pro/whatsapp-link.ts` y `EarlyAccessForm`; conectarlo en `ProExperience`.
- [ ] **Step 4: Run** `npm test` → PASS.
- [ ] **Step 5: Verificar a la vista** a 375×812, con el endpoint respondiendo desde una base de pruebas o, si aún no existe, simulando las respuestas en el navegador: enviar vacío muestra tres errores; un WhatsApp con `+52` se acepta; doble toque no envía dos veces; el éxito muestra el botón de WhatsApp con el texto correcto; el teclado del teléfono no tapa el botón de envío.
- [ ] **Step 6:** Run: `npm run typecheck && npm run lint && npm run build` → sin errores.
- [ ] **Step 7: Commit** `feat(pro): formulario de acceso anticipado`.

---

### Task 8: Dominio, medición y cierre

**Files:**
- Create: `lib/pro/host.ts`, `tests/pro/host.test.ts`, `components/pro/MetaPixel.tsx`
- Modify: `middleware.ts`, `app/pro/layout.tsx`, `components/pro/EarlyAccessForm.tsx`, `.env.example` (agregar `NEXT_PUBLIC_META_PIXEL_ID=`)

**Interfaces:**
- Produces:
  ```ts
  export function isProHost(host: string | null): boolean; // true solo para "pro.taplytap.io" y "pro.localhost:3000"
  export function proRewritePath(host: string | null, pathname: string): string | null; // "/pro" cuando isProHost y pathname === "/"; si no, null
  ```
- `middleware.ts`: si `proRewritePath` devuelve una ruta, responde con `NextResponse.rewrite` a esa ruta conservando la cadena de consulta; en cualquier otro caso se comporta exactamente como hoy.
- `MetaPixel`: solo se monta si existe `NEXT_PUBLIC_META_PIXEL_ID`. Dispara `PageView` al cargar y `Lead` cuando el formulario responde 200. Sin la variable, no se carga ningún script.

- [ ] **Step 1: Write the failing test**

```ts
test("reconoce el dominio de Pro", () => {
  assert.equal(isProHost("pro.taplytap.io"), true);
  assert.equal(isProHost("PRO.taplytap.io"), true);
  assert.equal(isProHost("pro.localhost:3000"), true);
  for (const h of ["app.taplytap.io", "taplytap.io", "pro.taplytap.io.evil.com", "", null]) assert.equal(isProHost(h), false);
});
test("solo reescribe la raíz del dominio de Pro", () => {
  assert.equal(proRewritePath("pro.taplytap.io", "/"), "/pro");
  assert.equal(proRewritePath("pro.taplytap.io", "/login"), null);
  assert.equal(proRewritePath("app.taplytap.io", "/"), null);
});
```

- [ ] **Step 2: Run** `npm test` → FAIL.
- [ ] **Step 3: Implement** `lib/pro/host.ts`, el cambio de `middleware.ts` y `MetaPixel`.
- [ ] **Step 4: Run** `npm test` → PASS.
- [ ] **Step 5: Verificar regresión completa.** Con `npm run dev`: `http://localhost:3000/` sigue redirigiendo a `/login`; `http://pro.localhost:3000/` muestra la página de venta; `http://localhost:3000/user/noexiste` muestra "Placa no encontrada" como hoy; `/login` y `/dashboard` se comportan igual. Run: `npm run typecheck && npm run lint && npm run build` → sin errores.
- [ ] **Step 6: Revisión final en teléfono** a 375×812 de toda la página en Lima: sin desplazamiento horizontal, sin texto cortado, contraste legible del texto sobre lima, botón fijo que no tapa contenido al final.
- [ ] **Step 7: Commit** `feat(pro): dominio pro, medición y cierre del funnel`.

Fuera de este plan y pendiente de aprobación de Isaac: aplicar la migración en producción, apuntar `pro.taplytap.io` a este proyecto en Vercel (hoy apunta al proyecto `taplytap-pro`), y publicar.
