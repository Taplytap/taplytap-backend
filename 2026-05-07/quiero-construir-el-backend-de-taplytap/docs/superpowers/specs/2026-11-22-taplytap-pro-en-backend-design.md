# TaplyTap Pro dentro del backend: diseño

Fecha: 22 de noviembre de 2026
Estado: borrador para aprobación de Isaac. Nada de esto está construido.

Nota de ubicación: copia de trabajo dentro de `taplytap-backend`. El original se escribió en `taplytap-pro/docs/superpowers/specs/`.

## 1. Intención y por qué

TaplyTap vende placas NFC/QR de reseñas en Shopify: venta única de $599 a $1,499 MXN, con tráfico pagado de Meta y un ROAS de equilibrio de 1.32. No hay margen ni recompra.

Pro convierte cada placa ya vendida en una relación mensual: la placa junta los contactos de los clientes del negocio y el negocio les vuelve a escribir por WhatsApp.

El ángulo de venta es literal: el dueño ya tiene la placa en el mostrador; no instala nada, la enciende.

## 2. Qué existe hoy (hechos verificados)

Hay dos proyectos con bases de datos distintas.

**`taplytap-backend`** (sirve `app.taplytap.io`, repo `Taplytap/taplytap-backend`, Next 14, Tailwind 3, Supabase):

- Las placas vendidas traen grabado `https://app.taplytap.io/user/[code]`. Esa ruta registra el escaneo y redirige a `qr_codes.destination_url` (hoy, la reseña de Google). Si la placa está inactiva, manda a `/activate/[code]`.
- Cuentas de dueños con correo y contraseña, panel de placas, roles de admin y soporte.
- Boost: filtro de calificación antes de Google (`BoostRatingGate`), cobrado como suscripción con Stripe y conectado a Shopify por webhook.
- Placas de Instagram, Facebook y perfil multi-enlace.
- Esquema en un `schema.sql` editado a mano más dos migraciones; tipos escritos a mano.

**`taplytap-pro`** (sirve `pro.taplytap.io`, Next 16, Tailwind 4, otro proyecto de Supabase):

- Página del comensal con captura de contactos, entrega de beneficios y reseña en visita posterior.
- Base de clientes con buscador, ficha y exportación; automatismos con interruptores; campañas manuales.
- Cuentas, activación por PIN, planes y admin propios, duplicados respecto al backend.
- WhatsApp a medias: una integración no oficial (OpenWA) publicada y una oficial (Cloud API) escrita pero sin publicar. Bienvenida, inactivos y campañas programadas no envían.
- No sostiene placas en circulación.

## 3. Objetivos

1. Un dueño con placa activa enciende la captura con la cuenta que ya tiene, sin cuenta nueva, sin PIN y sin tocar la placa.
2. Un plan básico barato que sirva de gancho: la placa junta contactos y el dueño ve crecer su base.
3. Planes superiores que cobran por escribirle a esa base en automático, con topes de envío que no pierden dinero.
4. Una página de venta en `pro.taplytap.io` que se reescribe según el objetivo del dueño.
5. Una identidad visual única (Lima y Noche lima) para todo lo nuevo.

## 4. Fuera de alcance

- Sistema de lealtad (sellos o puntos para el cliente final).
- Multi-sucursal, varios números de WhatsApp, gestión de personal.
- Rediseñar el panel actual del backend. Solo lo nuevo nace con la identidad nueva.
- Cambiar las placas de Instagram, Facebook y perfil.
- Migrar datos del proyecto `taplytap-pro`. Se asume que solo tiene datos de prueba; hay que confirmarlo antes de apagarlo.
- Actualizar el backend a Next 16 o Tailwind 4.

## 5. Lo que haría fracasar esto aunque funcione

- Que una placa en circulación deje de abrir o abra más lento.
- Que salga un mensaje a alguien que no dio su consentimiento.
- Un plan de mensajes ilimitados.
- Pedirle al dueño una segunda cuenta.
- Que el dueño sienta que perdió sus reseñas de Google al encender.
- Prometer en la página de venta algo que no envía.

## 6. Restricciones

- No se publica nada ni se toca la base de datos real sin aprobación de Isaac. Se trabaja en una rama, con vista previa de Vercel y una base de datos de pruebas separada.
- Las llaves van en `.env.local`, nunca en el chat ni en el repositorio.
- Reglas tomadas de las lecciones escritas en `docs/NUO_PRODUCT_BLUEPRINT_AND_MASTER_PROMPT.md`, obligatorias para todo lo nuevo:
  - cambios de base de datos como migraciones versionadas;
  - tipos generados desde Supabase;
  - el dueño se identifica por su cuenta (`auth.users.id`), no por correo;
  - operaciones críticas en una sola transacción;
  - nada de métricas en el camino crítico del toque;
  - la llave de servicio solo en servidor; RLS activo en todas las tablas nuevas.
- WhatsApp oficial cobra por mensaje. Tarifas para México reportadas desde el 1 de octubre de 2026: marketing US$0.0397 (~$0.75 MXN), utilidad US$0.0085 (~$0.16 MXN). Hay que confirmarlas en la página oficial de Meta antes de fijar precios.

## 7. Enfoques considerados

**A. Dos sistemas con un puente.** Se deja `taplytap-pro` como está y se enlaza con el backend. Es lo más rápido para lanzar, pero deja dos cuentas, dos bases y dos paneles para siempre.

**B. Rehacer todo desde cero.** Un producto nuevo que reemplace a los dos. Tarda meses y arriesga placas que ya están en mostradores.

**C. Un solo producto sobre el backend (elegido por Isaac).** El backend es la base porque ya tiene placas, dueños y cobro. Pro se reescribe ahí como módulo, tomando de `taplytap-pro` solo la lógica que sirve. Lo duplicado se descarta. El costo es reescribir en lugar de copiar, porque las versiones de Next y Tailwind difieren.

## 8. Decisiones tomadas por Isaac

- Enfoque C: construir dentro del backend; `taplytap-pro` queda como guía.
- Identidad: **Lima** (clara) como base y **Noche lima** (oscura) como variante. La tipografía serif de la primera versión de Noche se descartó. El azul actual se descarta.
- Referencia de sensación: trysoro.com (limpio, tipografía con carácter, animación sobria).
- El código no vive en Google Drive.
- **Primero el funnel.** El trabajo inmediato es la adquisición: la página de venta. El módulo de Pro en el backend va después, y se construye lo menos costoso que cumpla.
- **Precios por planes, no por saldo.** Tres planes: básico (barato, el gancho), intermedio y pro. Isaac lo había pensado por número de campañas. Puede que no haya plan gratis: pagar algo, aunque sea poco. El modelo se prueba con el funnel antes de fijarlo.
- **Boost no se promociona.** Tiene unos 12 clientes a $99 MXN al mes y siguen igual. Pro es el producto que sí se anuncia.

## 9. Diseño

Todo lo que sigue en esta sección es propuesta de Claude, salvo lo marcado arriba como decisión de Isaac.

### 9.1 Encender: qué pasa al tocar la placa

La URL de la placa no cambia. `qr_codes` gana un modo:

- `review` (actual): `/user/[code]` redirige a Google, con el filtro de Boost si aplica. Nada cambia para quien no enciende.
- `capture` (nuevo): `/user/[code]` muestra la página de captura en esa misma dirección, sin saltar a otro dominio.

En modo `capture`:

1. Primera visita: el cliente ve los beneficios bloqueados, deja nombre y WhatsApp (correo y cumpleaños opcionales), acepta recibir mensajes y desbloquea el beneficio.
2. Si vuelve antes de 2 horas: ve sus beneficios otra vez.
3. Si vuelve después de 2 horas: se le pide calificar. Con 4 o 5 estrellas va a Google; con 1 a 3 deja un comentario privado.

El dispositivo se reconoce con almacenamiento local por placa, como hace hoy `taplytap-pro`. Los valores de los beneficios (clave de WiFi, cupón) solo se entregan después del registro.

El dueño enciende y apaga desde su panel. Apagar devuelve la placa a modo `review` de inmediato. Al encender se le explica en una pantalla qué cambia con sus reseñas: se piden en la segunda visita y solo las buenas llegan a Google.

### 9.2 Datos nuevos

El backend no tiene hoy una entidad de negocio; el nombre vive en cada placa. Se agrega:

- `businesses`: dueño (`auth.users.id`), nombre, giro, plan.
- `qr_codes.business_id` y `qr_codes.mode`.
- `benefits`: por negocio; tipo (WiFi, menú, cupón, otro), nombre, valor, activo.
- `contacts`: por negocio; nombre, WhatsApp, correo, cumpleaños, consentimiento y su fecha, número de visitas, última visita, placa de origen. Único por negocio y WhatsApp.
- `private_feedback`: calificaciones de 1 a 3 con comentario. Se evalúa reutilizar `boost_feedback`.
- `message_usage`: conteo de envíos por negocio y por mes, para aplicar el tope del plan.
- `messages`: bitácora de envíos con clave contra duplicados y estado.
- `message_settings`: qué automatismos tiene encendidos cada negocio y sus textos.

Un solo listado de giros: restaurante, barbería, salón y spa, gimnasio, clínica, otro. El giro define vocabulario y beneficios sugeridos.

### 9.3 Planes (hipótesis a probar con el funnel)

Propuesta de Claude sobre la decisión de Isaac de vender por planes. Los números son para probar, no definitivos.

| Plan | Precio al mes | Qué incluye | Tope de envíos al mes |
|---|---|---|---|
| Básico | ~$199 MXN | Captura sin límite, base de clientes, cumpleaños automático | 100 |
| Intermedio | ~$499 MXN | Lo anterior, bienvenida, recuperación de inactivos y 1 campaña al mes | 400 |
| Pro | ~$999 MXN | Lo anterior, 4 campañas al mes y campañas programadas | 1,000 |

- Al dueño se le habla de campañas y clientes, no de mensajes. El tope de envíos existe porque cada mensaje de marketing cuesta cerca de $0.75 MXN: a tope, el costo es de unos $75, $300 y $750 por plan.
- Al llegar al tope, los envíos se detienen hasta el siguiente mes o hasta subir de plan. Recargas sueltas quedan como opción posterior.
- Sin plan gratis en la primera prueba. Si la conversión es baja, se prueba un básico más barato o una prueba de 14 días.
- El aviso de cumpleaños con envío manual desde el WhatsApp del dueño existe en todos los planes y no cuenta para el tope.
- El cobro reutiliza Stripe del backend, con una suscripción por plan.
- Boost sigue igual para sus clientes actuales y no aparece en la página de venta.

### 9.4 Reseñas y política de Google

El filtro que manda solo las buenas calificaciones a Google es lo que hace Boost, y es la razón probable por la que no se puede anunciar. En Pro:

- La página de venta no menciona el filtro ni promete "solo reseñas buenas". Vende clientes que regresan.
- En la placa encendida, la petición de reseña en la segunda visita se mantiene, pero cómo se trata la calificación baja queda como pregunta abierta para Isaac.

### 9.5 WhatsApp

- Un solo proveedor: la API oficial de Meta. La integración no oficial (OpenWA) no se lleva al backend.
- Arranque con un número administrado por TaplyTap; el nombre del negocio va dentro del mensaje. Número propio por negocio queda para después.
- **Decisión de Isaac (22 de noviembre):** un solo "cartero" central para todos los negocios. Cada negocio deja mensajes en una cola; el cartero revisa plan, tope y consentimiento antes de enviar.
- El MVP arranca por la vía oficial sin esperar la verificación: una cuenta sin verificar puede escribir a 250 clientes distintos cada 24 horas. Ese es el tope global del MVP; el cartero lo respeta y deja el resto en cola para el día siguiente. La cifra se confirma en WhatsApp Manager al crear la cuenta.
- Requiere un número nuevo que no esté en uso en la app de WhatsApp.
- Descartado: enviar desde una cuenta normal de WhatsApp con un agente que dosifique para evitar bloqueos. Un bloqueo dejaría sin mensajes a todos los negocios a la vez y va contra las condiciones de WhatsApp.
- Respaldo mientras se da de alta: el aviso con botón que abre el WhatsApp del propio dueño con el mensaje escrito.
- Los mensajes automáticos usan plantillas que Meta debe aprobar: bienvenida, cumpleaños, recuperación, promoción.
- Envío por un trabajo programado en servidor, que por cada mensaje verifica consentimiento, verifica el tope del plan, registra el envío con clave contra duplicados y lo cuenta, todo en un paso.
- Todo mensaje incluye cómo darse de baja; la baja apaga el consentimiento del contacto.

### 9.6 Página de venta

- Vive en el backend y se sirve en `pro.taplytap.io`. El panel actual de `taplytap-pro` deja de servirse en ese dominio cuando el módulo nuevo esté listo.
- El objetivo viaja en la dirección (`?objetivo=`), para que cada anuncio y cada mensaje a la base abra la página ya reescrita. Objetivos: que regresen más, recuperar inactivos, llenar días muertos, cumpleaños. Lealtad no aparece.
- Dos entradas: "ya tengo placa" (base actual) y "necesito placa" (tráfico frío, lleva a la tienda de Shopify).
- Recorrido en el teléfono:
  1. Portada con la placa y el interruptor: "Tu placa ya está en el mostrador. Enciéndela."
  2. Selector de objetivo; al elegir cambia lo de abajo.
  3. Demostración: el mensaje de WhatsApp de ese objetivo saliendo de la placa.
  4. Cómo funciona, en tres pasos.
  5. Calculadora simple: clientes por semana y ticket promedio.
  6. Los tres planes.
  7. Botón final. Mientras el módulo de Pro no exista, es "Quiero acceso anticipado": pide nombre del negocio, WhatsApp, código de placa (opcional), y guarda el objetivo y el plan elegidos. Después abre un chat de WhatsApp con Isaac. Cuando el módulo exista, el mismo botón pasa a ser "Encender mi placa" y lleva al inicio de sesión y al cobro.
- La página dice con claridad que es acceso anticipado. No promete fechas ni funciones que no envían.
- Cada registro guarda objetivo, plan elegido y origen (base actual o anuncio), para medir qué objetivo y qué precio convierten.
- La placa se dibuja como es en la realidad (azul); el lima es el color de la marca y del "encendido", no de la placa.
- La sección de precios muestra los tres planes; los precios se pueden cambiar sin tocar código para probar variantes.

### 9.7 Identidad visual

- **Lima (clara):** fondo blanco, tinta `#0A0A0A`, acento `#D2FF3A`, gris secundario.
- **Noche lima (oscura):** fondo berenjena `#120D1C` con brillos violeta, tinta clara, mismo acento lima.
- **Uso:** Lima para panel, página de venta y página del comensal; Noche lima para anuncios y portadas.
- **Tipografía:** Cal Sans en títulos, Geist en texto.
- **Formas:** botones tipo píldora, tarjetas con doble borde y esquinas amplias, sombras suaves.
- **Movimiento:** sobrio; el interruptor con rebote, apariciones con desvanecido, curvas de animación propias.
- En la página del comensal, el color de acento puede ser el del negocio; la estructura y la letra son de TaplyTap.
- La maqueta aprobada está en `docs/superpowers/specs/maquetas/identidad-lima-y-noche-lima.html`; sus valores se pasan a un archivo de tokens al construir.

### 9.8 Decisiones de Claude que Isaac debe revisar

Salieron de la revisión independiente del documento. Son propuestas, no acuerdos.

- **Qué es un negocio.** Un negocio por cuenta de dueño. Al migrar, cada dueño recibe un negocio con el nombre de su primera placa. Contactos, beneficios, tope de envíos y suscripción cuelgan del negocio. Encender y apagar es por placa. Un dueño con placas de negocios distintos queda como caso a resolver a mano.
- **Vigencia de los envíos.** El tope mensual no se acumula. Al cancelar o fallar el pago, los automatismos se detienen y la base de clientes se conserva.
- **Respuestas al número compartido.** Si un cliente responde, recibe una respuesta automática con el WhatsApp del negocio que le escribió por última vez. La palabra de baja apaga el consentimiento solo con ese negocio.
- **Verificación del número.** En la fase 2 basta el número escrito más la casilla de consentimiento, sin código de verificación, para no agregar un paso ni un costo. Riesgo aceptado: alguien puede escribir un número ajeno. Se mitiga con la baja en cada mensaje y con límite de registros por dispositivo.

## 10. Orden de construcción

Son varios proyectos. Cada fase se planea y aprueba por separado.

1. **Página de venta (ahora).** En el repositorio del backend, en una rama: tokens de identidad Lima y Noche lima, la página con selector de objetivo, los tres planes y el registro de acceso anticipado.
   Hecho cuando: en un teléfono de 375 px los cuatro objetivos reescriben la página, el registro se guarda con objetivo, plan y origen, y nada del backend actual cambia de comportamiento.
2. **Cimientos del módulo.** Base de pruebas, migraciones y tipos generados, entidad de negocio.
   Hecho cuando: el backend corre igual que hoy y las placas existentes se comportan idéntico.
3. **Encender.** Modo `capture`, página del comensal, beneficios, base de clientes, aviso de cumpleaños manual.
   Hecho cuando: una placa de prueba se enciende, captura un contacto, entrega el beneficio y se apaga volviendo a Google.
4. **Planes y mensajes.** WhatsApp oficial, topes de envío, automatismos, campañas, cobro con Stripe.
   Hecho cuando: un mensaje de cada tipo sale a un número de prueba con consentimiento, respeta el tope, no se duplica y no sale sin consentimiento.
5. **Cierre.** Apagar el panel viejo de `taplytap-pro` y archivar.

En paralelo desde hoy, a cargo de Isaac: tramitar la cuenta de WhatsApp Business con verificación de Meta. Es el paso más lento y la fase 4 no puede empezar sin él.

## 11. Lo que queda a quien construya

- Nombres exactos de tablas, columnas y rutas.
- Si `private_feedback` reutiliza `boost_feedback`.
- Estructura de componentes y qué se toma tal cual de `taplytap-pro`.
- Textos finales de cada objetivo, plantilla y pantalla.
- Cómo se programa el trabajo de envío en Vercel.

## 12. Preguntas abiertas para Isaac

Resueltas el 22 de noviembre: Boost tiene unos 12 clientes a $99 al mes y no se promociona; las placas físicas son azules; no hay cuenta de WhatsApp Business verificada; la base de `taplytap-pro` solo tiene pruebas.

Siguen abiertas:

1. Precios definitivos de los tres planes (se deciden con los datos del funnel).
2. Qué hacer con las calificaciones bajas en la placa encendida, dado lo de la sección 9.4.
3. Dónde se guardan los registros de acceso anticipado mientras no haya módulo: una tabla nueva en la base del backend (requiere aprobar ese cambio en producción) o un destino externo.
4. Para la fase 2: una copia de la estructura real de la base del backend. No urge; se resuelve cuando lleguemos ahí.
