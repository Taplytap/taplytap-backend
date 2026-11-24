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

## Correr las pruebas

Pruebas rápidas, sin base de datos:

```bash
npm test
```

Pruebas contra la base local (necesitan `npm run db:start`):

```bash
npm run test:db
```

Pruebas de la ruta de escaneo por HTTP (necesitan la base y `npm run dev:local` corriendo):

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
