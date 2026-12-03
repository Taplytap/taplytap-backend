# Encender la placa: cómo probarlo en tu computadora

## Qué es

"Encender la placa" convierte una placa TaplyTap en una placa de captura: el cliente la toca, deja su nombre y WhatsApp, y recibe beneficios (WiFi, menú, cupón). El negocio se queda con esos clientes en una base (`/dashboard/pro/clientes`). Apagarla devuelve la placa a su comportamiento de siempre: mandar a Google.

Todo lo de esta guía corre en una base de datos de prueba que vive en tu computadora.

> **Aviso: nada de esto toca producción.**
> Las migraciones `20261122_pro_early_access.sql`, `20261124_pro_capture.sql`, `20261126_pro_messaging.sql` y `20261127_pro_webhook.sql` (en `supabase/migrations/`) **todavía NO están aplicadas en la base real**. Aplicarlas requiere la aprobación de Isaac. Mientras tanto, las placas reales siguen funcionando igual que antes.

## Interruptor global

Todo esto vive detrás de la variable `PRO_CAPTURE_ENABLED`. Está apagada por defecto: con ella apagada el panel de Pro, sus rutas y el camino público de captura no existen (404) y las placas se comportan como siempre. Ponla en `true` solo después de aplicar la migración `20261124_pro_capture.sql`. `npm run dev:local` ya la enciende.

## Requisitos

- Docker Desktop abierto y corriendo.
- Haber hecho `npm install` en el proyecto una vez.

## Pasos, en orden

Cada comando va en su propia terminal o en secuencia; el último se queda corriendo.

1. Levantar la base de datos local (la primera vez tarda unos minutos):

```bash
npm run db:start
```

2. Llenarla con datos de prueba (un dueño, el negocio "Café Roma", beneficios, dos placas y unos 60 clientes):

```bash
npm run seed:local
```

3. Arrancar la app contra esa base, en http://localhost:3110 (no usa el puerto 3108):

```bash
npm run dev:local
```

## Entrar como dueño

- Correo: `dueno@prueba.local`
- Contraseña: `prueba-local-1234`

Inicia sesión en http://localhost:3110/login.

## Qué abrir

- http://localhost:3110/user/demo1234 : la placa encendida, como la ve un cliente. Te lleva a `/c/demo1234`.
- http://localhost:3110/user/demo5678 : una placa en modo reseña; te manda a su destino (Google).
- http://localhost:3110/dashboard/pro : el panel del dueño para encender y apagar la placa.
- http://localhost:3110/dashboard/pro/clientes : la base de clientes y la exportación.

Prueba sugerida a 375 px de ancho (modo teléfono del navegador): enciende la placa, tócala como cliente, regístrate, mira tus beneficios, vuelve a abrir la placa, revisa que aparezcas en la base de clientes, exporta y apaga la placa.

## Mensajes

**Qué hace.** Pro envía mensajes de WhatsApp a los clientes que dieron su permiso:
- Bienvenida al registrarse, felicitación de cumpleaños y aviso a quien lleva tiempo sin venir (los activa o apaga el dueño).
- Campañas que el dueño escribe y programa desde `/dashboard/pro/mensajes`.
- Cada mensaje trae "Responde BAJA" y quien lo hace deja de recibir todo.
- El plan de cada negocio (Básico, Intermedio, Pro) fija qué mensajes puede enviar y cuántos al mes.

> **Aviso: NO se envía nada de verdad hasta que exista una cuenta de WhatsApp Business.**
> `PRO_MESSAGING_MODE` está apagada por defecto. El modo `log` solo simula: escribe en la bitácora y marca como enviado, sin llamar a WhatsApp. El código nunca se ha probado contra la API real de WhatsApp.

### Probarlo en tu computadora

1. Corre `npm run db:reset && npm run seed:local` y luego `npm run dev:local` (ya activa el modo `log`). El sembrado crea al dueño `dueno@prueba.local` con plan Intermedio y al administrador `admin@prueba.local` (misma contraseña de prueba).
2. Entra como dueño en http://localhost:3110/login y abre http://localhost:3110/dashboard/pro/mensajes. Activa un aviso o crea una campaña.
3. Corre el trabajo que envía lo pendiente, con el secreto local:

```bash
curl -X POST http://localhost:3110/api/jobs/pro-messages -H "Authorization: Bearer secreto-local-de-pruebas"
```

4. Recarga la pantalla de mensajes: verás lo enviado y el uso del mes.

### Asignar un plan a un negocio

Entra como administrador (`admin@prueba.local` en local) y abre `/admin/pro`: ahí eliges el plan de cada negocio (`Sin plan`, `Básico`, `Intermedio` o `Pro`) y se guarda al instante. Quitar el plan detiene los envíos y no borra nada. Esta pantalla funciona aunque `PRO_CAPTURE_ENABLED` esté apagada.

### Para enviar de verdad

Todo esto requiere la aprobación de Isaac. Sigue el orden: cada paso depende del anterior y nada de esto se ha hecho todavía.

**1. Decidir con Meta cómo se organizan las cuentas (decisión abierta).** Hoy el código usa UN solo número de WhatsApp de TaplyTap para todos los negocios. La otra opción es que cada negocio tenga su propia cuenta y su propio número (cada uno pasa por el alta de Meta). Hay que elegir antes de pedir nada, porque cambia cómo se crean las cuentas, las plantillas y el cobro. No sigas hasta tener esta decisión.

**2. Crear la cuenta de WhatsApp Business en Meta** y registrar un número nuevo, que no se use en WhatsApp normal.

**3. Conseguir que Meta apruebe las cuatro plantillas**, con el texto EXACTO, idioma `es_MX` y categoría marketing (`{{1}}`, `{{2}}`… son los espacios que llena el sistema):

- `taplytap_bienvenida`: Hola {{1}}, gracias por registrarte en {{2}}. Guarda este número: por aquí te avisaremos de tus beneficios. Responde BAJA para no recibir más.
- `taplytap_cumpleanos`: ¡Feliz cumpleaños, {{1}}! En {{2}} tenemos un detalle para ti. Pasa a visitarnos. Responde BAJA para no recibir más.
- `taplytap_te_extranamos`: Hola {{1}}, hace tiempo que no te vemos en {{2}}. Pasa esta semana, te esperamos. Responde BAJA para no recibir más.
- `taplytap_aviso`: Hola {{1}}, {{2}} te avisa: {{3}} Responde BAJA para no recibir más.

Ojo: Meta puede rechazar `taplytap_aviso` por tener muy poco texto fijo (casi todo es variable). Si la rechazan, hay que reescribirla con más texto fijo y cambiar el código para que coincida; no se puede enviar una campaña con una plantilla distinta a la aprobada.

**4. Respaldar la base y aplicar las migraciones pendientes, en este orden** (las cuatro siguen sin aplicarse en la base real; nunca modifiques una ya aplicada):

1. `supabase/migrations/20261122_pro_early_access.sql`
2. `supabase/migrations/20261124_pro_capture.sql`
3. `supabase/migrations/20261126_pro_messaging.sql`
4. `supabase/migrations/20261127_pro_webhook.sql`

Antes de aplicarlas, haz un respaldo de la base desde el panel de Supabase. Mientras falten las de mensajes, las pantallas de mensajes y de planes muestran un aviso tranquilo en vez de fallar.

**5. Desplegar el código con TODO apagado**, es decir, sin `PRO_CAPTURE_ENABLED` y sin `PRO_MESSAGING_MODE`. Comprueba que las placas reales siguen igual que antes.

**6. Poner los secretos y las credenciales en el hosting:**

- `PRO_MESSAGING_MODE`: se queda vacío por ahora (apagado). Más adelante será `whatsapp` para enviar de verdad (`log` solo simula y no funciona en producción).
- `PRO_DAILY_RECIPIENT_CAP`: tope de personas distintas por 24 horas. Empieza BAJO, por ejemplo `5` (vacío = 250).
- `CRON_SECRET`: contraseña larga que el programador del trabajo manda en `Authorization: Bearer ...`.
- `WHATSAPP_CLOUD_PHONE_NUMBER_ID`: el ID del número, que da Meta.
- `WHATSAPP_CLOUD_ACCESS_TOKEN`: el token de acceso permanente de Meta.
- `WHATSAPP_CLOUD_API_VERSION`: pon la versión ACTUAL de la API de Meta de forma explícita (por ejemplo la que muestre su documentación ese día). Si la dejas vacía se usa una versión por omisión del código que puede estar vieja.
- `WHATSAPP_APP_SECRET`: el secreto de la app de Meta; con él se comprueba la firma de cada aviso entrante.
- `WHATSAPP_WEBHOOK_VERIFY_TOKEN`: una palabra que tú eliges; Meta la pide al registrar el webhook.

**7. Registrar el webhook en Meta** con la URL `https://taplytap.io/api/webhooks/whatsapp` y ese mismo token de verificación. Meta hace una prueba: la comprobación debe pasar. Tú puedes repetirla a mano (cambia el token por el tuyo; debe responder `1234`):

```bash
curl "https://taplytap.io/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=TU_TOKEN&hub.challenge=1234"
```

**8. Dar un plan a UN solo negocio de prueba**, con teléfonos tuyos como clientes. En `/admin/pro` elige el plan de ese negocio; los demás se quedan sin plan.

**9. Encender y probar una vez a mano.** Pon `PRO_MESSAGING_MODE=whatsapp`, vuelve a desplegar y corre el trabajo una sola vez:

```bash
curl -X POST https://taplytap.io/api/jobs/pro-messages -H "Authorization: Bearer TU_CRON_SECRET"
```

Revisa que llegue el mensaje a tus teléfonos y que `BAJA` funcione. Si Meta responde con un error de cuenta, permisos o plantilla, el trabajo se detiene solo (la respuesta trae `"halted": true`) y no se pierde nada: lo pendiente vuelve a la cola.

**10. Solo entonces, programar el trabajo cada 15 minutos** (`/api/jobs/pro-messages`, método POST, con el secreto). Ojo: el plan gratuito de Vercel solo permite una ejecución al día; hace falta un plan de pago o un programador externo.

**11. Subir el tope poco a poco** (`PRO_DAILY_RECIPIENT_CAP`) y vigilar la calificación de calidad del número en Meta. Si baja a "baja" o aparecen bloqueos, vuelve a bajar el tope y apaga `PRO_MESSAGING_MODE`.

**Límites, con honestidad:**
- Una cuenta de WhatsApp Business sin verificar solo puede escribir a 250 personas distintas cada 24 horas.
- El código nunca se ha ejecutado contra la API real de WhatsApp: el primer envío real debe hacerse con pocos números de prueba.
- Un aviso que no salió a tiempo ya no se envía: la bienvenida vence a las 48 horas, el cumpleaños al terminar ese día, el aviso de "te extrañamos" a los 7 días, y una campaña que sigue programada 6 horas después de su hora se cancela.

## Correr las pruebas

Pruebas rápidas, sin base de datos:

```bash
npm test
```

Pruebas contra la base local (necesitan `npm run db:start`):

```bash
npm run test:db
```

Pruebas por HTTP (escaneo y mensajes; necesitan la base y `npm run dev:local` corriendo):

```bash
npm run test:http
```

Si algo quedó raro en la base de pruebas, se reconstruye desde cero (borra solo los datos locales):

```bash
npm run db:reset && npm run seed:local
```

## Apagar la base local

Esto detiene solo los contenedores de este proyecto (`taplytap-backend`) y no toca otros proyectos de Supabase que tengas en Docker:

```bash
/Users/isaaclopez/taplytap-pro/node_modules/.bin/supabase stop --project-id taplytap-backend
```

Para detener la app, presiona `Ctrl+C` en la terminal donde corre `npm run dev:local`.
