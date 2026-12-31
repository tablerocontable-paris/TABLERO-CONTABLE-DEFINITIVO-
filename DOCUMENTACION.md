# Documentación del tablero

Todo lo escrito sobre el tablero, ordenado por lo que uno quiere saber. Empezá por acá.

## Si no programás

| Quiero saber... | Dónde |
|---|---|
| Qué es el tablero y cómo funciona por dentro, en general | [README.md](README.md) |
| Qué cambió y cuándo | [CAMBIOS.md](CAMBIOS.md) |
| Por qué se decidió hacerlo así | [docs/DECISIONES.md](docs/DECISIONES.md) |
| Quién hizo qué dentro del tablero (una tarea, un cierre, una baja) | Pantalla **Historial de cambios** (jefe y administrador), menú Área |
| Qué hacer si algo deja de andar | [INCIDENTES.md](INCIDENTES.md) |
| Qué escribir después de una caída (sin culpables) | [docs/ANALISIS_DE_CAIDAS.md](docs/ANALISIS_DE_CAIDAS.md) |
| Qué se controla solo y qué hay que revisar cada mes | [MANTENIMIENTO.md](MANTENIMIENTO.md) |
| Dónde corre, cuánto cuesta (nada) y los límites de los planes gratis | [PUBLICAR.md](PUBLICAR.md) |
| Cómo se recuperan los datos si se pierden | [supabase/RESPALDO.md](supabase/RESPALDO.md) |

## Si programás o mantenés el tablero

| Tema | Dónde |
|---|---|
| Preparar una compu, probar y publicar | [INSTALAR.md](INSTALAR.md) |
| Cómo está organizado el código y dónde va cada cosa nueva | [ARQUITECTURA.md](ARQUITECTURA.md) |
| API de la base: cada función y tabla, qué recibe, qué devuelve y quién la puede usar | [docs/API.md](docs/API.md) (se genera solo) |
| En qué migración está la versión vigente de cada función | [supabase/FUNCIONES.md](supabase/FUNCIONES.md) (se genera solo) |
| Publicación, entornos y paso a producción | [PUBLICAR.md](PUBLICAR.md) |
| Versiones estables, reglas de las migraciones y volver atrás | [VERSIONES.md](VERSIONES.md) |
| Pruebas de punta a punta, carga y navegadores | [e2e/README.md](e2e/README.md) |
| Monitoreo, alertas, dependencias y auditorías | [MANTENIMIENTO.md](MANTENIMIENTO.md) |
| Respaldo nocturno y restauración | [supabase/RESPALDO.md](supabase/RESPALDO.md) |
| Plan original y diseño aprobado | [Plan del tablero](https://claude.ai/artifact/1zcycfQvHWkwkBBd8cthzS) |

## Trazabilidad: dónde queda registrado cada cosa

| Qué | Dónde queda | ¿Se puede borrar? |
|---|---|---|
| Cada alta, cambio y baja dentro del tablero (quién, cuándo, antes y después) | Tabla `historial`, pantalla Historial de cambios | No. Nadie lo puede editar ni borrar, tampoco el administrador. Se sella cada hora: si alguien con acceso total lo tocara, salta una alerta |
| Repartos de una baja | `reasignaciones_baja` y `historial` | No |
| Comentarios, firmas y cambios de clave de accesos | Sus tablas (solo admiten agregar) y `historial` | No |
| Ingresos al tablero | Supabase → Authentication → registros (1 día en el plan gratis); último ingreso de cada uno en Estado del sistema → Revisión de accesos | Los guarda Supabase |
| Fallas de la pantalla | Estado del sistema (30 días) | Se limpian solas a los 30 días |
| Cambios del código y de la base | GitHub: cada PR y su commit en `main`, [CAMBIOS.md](CAMBIOS.md), Releases | No (la historia de `main` está protegida) |
| Decisiones | [docs/DECISIONES.md](docs/DECISIONES.md) | No se borran: se reemplazan con una nueva |
| Publicaciones de la página | Cloudflare → Worker → Deployments | Las guarda Cloudflare |

## Reglas para que la documentación no se desactualice

- Cada PR actualiza lo que toca: su línea en CAMBIOS.md (GitHub lo exige), una decisión nueva en DECISIONES.md si cambia algo de fondo, y la guía del tema si cambia un paso.
- La API y el índice de funciones se generan desde las migraciones; GitHub falla si quedaron viejos o si una función o tabla pública no tiene descripción.
- Todo en castellano y pensado para que lo entienda alguien que no programa; el detalle técnico va después.
