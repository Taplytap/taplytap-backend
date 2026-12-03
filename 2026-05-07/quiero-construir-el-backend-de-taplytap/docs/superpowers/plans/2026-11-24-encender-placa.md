# Encender la placa: plan de implementación (fases 2 y 3 del diseño)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que un dueño pueda encender una placa desde su panel para que capture contactos, entregue beneficios y le muestre su base de clientes, sin tocar la placa ni crear otra cuenta.

**Architecture:** Módulo nuevo dentro del backend. Los datos nuevos van en una migración versionada y en funciones SQL que hacen cada operación crítica en un solo paso. La lógica vive en módulos puros en `lib/pro` con pruebas; las rutas son delgadas. `/user/[code]` gana una sola bifurcación: si la placa está en modo captura muestra la página nueva; si no, se comporta exactamente como hoy.

**Tech Stack:** Next 14 App Router, React 18, TypeScript, Tailwind 3, Supabase. Base de pruebas: Supabase local en Docker. Pruebas con `tsx --test`. Sin dependencias nuevas de npm en el proyecto.

**Spec:** `docs/superpowers/specs/2026-11-22-taplytap-pro-en-backend-design.md` (secciones 5, 6, 9.1, 9.2, 9.4, 9.7, 9.8 y fases 2 y 3 de la sección 10).

## Global Constraints

- No se publica nada, no se cambian dominios y no se toca la base de datos de producción. Todo se prueba contra Supabase local en Docker.
- Rama `pro-encender`, creada desde `pro-funnel`, en el mismo worktree. Todas las rutas son relativas a la carpeta del backend dentro del worktree.
- La copia principal del repositorio tiene cambios sin commit en `app/user/[code]/page.tsx` y `components/BoostRatingGate.tsx`. Este plan modifica `app/user/[code]/page.tsx` en la rama: el cambio debe ser una bifurcación mínima al inicio del flujo activo, para que la fusión posterior sea sencilla.
- Una placa en modo `review` se comporta byte por byte como hoy: mismo registro de escaneo, mismo filtro de Boost, misma redirección.
- Ningún valor de beneficio (clave de WiFi, cupón, enlace) sale del servidor antes de que el contacto se registre.
- Ningún contacto se guarda sin consentimiento explícito (`opt_in = true`); se guarda la fecha del consentimiento.
- El dueño se identifica por `auth.users.id`, nunca por correo.
- Operaciones críticas en una función SQL (una transacción): encender o apagar, registrar contacto, registrar visita.
- RLS activo en todas las tablas nuevas, con la misma política de "denegar acceso público" que usa el esquema actual; solo el servidor, con la llave de servicio, lee y escribe, y cada ruta verifica que la placa o el negocio pertenezcan al usuario.
- Nada de métricas ni escrituras extra en el camino crítico del toque más allá de las que ya existen.
- Un solo listado de giros: `restaurante`, `barberia`, `salon-spa`, `gimnasio`, `clinica`, `otro`.
- Reseñas sin filtro: al volver después de 2 horas se invita a todos a dejar reseña en Google con el mismo botón, sin importar la calificación. El comentario privado es opcional y adicional. No se construye ni se menciona ningún filtro.
- Identidad Lima de la fase 1 (`.tt-pro`, tokens, Cal Sans y Geist) en toda pantalla nueva. Móvil primero, 375 px. Textos en español de México, tuteo, sin emojis en la interfaz. Todo campo de texto con color de texto explícito.
- Sin WhatsApp automático, sin cobros, sin planes: eso es la fase 4.
- Sin dependencias nuevas de npm. El CLI de Supabase se usa desde `~/taplytap-pro/node_modules/.bin/supabase` solo como herramienta local.

## Review Focus

1. Dos registros simultáneos del mismo WhatsApp en la misma placa: queda un solo contacto. (Tarea 1)
2. Un dueño intenta encender, leer contactos o editar beneficios de una placa o negocio que no es suyo: 404, sin revelar que existe. (Tareas 3 y 7)
3. Placa apagada a mitad de una visita: el registro falla con un mensaje claro y el siguiente toque va a Google. (Tareas 1 y 4)
4. Alguien llama a los puntos públicos con un código de placa ajeno o inventado, o repite la visita en bucle: no se filtran beneficios ni datos de contactos, y las visitas no se inflan más de una vez por hora por contacto. (Tareas 1 y 4)
5. Cumpleaños con fecha imposible o futura, correo mal escrito, nombre de un solo emoji: error claro en el campo, nunca un error 500. (Tarea 2)

---

### Task 1: Base local, línea base del esquema y datos nuevos

**Files:**
- Create: `supabase/config.toml` (generado por `supabase init`), `supabase/migrations/20261124_pro_capture.sql`, `scripts/db-local.sh`, `tests/db/pro-capture.db.test.ts`, `.env.test.example`
- Modify: `lib/types.ts` (solo agregar), `package.json` (scripts `db:start`, `db:reset`, `test:db`), `.gitignore` (agregar `.env.test.local`, `supabase/.temp`, `supabase/.branches`)

**Interfaces (SQL que producen las tareas siguientes):**

Tablas nuevas:
- `businesses`: `id uuid pk`, `owner_user_id uuid not null unique references auth.users(id) on delete cascade`, `name text not null` (2 a 80 caracteres), `giro text not null default 'otro'` (uno de los seis), `google_review_url text` (https), `created_at`, `updated_at`.
- `qr_codes` gana: `business_id uuid references businesses(id) on delete set null`, `mode text not null default 'review' check (mode in ('review','capture'))`.
- `benefits`: `id uuid pk`, `business_id uuid not null references businesses on delete cascade`, `kind text not null check in ('wifi','menu','cupon','otro')`, `title text not null` (1 a 60), `value text not null` (1 a 500), `is_active boolean not null default true`, `sort_order int not null default 0`, `created_at`, `updated_at`. Máximo 6 por negocio (se valida en la ruta).
- `contacts`: `id uuid pk`, `business_id uuid not null references businesses on delete cascade`, `name text not null` (2 a 80), `whatsapp text not null check (whatsapp ~ '^[0-9]{10}$')`, `email text`, `birthday date`, `opt_in boolean not null`, `opt_in_at timestamptz`, `visit_count int not null default 1`, `last_visit_at timestamptz not null default now()`, `first_qr_code_id uuid references qr_codes on delete set null`, `created_at`. `unique (business_id, whatsapp)`. Índices por `business_id, created_at desc` y por `business_id, last_visit_at`.
- `visit_feedback`: `id uuid pk`, `business_id uuid not null`, `contact_id uuid references contacts on delete set null`, `rating int check (rating between 1 and 5)`, `message text` (máx. 1200), `created_at`.

Funciones (todas `security definer`, `set search_path = public`, ejecutables solo por `service_role`):
- `pro_set_plate_mode(p_user_id uuid, p_code text, p_mode text) returns table (code text, mode text, business_id uuid)`. Verifica que la placa sea de `p_user_id` y esté `active`; si no, no devuelve filas. Al pasar a `capture` crea el negocio del dueño si no existe (nombre = `business_name` de la placa o `'Mi negocio'`; `google_review_url` = `destination_url` de la placa) y liga `business_id`. Al pasar a `review` solo cambia `mode`.
- `pro_register_contact(p_code text, p_name text, p_whatsapp text, p_email text, p_birthday date) returns table (contact_id uuid, business_id uuid, is_new boolean)`. Si la placa no existe, no está `active` o no está en `capture`, no devuelve filas. Inserta con `opt_in = true, opt_in_at = now()`; en conflicto `(business_id, whatsapp)` actualiza nombre, correo y cumpleaños solo si llegan no nulos, y `last_visit_at`, sin tocar `visit_count`.
- `pro_record_visit(p_code text, p_contact_id uuid) returns table (visit_count int, counted boolean)`. Solo si el contacto pertenece al negocio de esa placa y la placa está en `capture`. Incrementa `visit_count` y actualiza `last_visit_at` únicamente si la última visita fue hace más de 1 hora; si no, devuelve el conteo actual con `counted = false`.

**Steps:**
- [ ] `scripts/db-local.sh`: arranca Supabase local con el CLI de `~/taplytap-pro/node_modules/.bin/supabase`, aplica `supabase/schema.sql` como línea base y después las migraciones, e imprime la URL y las llaves locales en `.env.test.local` (archivo ignorado por git). `supabase/schema.sql` no se modifica; si no aplica limpio sobre una base vacía, detente y reporta BLOCKED con el error exacto.
- [ ] Pruebas de base en `tests/db/pro-capture.db.test.ts` (primero, y deben fallar): con el cliente de servicio local, crear un usuario y una placa activa; `pro_set_plate_mode` con otro usuario → 0 filas; con el dueño → crea negocio y deja `mode = 'capture'`; llamarla dos veces no duplica el negocio; `pro_register_contact` en placa `review` → 0 filas; en `capture` → `is_new = true`; mismo WhatsApp otra vez → mismo `contact_id`, `is_new = false`; diez llamadas en paralelo con el mismo WhatsApp → un solo renglón en `contacts`; `pro_record_visit` dos veces seguidas → la segunda `counted = false`; con contacto de otro negocio → 0 filas; el rol `anon` no puede leer `contacts` ni `benefits`.
- [ ] Escribir la migración y los tipos; `npm run db:reset && npm run test:db` → todo pasa. `npm test` (pruebas sin base) sigue pasando.
- [ ] Commit `feat(pro): datos y funciones para encender la placa`.

---

### Task 2: Reglas de captura (módulo puro)

**Files:** Create `lib/pro/capture.ts`, `lib/pro/giros.ts`, `tests/pro/capture.test.ts`, `tests/pro/giros.test.ts`.

**Interfaces:**
```ts
// lib/pro/giros.ts
export type GiroId = "restaurante" | "barberia" | "salon-spa" | "gimnasio" | "clinica" | "otro";
export type Giro = { id: GiroId; label: string; clientWord: string; suggestedBenefits: { kind: BenefitKind; title: string }[] };
export const GIROS: readonly Giro[];
export function parseGiro(value: unknown): GiroId; // desconocido → "otro"

// lib/pro/capture.ts
export type BenefitKind = "wifi" | "menu" | "cupon" | "otro";
export type CaptureInput = { name: string; whatsapp: string; email: string | null; birthday: string | null }; // birthday AAAA-MM-DD
export type CaptureErrors = Partial<Record<"name" | "whatsapp" | "email" | "birthday" | "consent", string>>;
export function validateCapture(input: unknown, today: Date):
  | { ok: true; data: CaptureInput; honeypot: boolean } | { ok: false; errors: CaptureErrors };
export type BenefitInput = { kind: BenefitKind; title: string; value: string; isActive: boolean };
export function validateBenefit(input: unknown): { ok: true; data: BenefitInput } | { ok: false; errors: Partial<Record<"kind" | "title" | "value", string>> };
export const REVIEW_AFTER_MS: number; // 2 horas
export function returningStep(lastSeenIso: string | null, nowMs: number): "benefits" | "review";
```

**Reglas:** nombre recortado, 2 a 80 puntos de código; WhatsApp con `normalizeWhatsapp` de `lib/pro/early-access.ts`; correo opcional, si llega debe tener forma `algo@dominio.ext` y máx. 120; cumpleaños opcional, fecha real, no futura y no anterior a 1900; `consent` debe ser exactamente `true` (error: "Marca la casilla para recibir tus beneficios."); campo trampa `website`. `validateBenefit`: título 1 a 60, valor 1 a 500; si `kind` es `menu`, el valor debe ser una URL `https://`. `returningStep`: sin fecha o fecha inválida → `"review"`; menos de 2 horas → `"benefits"`.

Vocabulario por giro (`clientWord`): comensales, clientes, clientas, miembros, pacientes, clientes.

**Steps:** TDD: pruebas primero cubriendo cada regla y el punto 5 de Review Focus; implementar; `npm test` y `npm run typecheck`; commit `feat(pro): reglas de captura y giros`.

---

### Task 3: Rutas del dueño (encender, negocio, beneficios)

**Files:** Create `lib/pro/owner.ts`, `app/api/dashboard/qr-codes/[code]/mode/route.ts`, `app/api/dashboard/pro/business/route.ts`, `app/api/dashboard/pro/benefits/route.ts`, `app/api/dashboard/pro/benefits/[id]/route.ts`, `tests/db/pro-owner.db.test.ts`.

**Interfaces:**
- `PATCH /api/dashboard/qr-codes/[code]/mode` cuerpo `{ mode: "review" | "capture" }` → 200 `{ ok: true, mode }`; 401 sin sesión; 404 `{ error: "No tienes permiso para modificar esta placa." }` si no es suya o no está activa.
- `GET /api/dashboard/pro/business` → `{ business: { id, name, giro, googleReviewUrl } | null }`. `PATCH` cuerpo `{ name?, giro?, googleReviewUrl? }`.
- `GET/POST /api/dashboard/pro/benefits`, `PATCH/DELETE /api/dashboard/pro/benefits/[id]` (cuerpo según `validateBenefit`; máx. 6 por negocio → 400 "Puedes tener hasta 6 beneficios.").
- `lib/pro/owner.ts`: `requireOwner(): Promise<{ userId: string } | null>` y `getOwnerBusiness(userId): Promise<Business | null>`, usados por todas las rutas del dueño de este plan.

**Reglas:** seguir el patrón de `app/api/dashboard/qr-codes/[code]/destination/route.ts` (sesión con el cliente de servidor, escritura con el cliente admin filtrando por dueño). Los errores de base se registran con `logServerError` y al cliente va un mensaje genérico. Un beneficio de otro negocio responde 404.

**Steps:** pruebas de base primero (punto 2 de Review Focus: dueño B contra placa, negocio y beneficio de dueño A → 404 en cada ruta; se prueban las funciones de `lib/pro/owner.ts` y las consultas, no HTTP); implementar; `npm run test:db`, `npm test`, typecheck, lint; commit `feat(pro): rutas del dueño para encender y beneficios`.

---

### Task 4: Camino público del toque

**Files:** Modify `app/user/[code]/page.tsx`. Create `lib/pro/capture-server.ts`, `app/api/pro/capture/[code]/register/route.ts`, `app/api/pro/capture/[code]/visit/route.ts`, `app/api/pro/capture/[code]/feedback/route.ts`, `tests/db/pro-public.db.test.ts`.

**Interfaces:**
- En `app/user/[code]/page.tsx`: después de registrar el escaneo y de las comprobaciones de placa inexistente, inactiva y bloqueada, y antes de la lógica de destino y Boost: `if (qrCode.mode === "capture" && qrCode.business_id) return <CapturePage … />`. Nada más cambia en ese archivo.
- `lib/pro/capture-server.ts`: `getCapturePreview(code): Promise<{ businessName: string; giro: GiroId; benefits: { id: string; kind: BenefitKind; title: string }[] } | null>` (sin `value`); `getBenefitValues(businessId)`.
- `POST /api/pro/capture/[code]/register` cuerpo `{ name, whatsapp, email?, birthday?, consent, website? }` → 200 `{ ok: true, contactId, benefits: [{ id, kind, title, value }] }`; 400 con errores por campo; 404 `{ ok: false, error: "Esta placa no está recibiendo registros." }`; 429.
- `POST /api/pro/capture/[code]/visit` cuerpo `{ contactId }` → 200 `{ ok: true, name, benefits: [...con value], googleReviewUrl }`; 404 si el contacto no pertenece al negocio de esa placa.
- `POST /api/pro/capture/[code]/feedback` cuerpo `{ contactId?, rating, message? }` → 200.

**Reglas:** todas las rutas exigen `getRequestOrigin(request)` no nulo (403), validan el código con `isValidCode`, y limitan por IP (máx. 20 por hora por ruta, contando en la tabla correspondiente o en memoria del proceso; documentar la elección). Campo trampa lleno → 200 sin guardar y sin beneficios. Los errores de base nunca llegan al cliente. `CapturePage` se entrega en la tarea 5; en esta tarea puede ser un componente mínimo que muestre el nombre del negocio y los títulos de los beneficios.

**Steps:** pruebas de base primero (puntos 3 y 4 de Review Focus; además: la vista previa nunca incluye `value`; registro en placa `review` → 404); implementar; verificar a mano contra la base local que una placa en `review` redirige igual que antes; `npm run test:db`, `npm test`, typecheck, lint, build; commit `feat(pro): camino público de la placa encendida`.

---

### Task 5: Página del comensal

**Files:** Create `components/pro/capture/CapturePage.tsx`, `CaptureForm.tsx`, `LockedBenefits.tsx`, `BenefitsReveal.tsx`, `ReviewInvite.tsx`, `useCaptureVisitor.ts`, `tests/pro/capture-visitor.test.ts`.

**Comportamiento:**
- Primera visita: nombre del negocio, beneficios bloqueados (solo título e ícono), formulario (nombre, WhatsApp, correo opcional, cumpleaños opcional, casilla de consentimiento con el texto "Acepto recibir beneficios y promociones de <negocio> por WhatsApp."), botón "Desbloquear mis beneficios". Tras registrarse, los beneficios se revelan con animación escalonada: WiFi con botón de copiar, menú como enlace, cupón como código.
- El dispositivo guarda `{ contactId, name, lastSeen }` en `localStorage` con llave `tt_capture_<code>`.
- Regreso en menos de 2 horas: saludo y beneficios (vía `/visit`).
- Regreso después de 2 horas: invitación a reseñar: "¿Nos dejas una reseña en Google?" con botón al enlace de Google para todos, y debajo un campo opcional "¿Algo que quieras decirnos en privado?". Después muestra los beneficios. Si el negocio no tiene enlace de reseña, se omite la invitación.
- `localStorage` no disponible o dato corrupto → formulario normal.
- Usa `.tt-pro` y los tokens de Lima; `text-tinta` en cada campo; campos de 16 px y 48 px de alto; foco al primer campo con error.

**Steps:** la lógica de `useCaptureVisitor` que decide el paso (`form | benefits | review`) se extrae a una función pura con pruebas (TDD); el resto se verifica a la vista a 375×812 contra la base local con una placa encendida: registro, recarga antes de 2 horas, y regreso simulado después de 2 horas editando `lastSeen`. `npm test`, typecheck, lint; commit `feat(pro): página del comensal`.

---

### Task 6: Panel del dueño: encender y beneficios

**Files:** Create `app/dashboard/pro/page.tsx`, `app/dashboard/pro/layout.tsx`, `components/pro/owner/PowerCard.tsx`, `PowerExplainer.tsx`, `BenefitsEditor.tsx`, `BusinessCard.tsx`. Modify `app/dashboard/page.tsx` (solo agregar una tarjeta de entrada "TaplyTap Pro" que enlaza a `/dashboard/pro`).

**Comportamiento:**
- `/dashboard/pro` exige sesión (redirige a `/login` como el panel actual). Lista las placas activas del dueño con un interruptor por placa.
- Encender por primera vez abre una explicación antes de confirmar: "Qué cambia al encender": tus clientes verán tus beneficios y dejarán su WhatsApp; la reseña de Google se pide cuando regresan; puedes apagarla cuando quieras y vuelve a mandar directo a Google. Botones "Encender" y "Ahora no".
- No se puede encender sin al menos un beneficio activo: el interruptor lleva al editor con el aviso "Agrega al menos un beneficio para encender."
- Editor de beneficios: lista, agregar (tipo, título, valor), activar o desactivar, borrar; al elegir giro se ofrecen los beneficios sugeridos de ese giro como atajo.
- Tarjeta de negocio: nombre, giro y enlace de reseña de Google.
- Enlace "Ver cómo la ven tus clientes" que abre `/user/<code>` en otra pestaña.

**Steps:** implementar; verificar a la vista a 375×812 y a 1280 contra la base local, con sesión de un dueño de prueba: encender, apagar, agregar y borrar beneficio, y que el panel actual (`/dashboard`) se vea igual salvo la tarjeta nueva. typecheck, lint, build; commit `feat(pro): panel para encender la placa`.

---

### Task 7: Base de clientes

**Files:** Create `lib/pro/contacts.ts`, `app/dashboard/pro/clientes/page.tsx`, `app/dashboard/pro/clientes/[id]/page.tsx`, `app/api/dashboard/pro/contacts/export/route.ts`, `components/pro/owner/ContactsList.tsx`, `BirthdaysToday.tsx`, `tests/pro/contacts.test.ts`, `tests/db/pro-contacts.db.test.ts`.

**Interfaces:**
```ts
export type ContactSegment = "todos" | "frecuentes" | "inactivos" | "cumple-mes";
export function segmentOf(c: { visitCount: number; lastVisitAt: string; birthday: string | null }, now: Date): ContactSegment[]; // frecuentes: 2+ visitas; inactivos: 30+ días sin visita
export function isBirthdayToday(birthday: string | null, now: Date, timeZone: string): boolean; // "America/Mexico_City"; 29 de febrero cuenta el 28 en años no bisiestos
export function birthdayWhatsappLink(input: { whatsapp: string; name: string; businessName: string }): string; // wa.me/52<10 dígitos>?text=…
export function toCsv(rows: ContactRow[]): string; // escapa comillas, comas, saltos de línea y neutraliza celdas que empiezan con = + - @
```
- Texto del mensaje de cumpleaños: `¡Feliz cumpleaños, <name>! De parte de <businessName>, hoy tenemos un detalle para ti.`
- `/dashboard/pro/clientes`: totales (clientes, inactivos, cumpleaños del mes), buscador por nombre o WhatsApp (en servidor, `?q=`), filtros por segmento, lista paginada de 50, y arriba "Cumplen años hoy" con un botón por persona que abre WhatsApp con el mensaje escrito.
- `/dashboard/pro/clientes/[id]`: ficha con nombre, WhatsApp (enlace a wa.me), correo, cumpleaños, visitas, primera y última visita, y comentarios privados que haya dejado.
- `GET /api/dashboard/pro/contacts/export` → CSV del negocio del dueño, respetando `?q=` y `?segmento=`; `Content-Disposition: attachment; filename="clientes.csv"`.

**Steps:** TDD para `lib/pro/contacts.ts` (segmentos, cumpleaños con zona horaria y 29 de febrero, enlace, CSV con inyección de fórmulas); pruebas de base del punto 2 de Review Focus (dueño B no ve contactos ni ficha ni exportación de A → vacío o 404); implementar; verificar a la vista; typecheck, lint, build; commit `feat(pro): base de clientes del dueño`.

---

### Task 8: Regresión y cierre

**Files:** Create `tests/db/user-route-regression.db.test.ts`, `docs/pro-encender.md` (cómo levantar la base local y probar una placa encendida).

**Steps:**
- [ ] Prueba de regresión contra la base local: una placa `active` en `review` sin Boost → `/user/<code>` responde redirección a su `destination_url` y registra un `scan_events`; una placa `inactive` → redirección a `/activate/<code>`; una placa en `capture` → 200 con el nombre del negocio y sin ningún `value` de beneficio en el HTML.
- [ ] `npm test`, `npm run test:db`, `npm run typecheck`, `npm run lint`, `npm run build` → todo pasa.
- [ ] Recorrido completo a 375×812 con un dueño y una placa de prueba: encender, tocar como cliente, registrarse, ver beneficios, volver después de 2 horas, ver al cliente en la base de clientes, exportar, apagar y comprobar que la placa vuelve a Google.
- [ ] Commit `feat(pro): regresión y guía de la placa encendida`.

Fuera de este plan y pendiente de aprobación de Isaac: aplicar la migración en producción, fusionar con `main` (hay cambios sin commit en la copia principal que tocan `app/user/[code]/page.tsx`), y publicar.
