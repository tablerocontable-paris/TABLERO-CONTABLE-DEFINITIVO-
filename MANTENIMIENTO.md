# Monitoreo y mantenimiento del tablero

Cómo se controla el tablero después de publicarlo. Todo en planes gratis y sin cuentas nuevas.
Si algo se rompe, el paso a paso está en [INCIDENTES.md](INCIDENTES.md).

## Resumen

| Qué | Cómo | Cada cuánto | A quién avisa |
|---|---|---|---|
| Registro de errores | La pantalla anota sus fallas en la base | Al momento | Pantalla **Estado del sistema** |
| Disponibilidad | Better Stack prueba la página | Cada 3 minutos | Correo de Better Stack a la cuenta del tablero |
| Disponibilidad (respaldo) | GitHub Actions prueba página, ingreso y base | Programado cada 15 minutos (GitHub lo corre con menos frecuencia) | Aviso (issue) en GitHub + correo de GitHub |
| Salud de la base | Revisión automática dentro de la base | Cada hora | **Bandeja** de los administradores (y correo, cuando haya) |
| Respaldo | Google Drive, 3 de la mañana | Diario | Si no corre, alerta de salud a las 26 horas |
| Dependencias | Dependabot abre PR | Lunes (paquetes) y mensual (acciones) | PR en GitHub |
| Auditoría | Aviso con lo revisado solo y la lista para tildar | Día 1 de cada mes | Aviso (issue) en GitHub + correo |

## Registro de errores

- **Pantalla:** cada error de código, promesa sin atender y pantalla que no se pudo dibujar queda en la base (`registrar_error`), con la pantalla, el navegador y la versión de la página. También las respuestas 5xx de la base y los 404 de funciones o tablas (la página se publicó sin su migración).
- **Privacidad:** no se guardan correos, tokens ni claves (se reemplazan por `[correo]`, `[token]`, `[clave]`), ni los datos de las consultas: solo la ruta. Solo se registra con sesión.
- **Topes:** la misma falla se manda una vez cada 10 minutos por página, hasta 30 por página, 20 por minuto por persona y 2.000 distintas por día en total. Se borran a los 30 días.
- **Dónde verlo:** menú Área → **Estado del sistema** (solo administradores). Fallas de los últimos 7 días agrupadas, con cuántas veces, a cuántas personas y el detalle técnico.
- **Servidor:** la página es estática (Cloudflare no corre código propio), así que el "servidor" es la base. Las tareas automáticas de la base (abrir y cerrar meses, revisión de salud) quedan con su resultado en la misma pantalla.
- **Logs de los servicios:** Supabase guarda los registros de la API, el ingreso y la base 1 día en el plan gratis (panel → Logs). Cloudflare guarda los armados de cada publicación (Workers & Pages → el Worker → Deployments). GitHub guarda las corridas de pruebas y monitoreo 90 días (Actions).

## Monitoreo de disponibilidad

- `.github/workflows/monitoreo.yml` corre `scripts/revisar_disponibilidad.sh` cada 15 minutos: la página abre y su archivo principal existe, el ingreso (Auth) responde y la base (REST) responde.
- Prueba 3 veces seguidas (30 segundos entre intentos) antes de dar por caído.
- Si no responde, abre el aviso **"Caído: tablero de prueba"** (o de producción). Si ya hay uno abierto, no abre otro. Cuando vuelve, lo comenta con la hora y lo cierra.
- **Producción** se suma sola cuando se cargan tres variables del repositorio (Settings → Secrets and variables → Actions → Variables): `PRODUCCION_PAGINA`, `PRODUCCION_SUPABASE_URL` y `PRODUCCION_CLAVE_PUBLICABLE` (la publicable, que no es secreta).
- **Correrlo a mano:** Actions → Monitoreo → Run workflow.
- **A tener en cuenta:** GitHub no garantiza la hora de las corridas programadas. El primer día (29 al 30/12) corrió 2 veces en 15 horas en vez de cada 15 minutos: sirve como control de respaldo, pero una caída corta puede pasar sin aviso. Por eso el control principal es el de Better Stack (abajo). Si el repositorio pasa 60 días sin cambios, GitHub apaga las corridas programadas y avisa por correo; se vuelven a encender en Actions → Monitoreo → Enable workflow. Los PR de Dependabot suelen alcanzar para que no pase.

### Monitor externo (Better Stack)

- Cuenta gratis de Better Stack con el correo del tablero, creada por vale el 30/12/2026. El plan gratis permite 10 monitores y revisa cada 3 minutos.
- Monitor de la página de prueba: avisa si `https://tablero-contable-definitivo.contabletablero.workers.dev` no responde o no trae `id="root"` (la página no cargó bien). Puede haber un segundo monitor para el ingreso (`/auth/v1/health` de Supabase).
- El aviso llega por correo a la cuenta del tablero. Para sumar otra casilla: Better Stack → Team → invitar a la persona.
- **Producción:** cuando exista, crear el mismo monitor con la dirección de producción.

## Alertas

**Dentro del tablero (Bandeja):** cada hora, la base revisa:

| Alerta | Cuándo salta |
|---|---|
| Falló una tarea automática | Abrir meses, cerrar meses o la propia revisión fallaron en el último día |
| Muchas fallas en la pantalla | 30 o más fallas en una hora, o la misma pantalla rota a 2 personas |
| Página y base desparejas | La página pidió una función o tabla que la base no tiene |
| Respaldo atrasado | Más de 26 horas sin respaldo de Drive |
| Mes sin cerrar | El día 2 sigue abierto un mes vencido |
| Poco espacio | La base pasa 400 MB (el plan gratis tiene 500) |
| Historial con un problema | Algo ya sellado del historial cambió o falta, una tabla quedó sin registro o se apagó la protección del historial (ver ARQUITECTURA.md, Trazabilidad) |

Cada alerta avisa **una sola vez** en la Bandeja de los administradores mientras siga abierta, y avisa de nuevo cuando se resuelve. Las abiertas y las de los últimos 7 días están en Estado del sistema.

**Correo:**
- Las caídas llegan primero por correo de Better Stack (cada 3 minutos). Las de GitHub y la auditoría mensual llegan como correo de GitHub a las cuentas que siguen el repositorio (la del tablero). Para recibirlas en otra casilla: GitHub → Settings → Notifications → Custom routing, elegir la organización y una dirección verificada.
- Las alertas de la Bandeja ya quedan marcadas para correo (`pide_correo`). Salen solas cuando se configure el correo propio (SMTP) y se encienda `ajustes_correo.activo`. Hoy está apagado. Para que lleguen a Outlook, sistemas tiene que habilitar el remitente (el filtro del grupo es estricto).

## Actualización de dependencias

- `.github/dependabot.yml`: los lunes revisa los paquetes de la página. Las versiones menores y parches vienen juntas en un PR; cada versión mayor en un PR aparte. Una vez por mes, las acciones de GitHub.
- Cada PR corre las mismas pruebas que cualquier cambio (`build`, `base-de-datos`, `migraciones`). Sin verde no se puede unir.
- `.github/workflows/dependencias.yml`: los PR que **solo traen parches** se unen solos cuando las pruebas dan verde, si está encendido "Allow auto-merge" (Settings → General). Solo llegan a prueba; producción cambia recién con el paso a producción de siempre.
- Menores y mayores los une una persona: si el PR está en verde, abrir prueba después de unirlo y revisar el ingreso y una pantalla con datos. Si una mayor rompe algo, se cierra el PR y se pide la corrección aparte.
- **Avisos de seguridad:** encender en Settings → Advanced Security → "Dependabot alerts" y "Dependabot security updates". Así llegan PR de seguridad apenas se publica una falla, sin esperar al lunes.

## Metas (SLO) y presupuesto de errores

Como Google y Atlassian: una meta con número, para saber cuándo frenar lo nuevo y ocuparse de la estabilidad.

| Qué | Meta | Cómo se mide |
|---|---|---|
| **Disponibilidad** de la página y la base | 99,5 % de cada mes | Better Stack (cada 3 minutos) |
| **Velocidad** que ve la gente: dibujar lo principal (LCP) | 2,5 s o menos en el 75 % de las visitas | Estado del sistema → Velocidad que ve la gente |
| **Velocidad**: responder a un toque (INP) | 200 ms o menos en el 75 % de las visitas | Ídem |
| **Velocidad**: lo que se mueve al cargar (CLS) | 0,1 o menos en el 75 % de las visitas | Ídem |
| **Fallas de la pantalla** | Ninguna falla repetida sin explicar más de 7 días | Estado del sistema → Fallas |

- **Presupuesto de errores:** el 0,5 % que falta para el 100 %, unas **3 horas y 40 minutos de caída por mes**. Se mira en Better Stack (Monitors → el monitor → Availability del mes).
- **Si se gastó más de la mitad** (1 h 50 min) antes de fin de mes: se frenan los cambios nuevos que no sean arreglos hasta entender la causa, y se escribe el análisis sin culpables ([docs/ANALISIS_DE_CAIDAS.md](docs/ANALISIS_DE_CAIDAS.md)).
- **Si se gastó entero:** solo arreglos hasta el mes siguiente, y la auditoría mensual revisa qué cambiar.
- Con 15 personas y planes gratis, 99,5 % es una meta realista (Supabase y Cloudflare no garantizan más en el plan gratis). Para producción con 300 personas se revisa en la revisión anual.

### Página de estado (Better Stack)

Una página pública con el estado del tablero y su historial de caídas, como status.github.com. El plan gratis de Better Stack incluye una. **La crea el dueño de la cuenta** (vale), porque es en su cuenta:

1. Better Stack → **Status pages** → **Create status page**.
2. Nombre: «Tablero Grupo París»; subdominio: el que se quiera (queda `https://<subdominio>.betteruptime.com`).
3. **Add resource** → elegir el monitor de la página (y el del ingreso, si está) con nombres simples: «Tablero» y «Ingreso».
4. **Settings → Privacy:** elegir si la ve cualquiera o solo con contraseña (recomendado: con contraseña mientras sea prueba).
5. Pasar la dirección para sumarla al pie de la página de ingreso y a INCIDENTES.md.

## Escáneres y controles en cada cambio

Además de las pruebas de siempre (`ci.yml`), cada PR pasa por estos controles. Todos gratis por ser un repositorio público.

| Control | Qué frena | Dónde se ve |
|---|---|---|
| **CodeQL** (`codeql.yml`) | Fallas de seguridad en el código de la página y en los propios workflows (datos sin limpiar que llegan a la página, permisos de más). También los lunes, para fallas nuevas que GitHub aprenda a detectar. | Security → Code scanning |
| **Revisión de paquetes nuevos** (`revision_dependencias.yml`) | Un paquete o una acción que se agrega o cambia con una falla de seguridad conocida (moderada o más). | El control del PR |
| **Acciones fijadas por huella** | Cada acción de GitHub se usa por su huella (el código exacto revisado), no por su etiqueta, que su dueño podría mover a otro código. Dependabot las actualiza una vez por mes y deja la versión en el comentario. | `.github/workflows/*.yml` |
| **Squawk** (trabajo `migraciones`) | Una migración nueva que puede trabar o romper la base con tablas grandes. Reglas y cómo anotar una excepción: `.squawk.toml`. | El control del PR |
| **Lighthouse** (trabajo `lighthouse`) | La página de ingreso armada como en producción baja de 90 en velocidad o buenas prácticas, de 95 en accesibilidad, o pasa de 2,5 s para dibujarse o 300 KB de JavaScript. El 31/12 dio 100 en las tres. | Informe adjunto en la corrida |
| **Accesibilidad con axe** (e2e, `calidad-chromium`) | Fallas graves de las reglas WCAG 2.1 A y AA en las 21 pantallas, la ficha y el ingreso, en modo claro y oscuro (contraste, botones sin nombre, campos sin etiqueta). | Informe de Playwright |
| **Pruebas de imagen** (e2e, `calidad-chromium`) | Un cambio que mueve algo sin querer en el ingreso, el menú, Accesos o el Catálogo. Fotos de referencia en `e2e/pruebas/calidad/imagenes/`. | Informe de Playwright (foto vieja, nueva y diferencia) |

- **Un cambio de diseño a propósito** hace fallar las pruebas de imagen: se actualizan con `bash e2e/correr.sh --project=calidad-chromium --update-snapshots` (con el entorno E2E levantado) y las fotos nuevas se miran en el PR antes de unir.
- **Trusted Types:** la política de contenido no deja escribir HTML en la página salvo por la política `tablero-logo`, que solo acepta los dos dibujos del logo. Si algún día hace falta otra, se agrega con nombre en `public/_headers` y su prueba en `src/lib/seguridad.test.tsx`.
- **Para que GitHub avise de paquetes con fallas apenas se publican** (sin esperar al lunes): Settings → Advanced Security → encender "Dependency graph" (sin esto la revisión de paquetes nuevos avisa y no corre), "Dependabot alerts", "Dependabot security updates" y "Private vulnerability reporting". Lo hace el dueño del repositorio. El escaneo de secretos y su bloqueo al subir ya están encendidos.

## Tipos de la base

`src/lib/base.types.ts` tiene los nombres y parámetros reales de las funciones, tablas y vistas de la base de prueba, generados por Supabase. `supabase.rpc(...)` y `supabase.from(...)` solo aceptan esos nombres: una función mal escrita, borrada o con un parámetro equivocado no compila (`npm run typecheck`). La lista de funciones que solo leen (`SOLO_LEEN`) también se controla.

Después de cada migración aplicada en prueba hay que regenerarlos y guardarlos en la misma rama:

- Con el conector de Supabase de Claude: "generar los tipos de TypeScript" del proyecto `twzklwjsrlkujjrexgyw`, y copiar el texto a `src/lib/base.types.ts` (dejando las dos líneas de comentario del principio).
- O desde una compu con la CLI: `npx supabase gen types typescript --project-id twzklwjsrlkujjrexgyw > src/lib/base.types.ts`.

Los valores aceptan `null` aunque el tipo generado no lo diga, porque Postgres los recibe así; lo que se controla es el nombre de la función y de cada parámetro.

## Auditorías periódicas

| Cada | Qué | Quién |
|---|---|---|
| Hora | Revisión de salud de la base, con el sello y la verificación del historial | Automático |
| 3 minutos | Disponibilidad (Better Stack) | Automático |
| 15 minutos | Disponibilidad de respaldo (GitHub) | Automático |
| Día | Respaldo en Drive, cierre y apertura de meses | Automático |
| Semana (lunes) | PR de dependencias | Dependabot abre; una persona une |
| Mes (día 1) | Aviso "Auditoría mensual" con lo revisado solo (paquetes con fallas, atrasados, avisos abiertos) y la lista para tildar: alertas y fallas, revisión de accesos, respaldo en Drive, PR pendientes, avisos de Supabase, espacio y monitoreo | Administrador, ~20 minutos |
| Trimestre (enero, abril, julio, octubre) | Simulacro de recuperación con una copia de Drive, simulacro de vuelta a la última versión estable (Actions → Vuelta de la base), repaso de INCIDENTES.md, verificación en dos pasos y accesos de las cuentas, feriados y vencimientos del trimestre, migraciones de prueba y producción iguales | Administrador + ayuda técnica |
| Año | Versión de Node con soporte (`.node-version`), límites de los planes gratis (PUBLICAR.md), dominio y correo propio | Administrador |

El estado del historial (cuántos registros, último sello y si alguno fue alterado) se ve arriba de todo en **Historial de cambios** (administrador).

La revisión de accesos está en Estado del sistema → **Ver la revisión de accesos**: administradores, jefes y supervisores, quién no ingresa hace 60 días, personas dadas de baja que conservan cuenta, dominios que pueden ingresar y dos controles de la base que tienen que dar 0.

## Producción (cuando se active)

1. Las migraciones incluyen `monitoreo_y_alertas`: al aplicarlas en producción queda programada sola la revisión de salud de cada hora.
2. Cargar las tres variables `PRODUCCION_*` del monitoreo (arriba).
3. Cambiar el respaldo de Drive a producción (supabase/RESPALDO.md): su latido es el que controla la alerta de respaldo.
4. En producción, al menos un administrador activo (es quien recibe las alertas en la Bandeja).
5. Cuando exista el correo propio, encender `ajustes_correo.activo` para que las alertas también vayan por correo.
