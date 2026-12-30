# Versiones y gestión de cambios

Cómo se guarda cada cambio, cómo se nombra una versión que anda bien, qué reglas siguen las migraciones de la base para que la página y la base nunca se pisen, y el paso a paso para volver a una versión estable sin perder datos.

## Control de versiones (Git y GitHub)

- Todo el código, las migraciones de la base, las pruebas y esta documentación están en el repositorio. Lo que no está en el repositorio no existe.
- `main` está protegida (regla "Proteger main"): solo entra por PR, con `build`, `base-de-datos` y `migraciones` en verde y la rama al día. No se puede borrar ni reescribir su historia.
- Cada PR se une con **squash**: un cambio = un commit en `main`, con el título del PR en castellano. Así la historia se lee como una lista de cambios y cualquiera se puede deshacer con un solo "Revert".
- Prueba se publica sola desde `main`. Producción, desde la rama `produccion` (PUBLICAR.md).

### Versiones estables

Una **versión estable** es un commit de `main` que se revisó en prueba y anda bien. Lleva nombre de fecha:

- Etiqueta `vAAAA.MM.DD` (por ejemplo `v2026.12.30`; si hay dos el mismo día, `v2026.12.30.2`).
- En GitHub → **Releases**, cada una tiene la lista de cambios desde la anterior (los títulos de los PR) y la **última migración de la base** que necesita.
- **Cómo se marca:** Actions → **Marcar versión estable** → Run workflow (rama `main`), con una nota opcional. Solo deja marcar si las pruebas de ese commit dieron verde.
- **Cuándo:** después de revisar prueba tras una tanda de cambios, y **siempre antes de pasar a producción** (lo que va a producción es una versión estable).

## Migraciones de la base

### Reglas

1. **Una migración por archivo**, con la versión que quedó aplicada en prueba: `supabase/migrations/AAAAMMDDHHMMSS_nombre.sql`.
2. **Una migración unida nunca se edita, se borra ni se renombra.** Una corrección va en una migración nueva. Si una función se corrige, se vuelve a definir completa en el archivo nuevo, y vale la última ([supabase/FUNCIONES.md](supabase/FUNCIONES.md) dice dónde está cada una).
3. **Solo agregar.** Una migración no puede romper la página que ya está publicada, porque durante un rato conviven: en prueba, la migración se aplica antes de unir el cambio; en producción, antes de publicar la página nueva; y si se vuelve la página atrás, la base no vuelve sola. Por eso, sin un permiso explícito, una migración **no**:
   - borra una tabla, una vista o una columna;
   - renombra una tabla o una columna, ni cambia el tipo de una columna;
   - agrega una columna obligatoria sin valor por defecto;
   - borra una función sin volver a crearla en el mismo archivo.
4. **Quitar algo se hace en dos pasos:** primero un cambio que deja de usarlo en la página (y se publica, y se marca como versión estable); recién en un cambio posterior, la migración que lo borra, con la línea `-- rompe-compatibilidad: <motivo>` (por ejemplo, "la columna x no la usa ninguna versión desde v2027.02.10").
5. Prueba y repositorio tienen siempre exactamente las mismas migraciones. Producción, las mismas hasta la versión estable que tiene publicada.

### Controles automáticos (en cada PR)

| Control | Qué frena |
|---|---|
| `migraciones` (`scripts/verificar_migraciones.sh`) | Editar, borrar o renombrar una migración unida; nombres inválidos; versiones repetidas; una migración que rompe la página publicada (`scripts/compatibilidad_migraciones.mjs`, regla 3). |
| `base-de-datos` | Arma una base vacía con **todas** las migraciones desde la primera y corre todas las pruebas de `supabase/tests`. Si dos migraciones se contradicen, falla. |
| `compatibilidad` | Solo si el cambio trae migraciones: prueba de punta a punta la **página publicada** (la de `main`) contra la base con las migraciones nuevas. |
| `build` | Tipos, pruebas de pantalla y armado; además, que el índice de funciones esté al día. |

## Compatibilidad entre versiones

La página sabe qué migración necesita (la anota al armarse) y la base sabe cuál tiene aplicada (`version_base()`):

| Situación | Qué pasa |
|---|---|
| Página y base en la misma migración | Normal. |
| La base tiene migraciones más nuevas que la página | Normal y seguro: pasa mientras se prueba un cambio, o después de volver la página atrás. Las migraciones solo agregan. |
| A la base le faltan migraciones que la página usa | La página se publicó antes que su migración (en producción: se saltó el paso 2 de PUBLICAR.md). La página lo detecta al abrir, lo anota como "Falta en la base" y en la hora siguiente llega una **alerta** a la Bandeja de los administradores. En **Estado del sistema** se ve en rojo, con las dos versiones. Arreglo: aplicar las migraciones que faltan, en orden. |

En el pie de **Estado del sistema** están siempre la versión de la página (commit y hora del armado), la migración que necesita y la que tiene la base.

## Dependencias

- Las versiones exactas de todos los paquetes quedan fijas en `package-lock.json`. GitHub y Cloudflare instalan con `npm ci`, que usa exactamente esas versiones: el mismo código arma igual hoy y dentro de un año.
- Node 22 en todos lados (`.node-version`, lo leen GitHub y Cloudflare).
- Actualizaciones: Dependabot abre los PR (menores y parches juntos los lunes, cada mayor aparte) y pasan por las mismas pruebas. Detalle en [MANTENIMIENTO.md](MANTENIMIENTO.md#actualización-de-dependencias).
- Para volver un paquete atrás: revertir el PR de Dependabot que lo subió (botón **Revert** en el PR). El `package-lock.json` vuelve con él.

## Volver a una versión estable

Primero, saber qué se rompió. En la mayoría de los casos alcanza con volver **la página**: la base no se toca y no se pierde nada.

### A. Solo la página (lo más común)

1. **¿Anda con la base de hoy?** Actions → **Compatibilidad de una versión** → Run workflow → escribir la versión estable (por ejemplo `v2026.12.30`). Tarda unos 10 minutos. Si da verde, seguir. Si da rojo, ir a B.
2. **Volver en Cloudflare (inmediato):** dash.cloudflare.com → Workers & Pages → el Worker (`tablero-contable-definitivo` para prueba, `tablero-contable-definitivo-produccion` para producción) → **Deployments** → la publicación de esa fecha → tres puntos → **Rollback**.
3. Recargar el tablero (Ctrl + F5) y mirar **Estado del sistema**.
4. Corregir con un PR nuevo. Ojo: el próximo cambio que se una a `main` publica todo `main` de nuevo, también lo que se quiso sacar. Si hay que sacarlo de `main`: en el PR que lo trajo, botón **Revert** → se abre un PR que lo deshace → unirlo con las pruebas en verde.

### B. La página y la lógica de la base

Cuando el problema está en una función, una regla de seguridad o un disparador de la base.

1. Actions → **Vuelta de la base** → Run workflow → escribir la versión estable. El trabajo:
   - hace un **simulacro** en bases descartables: base de hoy con datos → vuelta a esa versión → comprueba que la lógica quedó igual a la de esa versión y que **los datos no cambiaron** → corre las pruebas de base de esa versión → vuelve hacia adelante y corre las pruebas de hoy;
   - arma el archivo **vuelta-sql** (abajo, en Artifacts).
2. El archivo devuelve funciones, permisos, políticas de seguridad, disparadores y vistas a como eran. **No borra tablas, columnas ni filas:** lo que se agregó después queda, y la versión anterior no lo usa. Al final del archivo dice qué queda sin tocar.
3. Se aplica como una **migración nueva** (regla 2: nunca se edita una vieja): el archivo va a `supabase/migrations` con la versión que quede en prueba, en un PR, como cualquier cambio. Primero en prueba, revisar, y después en producción con el paso a paso de PUBLICAR.md.
4. Volver la página como en A.
5. Más adelante, la corrección definitiva va en otra migración nueva (que vuelve a definir lo que haga falta).

### C. Se perdieron o se dañaron datos

Ni A ni B recuperan datos. Se restaura el respaldo de Drive ([supabase/RESPALDO.md](supabase/RESPALDO.md)): lo cargado después de esa copia se pierde y hay que volver a cargarlo. Primero en una base aparte para comparar. Lo hace la ayuda técnica. Ver también [INCIDENTES.md](INCIDENTES.md).

### Simulacro hecho (30/12/2026)

- En bases descartables con los datos de las pruebas E2E (44 tablas, 2.273 filas), desde la versión de ese día (`32efa39`) se volvió a tres versiones anteriores: antes de "roles y aislamiento" (`ea1035b`), la del 29/12 a la noche (`05b5ce6`) y la primera revisión de la base (`069d512`). En las tres: lógica igual a la de esa versión, datos intactos, pruebas de esa versión en verde, y vuelta hacia adelante con las pruebas de hoy en verde.
- En **prueba** (`tablero-paris-prueba`), con sus datos reales (44 tablas, 3.895 filas), dentro de una transacción que se deshizo al final: vuelta a `ea1035b` y otra vez hacia adelante. Datos iguales antes, durante y después; lógica igual a `ea1035b` en la vuelta e igual a la de hoy al volver. Prueba quedó sin cambios.
- Volver la página atrás (A) se hace desde el panel de Cloudflare (cuenta del tablero). El control de compatibilidad corre la página anterior contra la base nueva en cada PR que trae migraciones.
