# Encender la placa: cómo probarlo en tu computadora

## Qué es

"Encender la placa" convierte una placa TaplyTap en una placa de captura: el cliente la toca, deja su nombre y WhatsApp, y recibe beneficios (WiFi, menú, cupón). El negocio se queda con esos clientes en una base (`/dashboard/pro/clientes`). Apagarla devuelve la placa a su comportamiento de siempre: mandar a Google.

Todo lo de esta guía corre en una base de datos de prueba que vive en tu computadora.

> **Aviso: nada de esto toca producción.**
> Las migraciones `supabase/migrations/20261122_pro_early_access.sql` y `supabase/migrations/20261124_pro_capture.sql` **todavía NO están aplicadas en la base real**. Aplicarlas requiere la aprobación de Isaac. Mientras tanto, las placas reales siguen funcionando igual que antes.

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

Todo esto requiere la aprobación de Isaac. En orden:

- [ ] Crear la cuenta de WhatsApp Business (Meta) y un número nuevo, que no se use en WhatsApp normal.
- [ ] Registrar en Meta y lograr que aprueben las cuatro plantillas, con el texto EXACTO, idioma `es_MX` y categoría marketing (`{{1}}`, `{{2}}`… son los espacios que llena el sistema):
   - `taplytap_bienvenida`: Hola {{1}}, gracias por registrarte en {{2}}. Guarda este número: por aquí te avisaremos de tus beneficios. Responde BAJA para no recibir más.
   - `taplytap_cumpleanos`: ¡Feliz cumpleaños, {{1}}! En {{2}} tenemos un detalle para ti. Pasa a visitarnos. Responde BAJA para no recibir más.
   - `taplytap_te_extranamos`: Hola {{1}}, hace tiempo que no te vemos en {{2}}. Pasa esta semana, te esperamos. Responde BAJA para no recibir más.
   - `taplytap_aviso`: Hola {{1}}, {{2}} te avisa: {{3}} Responde BAJA para no recibir más.
- [ ] Poner las variables de entorno en el hosting:
   - `PRO_MESSAGING_MODE`: `whatsapp` para enviar de verdad (vacío = apagado; `log` solo simula y no funciona en producción).
   - `PRO_DAILY_RECIPIENT_CAP`: tope de personas distintas por 24 horas (vacío = 250).
   - `CRON_SECRET`: contraseña larga que el programador del trabajo manda en `Authorization: Bearer ...`.
   - `WHATSAPP_CLOUD_PHONE_NUMBER_ID`: el ID del número, que da Meta.
   - `WHATSAPP_CLOUD_ACCESS_TOKEN`: el token de acceso permanente de Meta.
   - `WHATSAPP_CLOUD_API_VERSION`: versión de la API de Meta (vacío = `v21.0`).
   - `WHATSAPP_APP_SECRET`: el secreto de la app de Meta; con él se comprueba la firma de cada aviso entrante.
   - `WHATSAPP_WEBHOOK_VERIFY_TOKEN`: una palabra que tú eliges; Meta la pide al registrar el webhook.
- [ ] En Meta, configurar el webhook con la URL `https://taplytap.io/api/webhooks/whatsapp` y ese mismo token de verificación.
- [ ] Programar el trabajo `/api/jobs/pro-messages` (método POST, con el secreto) cada 15 minutos. Ojo: el plan gratuito de Vercel solo permite una ejecución al día; hace falta un plan de pago o un programador externo.
- [ ] Aplicar las dos migraciones nuevas, en este orden y después de las anteriores: `supabase/migrations/20261126_pro_messaging.sql` y `supabase/migrations/20261126b_pro_webhook.sql`.

**Límites, con honestidad:**
- Una cuenta de WhatsApp Business sin verificar solo puede escribir a 250 personas distintas cada 24 horas.
- El código nunca se ha ejecutado contra la API real de WhatsApp: el primer envío real debe hacerse con pocos números de prueba.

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
