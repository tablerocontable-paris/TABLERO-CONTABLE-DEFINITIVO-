# Instalación y despliegue

Cómo preparar una computadora para trabajar en el código del tablero, probarlo y publicarlo.
**Para usar el tablero no hace falta instalar nada:** se abre en el navegador. Esto es para quien lo programa o lo mantiene.

> Las PC del trabajo no tienen permisos de administrador, así que no sirven para esto. Hace falta una PC propia, o trabajar en la nube (así se hizo hasta hoy: el código lo escribe y lo prueba Claude, GitHub lo verifica y Cloudflare lo publica).

## 1. Qué hace falta

| Programa | Para qué | Versión |
|---|---|---|
| Git | Bajar el código y subir cambios | Cualquiera reciente |
| Node.js | Armar y probar la página | **22** (la que dice `.node-version`) |
| PostgreSQL | Correr las pruebas de la base en la compu (opcional: GitHub las corre igual) | 16 o 17 |
| Docker | Pruebas de punta a punta en la compu (opcional: GitHub las corre igual) | Cualquiera reciente |

Cuentas (todas con el correo del tablero, ver [PUBLICAR.md](PUBLICAR.md#dónde-corre)): GitHub (organización `tablerocontable-paris`), Supabase y Cloudflare. Para programar alcanza con acceso al repositorio en GitHub.

En Windows, desde PowerShell (con permisos de administrador de esa PC):

```powershell
winget install --id Git.Git -e
winget install --id OpenJS.NodeJS.LTS -e
# Cerrar y volver a abrir PowerShell, y comprobar:
git --version
node --version   # tiene que decir v22.x
```

## 2. Bajar el código

```powershell
git clone https://github.com/tablerocontable-paris/tablero-contable-definitivo-.git
cd tablero-contable-definitivo-
npm ci
```

`npm ci` instala exactamente las versiones de `package-lock.json` (las mismas que usan GitHub y Cloudflare).

## 3. Ver la página en la compu

```powershell
npm run dev
```

Abre en http://localhost:5173 y se conecta a la base de **prueba** (nunca a producción: lo frena `vite.config.ts`). Para ingresar hace falta estar dado de alta en prueba, y que en Supabase (prueba) → Authentication → URL Configuration → Redirect URLs figure `http://localhost:5173`.

## 4. Probar antes de proponer un cambio

```powershell
npm run typecheck     # tipos
npm test              # pruebas de pantalla
npm run build         # tipos + pruebas + armado (lo mismo que corre Cloudflare antes de publicar)
```

Pruebas de la base, contra una base **vacía y descartable** (nunca prueba ni producción):

```bash
DATABASE_URL=postgres://usuario@localhost:5432/vacia bash supabase/tests/correr_pruebas.sh
```

Pruebas de punta a punta con Docker: [e2e/README.md](e2e/README.md).

## 5. Lo que se regenera solo (y GitHub controla)

| Qué | Cuándo | Cómo |
|---|---|---|
| [supabase/FUNCIONES.md](supabase/FUNCIONES.md) | Al agregar una migración | `node scripts/indice_funciones.mjs` |
| [docs/API.md](docs/API.md) | Al agregar o cambiar una función o tabla, o al usarla desde una pantalla nueva | Sobre una base armada con todas las migraciones (la de las pruebas): `DATABASE_URL=... node scripts/documentar_api.mjs`. Toda función o tabla pública lleva su `comment on` en la migración. |
| [CAMBIOS.md](CAMBIOS.md) | En cada PR | A mano: una línea arriba de todo, en palabras simples |

## 6. Variables y secretos

Ningún secreto va en el repositorio (es público). La clave publicable de Supabase no es secreta.

| Dónde | Variable | Qué es |
|---|---|---|
| Cloudflare, Worker de producción | `VITE_ENTORNO`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | A qué base apunta la página de producción (sin ellas, el armado falla) |
| GitHub → Settings → Variables | `PRODUCCION_PAGINA`, `PRODUCCION_SUPABASE_URL`, `PRODUCCION_CLAVE_PUBLICABLE` | Para que el monitoreo sume producción |
| Google Apps Script del respaldo | Propiedades del script | Dirección de la base y su **clave secreta** (solo ahí). Ver [supabase/RESPALDO.md](supabase/RESPALDO.md) |

## 7. Publicar (despliegue)

Resumen; el paso a paso está en [PUBLICAR.md](PUBLICAR.md) y las reglas de versiones en [VERSIONES.md](VERSIONES.md).

1. **Rama propia** desde `main` actualizado.
2. **Si cambia la base:** migración nueva en `supabase/migrations` (solo agrega; nunca se edita una ya unida), aplicada primero en **prueba**, con el nombre de archivo igual a la versión que quedó en prueba.
3. **PR** a `main` con CAMBIOS.md al día. GitHub corre tipos, pruebas de pantalla, pruebas de base, de punta a punta en 3 navegadores, compatibilidad con la página publicada y controles de documentación.
4. **Unir con squash** cuando todo está en verde: Cloudflare publica **prueba** sola.
5. **Producción:** marcar una versión estable, respaldo, aplicar en producción las migraciones que falten **en orden**, y PR de `main` a `produccion` ([PUBLICAR.md](PUBLICAR.md#cómo-se-pasa-a-producción)).
6. **Si algo sale mal:** volver la página atrás en Cloudflare (inmediato) y, si hace falta, la lógica de la base con el trabajo "Vuelta de la base" ([VERSIONES.md](VERSIONES.md#volver-a-una-versión-estable)).

### Primera instalación de producción

Una sola vez, cuando se active: [PUBLICAR.md → Configuración inicial de producción](PUBLICAR.md#configuración-inicial-de-producción-una-sola-vez-cuando-se-active) (reanudar el proyecto de Supabase, aplicar todas las migraciones, URL del ingreso, correo propio, respaldo, monitoreo y el Worker de Cloudflare).
