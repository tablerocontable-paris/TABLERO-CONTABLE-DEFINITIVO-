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

## Pendiente antes de producción: respaldo nocturno

Falta elegir **dónde** se guarda la copia de cada noche. Tiene que ser un lugar privado; el repositorio público no sirve, ni siquiera con la copia cifrada.

Para restaurar en producción hacen falta también los usuarios de ingreso (`auth.users` y `auth.identities`), que la copia nocturna tiene que incluir.
