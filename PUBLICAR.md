# Publicación del tablero

Dónde corre el tablero, cómo se publica un cambio y cómo se pasa a producción. Todo en planes gratis.

## Dónde corre

| Pieza | Servicio | Notas |
|---|---|---|
| Página | Cloudflare Workers (solo archivos estáticos) | Red de Cloudflare (CDN), HTTPS automático. No corre código propio en el servidor. |
| Base de datos y usuarios | Supabase, región São Paulo (`sa-east-1`) | Seguridad por fila y funciones; la página solo tiene la clave publicable. |
| Respaldos | Google Drive | Ver [supabase/RESPALDO.md](supabase/RESPALDO.md). El plan gratis de Supabase no guarda copias restaurables. |
| Código y pruebas | GitHub + GitHub Actions | El repositorio es **público**: nunca va un secreto. |
| Archivos subidos | — | El tablero no guarda archivos (no usa Supabase Storage). |

**Docker:** no hace falta. La página es estática y la base es administrada por Supabase. GitHub ya usa un contenedor de Postgres para las pruebas, y en las PC del trabajo no se puede instalar Docker (sin permisos de administrador).

## Entornos

| Entorno | Página | Base de Supabase | Cuándo se publica |
|---|---|---|---|
| Desarrollo | `npm run dev` en una PC | prueba | — |
| Prueba (hace de staging) | https://tablero-contable-definitivo.contabletablero.workers.dev | `tablero-paris-prueba` (`twzklwjsrlkujjrexgyw`) | Solo, en cada cambio unido a `main` |
| Producción | Worker `tablero-contable-definitivo-produccion` (a crear) | `tablero-paris-produccion` (`bbhbyhswqvxbvpraaogc`) | Solo, en cada cambio unido a la rama `produccion` |

- Desarrollo y prueba comparten la base de prueba. Con un equipo chico no hace falta un tercer proyecto (y el plan gratis permite dos activos).
- La página de prueba muestra la marca **Prueba**. La de producción no.
- Qué base usa cada página se decide al armarla, con `VITE_ENTORNO`, `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY`. Sin variables, es prueba.
- Guardias: el armado falla si una página de prueba apunta a producción, o si una de producción sale sin sus variables o con la base de prueba (`vite.config.ts`). Antes de publicar producción, `scripts/verificar_entorno_produccion.mjs` vuelve a controlar.

## Cómo se une un cambio (con varias tareas trabajando a la vez)

1. Rama propia, creada desde `main` actualizado.
2. **Migración nueva** (reglas en [VERSIONES.md](VERSIONES.md#migraciones-de-la-base): solo agregar): archivo nuevo `supabase/migrations/AAAAMMDDHHMMSS_nombre.sql`. Se aplica en prueba y el archivo lleva la versión que quedó en prueba (la que muestra la lista de migraciones de Supabase). Una migración ya unida **nunca** se edita ni se renombra: si hay que corregir algo, va otra migración. GitHub lo controla en cada PR (`scripts/verificar_migraciones.sh`).
3. Pruebas nuevas de base: `supabase/tests/NN_nombre.sql`. Entran solas en GitHub.
4. **Documentación del cambio:** una línea en [CAMBIOS.md](CAMBIOS.md) (GitHub la exige); si se agregó o cambió una función o tabla, su `comment on` en la migración y `docs/API.md` regenerado ([INSTALAR.md](INSTALAR.md#5-lo-que-se-regenera-solo-y-github-controla)); si cambia algo de fondo, una decisión nueva en [docs/DECISIONES.md](docs/DECISIONES.md).
5. Antes de unir: rebase sobre `main` y esperar que GitHub quede todo en verde (`build`, `base-de-datos`, `migraciones`). Si `main` cambió mientras tanto, rebase otra vez y esperar de nuevo.
6. Unir con squash. Cloudflare arma y publica prueba solo. El armado corre tipos y pruebas de pantalla (`npm run build`): si fallan, **no publica** y queda la versión anterior.
7. Mirar que el check **Workers Builds** del commit en `main` quede en verde y que la página de prueba abra.
8. Prueba y repositorio tienen que tener exactamente las mismas migraciones (mismas versiones y nombres). Si una tarea aplicó en prueba una migración que no se unió, se corrige con una migración nueva.

## Cómo se pasa a producción

Cada vez que se quiera llevar a producción lo que ya está probado en prueba (siempre una **versión estable** marcada, ver [VERSIONES.md](VERSIONES.md#versiones-estables)):

1. **Respaldo** de producción (copia en Drive del día, o una manual con `supabase/respaldo/`).
2. **Migraciones:** comparar la lista de migraciones de producción con `supabase/migrations`. Aplicar en producción las que faltan, **en orden** y sin cambiar nada. Se aplican antes de publicar la página, porque la página nueva usa las funciones nuevas.
3. **Página:** PR de `main` a `produccion`, unido con "Create a merge commit" (no squash: así las dos ramas siguen alineadas). Cloudflare publica producción sola.
4. Entrar a producción y comprobar el ingreso y una pantalla con datos.

**Volver atrás:** en Cloudflare, Worker de producción → Deployments → versión anterior → Rollback (inmediato). La base no vuelve atrás sola: su lógica se vuelve con una migración nueva armada por el trabajo **Vuelta de la base**, y si hay pérdida de datos se restaura el respaldo ([RESPALDO.md](supabase/RESPALDO.md)). Paso a paso en [VERSIONES.md](VERSIONES.md#volver-a-una-versión-estable).

## Configuración inicial de producción (una sola vez, cuando se active)

Supabase (`tablero-paris-produccion`):

1. Reanudar el proyecto (está pausado; se puede reanudar hasta un año después de la pausa). El plan gratis permite **2 proyectos activos por dueño o administrador, sumando todas sus organizaciones** (los pausados no cuentan): si la misma cuenta administra también la base del tablero viejo, no entra un tercero.
2. Aplicar todas las migraciones de `supabase/migrations` en orden.
3. Authentication → URL Configuration: Site URL y Redirect URLs = la dirección de producción.
4. Correo propio (SMTP) y administradores iniciales (pendientes de la etapa de seguridad).
5. Respaldo nocturno: cambiar las propiedades del script de Drive a producción.
6. Monitoreo: al menos un administrador activo (recibe las alertas) y las variables `PRODUCCION_*` de GitHub ([MANTENIMIENTO.md](MANTENIMIENTO.md#producción-cuando-se-active)).

Cloudflare:

1. Workers & Pages → Create → Import a repository → este repositorio.
2. Nombre del Worker: `tablero-contable-definitivo-produccion`. Rama de producción: `produccion`.
3. Build command: `npm run build`. Deploy command: `npm run deploy:produccion`.
4. Settings → Build → Build variables and secrets: `VITE_ENTORNO=produccion`, `VITE_SUPABASE_URL=https://bbhbyhswqvxbvpraaogc.supabase.co`, `VITE_SUPABASE_PUBLISHABLE_KEY=` la clave publicable de producción (Supabase → Settings → API Keys).
5. Branch control: sin builds de otras ramas.

GitHub: crear la rama `produccion` desde `main` y protegerla igual que `main`.

## Ajustes de cuentas recomendados

- **GitHub, protección de `main` (y de `produccion`):** exigir PR, exigir los checks `build`, `base-de-datos` y `migraciones`, exigir la rama al día antes de unir, sin force push ni borrado. Hoy `main` no tiene protección: Cloudflare publica cualquier cosa que llegue a `main`, aunque GitHub esté en rojo.
- **Cloudflare, Worker de prueba:** Settings → Build → Branch control → desmarcar las builds de otras ramas. Hoy fallan en todas las ramas, no publican nada y gastan minutos (el plan gratis tiene 3.000 por mes y una build a la vez). GitHub ya prueba las ramas. Confirmar ahí mismo que el Build command sea `npm run build`.
- **Supabase prueba:** Authentication → URL Configuration → Redirect URLs con la dirección de prueba (y `http://localhost:5173` para desarrollo).

## Dominio y HTTPS

- Hoy: `*.workers.dev`, gratis, con certificado automático. `.dev` está en la lista de precarga HSTS de los navegadores, así que siempre abre en HTTPS.
- Conviene probar que el filtro de la red del trabajo no bloquee `workers.dev` (el tablero viejo usa `pages.dev`).
- Dominio propio: tiene costo y es decisión del grupo. Un subdominio de la empresa (por ejemplo `tablero.parisautos.com.ar`) no tendría costo de dominio, pero un Worker solo acepta dominios cuyo DNS esté en Cloudflare; si el DNS de la empresa está en otro lado, habría que publicar con Cloudflare Pages, que sí acepta un CNAME que cargue sistemas. Ayudaría a que los correos de ingreso pasen el filtro de Outlook.

## Límites de los planes gratis

| Servicio | Límite |
|---|---|
| Cloudflare Workers | Archivos estáticos sin límite. Builds: 3.000 minutos por mes, una a la vez. |
| Supabase | 500 MB de base por proyecto, 5 GB de salida por mes, 50.000 usuarios activos por mes, 2 proyectos activos. Se pausa tras 7 días con poca actividad. |
| GitHub Actions | Sin límite de minutos en repositorios públicos. |
