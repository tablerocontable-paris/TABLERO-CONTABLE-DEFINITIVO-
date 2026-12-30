# Pruebas de punta a punta (E2E), seguridad, carga y navegadores

Un entorno descartable con las **mismas piezas que Supabase en la nube**, sin cuentas ni claves reales:

| Pieza | Imagen | Para qué |
|---|---|---|
| Base | `postgres:17` | La misma versión que tablero-paris-prueba. Corre las migraciones del repo desde cero. |
| Ingreso | `supabase/gotrue:v2.201.0` | El servicio de ingreso de Supabase, la misma versión que usa prueba (misma última migración de su esquema). |
| Datos | `postgrest/postgrest:v12.2.12` | La API de datos de Supabase. |
| Correo | `axllent/mailpit` | Recibe los correos de ingreso para que la prueba lea el enlace o el código. |
| Pruebas | `mcr.microsoft.com/playwright:v1.66.1-noble` | Chromium, Firefox y WebKit. Sirve la página con `public/_headers` y hace de puerta de entrada (`e2e/servidor.mjs`). |

Nada de esto toca prueba ni producción. Los datos son de `e2e/base/datos.sql`: correos `@prueba.invalid`.

## Correr

Hace falta Docker y Node 22.

```
bash e2e/levantar.sh          # base vacía -> ingreso -> migraciones -> datos -> API
bash e2e/correr.sh            # todas: flujos en 3 navegadores + pantallas en 3 navegadores x 4 tamaños
bash e2e/correr.sh --project=flujos-firefox
docker compose -f e2e/docker-compose.yml down -v   # bajar todo
```

En GitHub corre solo en cada cambio (trabajo `e2e` de `.github/workflows/ci.yml`, un navegador por máquina).
Si falla, el informe de Playwright queda como archivo adjunto de la corrida.

## Qué se prueba

- `pruebas/flujos/ingreso.spec.ts`: contraseña, primera vez con el enlace del correo (crear contraseña, bienvenida, recorrido), correo no dado de alta (misma respuesta, sin correo), intruso que crea la cuenta de otro, cerrar sesión.
- `pruebas/flujos/tareas.spec.ts`: checklist y terminar, terminar en cero con motivo, comentarios (texto con código no se ejecuta, no se borra ni edita), tarea nueva, doble firma.
- `pruebas/flujos/mes.spec.ts`: cierre de mes con confirmación escrita, lo sin terminar pasa marcado, mes congelado y sin reabrir; el mes en curso no se cierra antes de terminar.
- `pruebas/flujos/equipo.spec.ts`: alta, baja con reparto parejo y aviso, ausencia con reemplazo.
- `pruebas/flujos/seguridad.spec.ts`: sin sesión no se lee ni se llama nada, cada rol ve lo suyo (también pidiendo filtros o tablas embebidas), funciones de jefe, accesos falsificados o vencidos, inyección, límite de 30 por minuto, política de contenido.
- `pruebas/pantallas.spec.ts`: las 18 pantallas en PC (1920), notebook (1366), tablet (820) y celular (390): sin desbordes, sin textos cortados, sin errores en la consola, menú correcto, ficha dentro de la pantalla.

## Carga (k6)

Con el entorno levantado:

```
cd e2e
docker compose exec -T base psql -U postgres -q < carga/datos_carga.sql
docker compose exec -T base psql -U postgres -At < carga/exportar_usuarios.sql > carga/usuarios.json
docker compose exec -T base psql -U postgres -At -c "select json_agg(pe.id) from periodos pe join areas a on a.id=pe.area_id where a.nombre='Contabilidad Carga' and pe.estado='abierto'" > carga/periodos.json
docker update --cpus 1 --memory 512m --memory-swap 512m tablero-e2e-base-1     # tamaño del plan gratis
docker run --rm --network tablero-e2e_default -v "$PWD/carga:/carga" -w /carga grafana/k6:1.4.2 run carga.js
docker run --rm --network tablero-e2e_default -v "$PWD/carga:/carga" -w /carga -e PAUSA=0 -e MINUTOS=1 grafana/k6:1.4.2 run carga.js   # pico
docker run --rm --network tablero-e2e_default -v "$PWD/carga:/carga" -w /carga grafana/k6:1.4.2 run ingresos.js   # 50 ingresos a la vez
```

`carga.js`: 300 personas (1 jefe, 10 supervisores, 289 empleados, 11.560 tareas) con el mismo uso que la página:
arranque, Hoy, fichas con checklist y comentarios, marcar pasos, y pausas de 5 a 15 segundos.
