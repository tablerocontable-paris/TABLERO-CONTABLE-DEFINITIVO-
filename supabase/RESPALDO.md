# Respaldo y recuperación de la base

## Qué hay hoy

- El plan gratis de Supabase **no guarda copias que se puedan restaurar** (las copias diarias son de los planes pagos). Supabase recomienda que los proyectos gratis saquen su propia copia y la guarden fuera.
- La estructura está entera en `supabase/migrations`: con ellas se arma la base desde cero en minutos. Lo que hay que respaldar son los **datos**.

## Recuperación probada (29/12/2026, base de prueba)

1. Copia de todos los datos de tablero-paris-prueba (36 tablas, 1.122 filas de historial) sacada por la API.
2. Base nueva y vacía armada solo con las migraciones del repo.
3. Carga de la copia con `respaldo/restaurar_copia.py` (sin disparadores, para no duplicar historial ni recalcular nada).
4. Verificación con `respaldo/verificar_restauracion.sql`: las 36 tablas quedaron **idénticas** a la copia, fila por fila, y **ninguna** referencia rota.
5. Las pruebas 02 y 03 pasan sobre la base restaurada. La 01 falla solo porque prueba tiene habilitados dominios de correo de prueba (`gmail.com`, `prueba.invalid`), que se sacan antes de producción.

Las copias con datos **nunca** van a este repositorio: es público.

## Respaldo nocturno en Google Drive

- **Dónde:** carpeta privada «Respaldos tablero (privado)» del Drive de la cuenta del tablero, sin compartir. Elegido por vale el 29/12/2026.
- **Cómo:** `respaldo/google_drive_respaldo.gs` (Google Apps Script, en esa misma cuenta) llama todas las noches a las 03:00 de Argentina a la función `copia_de_respaldo()` de la base, guarda la copia comprimida (`respaldo-tablero-AAAA-MM-DD.json.gz`) y manda a la papelera las de más de 30 días. La copia va directo de Supabase a Drive: nunca pasa por GitHub.
- **Quién puede sacar la copia:** solo la clave secreta del proyecto, que se guarda en las propiedades del Apps Script. Ningún usuario del tablero puede llamar a la función (prueba 10 de `tests/03_pruebas_base_de_datos.sql`).
- **Tamaño hoy (prueba):** 1,2 MB sin comprimir, ~100 KB comprimida.
- **Usuarios de ingreso:** solo id y correo, nunca contraseñas. En un proyecto nuevo cada persona entra con «Olvidé mi contraseña» y la base la vuelve a vincular por su correo.
- **Probado (29/12/2026):** la salida de `copia_de_respaldo()` de prueba, comprimida igual que en Drive, se restauró en una base nueva: 36 tablas idénticas y ninguna referencia rota.

- **Sellos del historial:** la copia incluye `historial_sellos` (las huellas del historial, ver ARQUITECTURA.md → Trazabilidad). Si alguna vez salta la alerta "el historial de cambios tiene un problema", una copia de antes de esa fecha permite comprobar qué se tocó: sus sellos tienen que coincidir con los de la base, y el historial de la copia, con el de la base, fila por fila, hasta el último sello de la copia.

### Restaurar una copia de Drive

1. Bajar el archivo `respaldo-tablero-AAAA-MM-DD.json.gz` de la carpeta.
2. Armar una base vacía con `supabase/migrations` (o un proyecto nuevo de Supabase).
3. `python3 supabase/respaldo/restaurar_copia.py respaldo-tablero-AAAA-MM-DD.json.gz restaurar.sql`
4. `psql "$BASE_NUEVA" -v ON_ERROR_STOP=1 -f restaurar.sql`
5. `psql "$BASE_NUEVA" -f supabase/respaldo/verificar_restauracion.sql` y después borrar `public._copia_original`.
