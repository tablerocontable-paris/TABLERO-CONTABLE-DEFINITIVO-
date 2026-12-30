# Tablero Grupo París

Versión nueva del tablero de tareas, hecha desde cero.

**Toda la documentación, ordenada por tema: [DOCUMENTACION.md](DOCUMENTACION.md).** Qué cambió y cuándo: [CAMBIOS.md](CAMBIOS.md). Por qué se decidió así: [docs/DECISIONES.md](docs/DECISIONES.md). Instalar, probar y publicar: [INSTALAR.md](INSTALAR.md).

- **Página:** React + Vite + TypeScript, publicada en Cloudflare.
- **Base de datos y usuarios:** Supabase, con dos proyectos: prueba y producción.
- **Cambios de base:** en `supabase/migrations`, en orden y solo hacia adelante. Una migración que ya corrió no se edita: si hay que cambiar algo, va un archivo nuevo.

Cómo está organizado el código y dónde va cada cosa nueva: [ARQUITECTURA.md](ARQUITECTURA.md). Cada función y tabla de la base, qué recibe, qué devuelve y quién la usa: [docs/API.md](docs/API.md). En qué migración está la versión vigente de cada función: [supabase/FUNCIONES.md](supabase/FUNCIONES.md).

Ninguna clave ni secreto va en este repositorio. Los valores se cargan como variables en Cloudflare y en GitHub.

## Pantalla

- `src/config.ts`: proyecto de Supabase al que se conecta (hoy **prueba**). Solo la clave publicable, que es pública por diseño.
- Ingreso con código al correo (Supabase Auth). Solo entran los correos dados de alta en `personas`. Al pedir el enlace, la respuesta es la misma esté o no dado de alta el correo.
- `public/_headers`: política de contenido (solo scripts propios, conexión solo con Supabase), HTTPS obligatorio y sin marcos. Por eso la página no lleva scripts escritos adentro: lo que corre antes de la aplicación está en `public/arranque.js`.
- Cada cambio de una tarea pasa por las funciones de la base (`src/lib/datos.ts`): la pantalla no escribe directo en las tablas.
- Sistema visual aprobado: blanco y negro, color solo para estados (con ícono) y el ambiente de cada empresa (`src/lib/ambientes.ts`). Movimiento: spring con rebote 440 ms al entrar a una pantalla, 260 ms en piezas chicas; respeta "reducir movimiento" del sistema.

## Base de datos

| Migración | Qué hace |
|---|---|
| `organizacion_y_personas` | Áreas, empresas, marcas, sucursales, unidades, personas, roles, ausencias y traspasos |
| `catalogo_meses_y_trabajo` | Catálogo de tareas, programaciones, meses, tareas del mes, checklist, conciliaciones, firmas, hallazgos, comentarios, tiempos, pedidos, anotador, mejoras, vencimientos, accesos sin claves, historial y avisos |
| `quien_ve_que` | Seguridad por fila: jefe ve su área, supervisor su equipo, empleado lo suyo |
| `reglas_de_trabajo` | Mes cerrado congelado, lo que solo se agrega, ingreso solo con correos dados de alta y las acciones sobre una tarea |
| `apertura_y_cierre_de_mes` | Mes nuevo desde el catálogo, cierre que pasa las tareas sin terminar marcadas con su mes, fechas hábiles y apertura diaria automática |
| `historial` | Registro imborrable de cada alta, cambio y baja |
| `ajustes_de_seguridad` | Quien preparó no revisa (aunque sea el jefe), en revisión no se cambia nada, un jefe no toca a otro jefe ni a personas de otra área, y el jefe directo es de la misma área |
| `primera_ronda_correcciones` | Catálogo sin duplicados (lo que distingue cada caso va en la programación), peso y minutos por tarea mensual, reabrir con aviso, pedir revisión, tarea nueva suelta o mensual, ausencias que no se superponen |
| `cierre_de_mes_seguro` | No se cierra un mes antes de que termine ni fuera de orden; una tarea en revisión pasa al mes siguiente en revisión; avance por mes de trabajo (`avance_del_mes`) |
| `cierre_automatico_dia_1` | El mes se cierra solo el día 1 a las 00:20 (hora argentina); lo sin terminar pasa marcado "De <mes>" |
| `checklist_a_tareas_abiertas` | El checklist guardado en el catálogo llega a las tareas abiertas que no tenían |
| `auditoria_backend` | 11 errores del backend: jefes en círculo, equipos que cruzaban áreas, doble firma sin revisor, carrera en el cierre |
| `feriados_nacionales_2027` | Feriados nacionales 2027 (Ley 27.399); al cargarlos se corren los vencimientos |
| `revision_base_de_datos` | Fechas en hora argentina, mes cerrado imposible de reabrir, historial más liviano (solo lo que cambió) |
| `copia_de_respaldo` | La función que usa el respaldo nocturno a Google Drive (solo con la clave secreta) |
| `validaciones_y_api` | Funciones internas cerradas, largos máximos, mensajes claros, estados coherentes |
| `catalogo_sin_tildes` | El catálogo no acepta el mismo nombre con otras tildes o espacios |
| `baja_y_reparto` | Baja de una persona con aviso al jefe y panel para repartir lo que tenía (`repartir_baja`) |
| `seguridad_ingreso_y_limites` | Las cuentas se crean solo con el enlace al correo (nadie puede crear la de otro con una contraseña propia), la contraseña se pone recién con el correo confirmado y un límite de 30 por minuto a lo que cada persona escribe directo (comentarios, notas, pedidos, mejoras) |
| `rendimiento_reglas_por_tarea` | Reglas de quién ve los pasos, tiempos, comentarios e historial de una tarea, más rápidas con miles de tareas |
| `monitoreo_y_alertas` | Registro de fallas de la pantalla (sin correos ni claves), latido del respaldo, revisión de salud cada hora con alertas en la Bandeja de los administradores, estado del sistema y revisión de accesos |
| `ingreso_primera_vez` | La cuenta que crea Supabase al pedir el código por primera vez (con una contraseña al azar) se acepta; al confirmar el correo se borra cualquier contraseña previa, así la de un intruso deja de servir |
| `vencimientos_oficiales` | Calendario oficial por terminación de CUIT (ARCA, Comisión Arbitral, San Luis), vencimientos de cada empresa que se completan solos y tareas impositivas atadas a su impuesto, con su día de antes como respaldo |
| `calendario_y_avisos` | Pantalla Calendario (`calendario`): impuestos, Ganancias, cierres de mes y de ejercicio, ausencias y feriados según el rol; qué tareas toma cada reemplazo (`tareas_de_ausencia`, con las previstas de meses sin abrir) y recordatorios de calendario que cada uno elige (`avisos_calendario`), todos los días a las 8 en la Bandeja y por correo cuando se encienda |
| `logica_de_negocio` | Un día fijo que cae en fin de semana a fin de mes vence el hábil anterior (nunca en el mes siguiente); "Esperando a otro" y pasar la tarea a otra persona cortan el cronómetro; no se cargan dos traspasos de lo mismo con fechas que se pisan; el reemplazo de una ausencia tiene que estar activo |
| `peso_propuesto` | El peso que elige un empleado al crear una tarea mensual queda como propuesta (`peso_propuesto`) hasta que el jefe o su supervisor lo confirma con `fijar_peso`; mientras tanto la tarea lleva el peso de la definición. Jefe y supervisor lo aplican directo |
| `roles_y_aislamiento` | Un jefe o supervisor de otra área ya no puede cambiar el checklist del catálogo ni fijar pesos; las tareas de una ausencia las ven solo la persona, su reemplazo y quien la gestiona (también sin reemplazo cargado); solo el jefe o el supervisor del área que recibe carga un pedido a nombre de otro; una tarea del catálogo solo depende de otra de su misma área |
| `version_de_la_base` | `version_base()`: la página compara la migración que necesita con la que tiene la base y avisa si falta |
| `integridad_y_concurrencia` | Nada repetido (sin importar mayúsculas o tildes), nada que se pise con dos personas a la vez (turnos y exclusiones), todo o nada al guardar y aviso si otra persona guardó mientras tanto |
| `trazabilidad` | Los repartos de una baja en el historial; sellos del historial cada hora (alerta si alguien lo toca); `historial_de_cambios` para la pantalla Historial de cambios; descripción de cada función y tabla (arma docs/API.md) |

Reglas principales:

- Las tareas solo cambian con las funciones de la base (`iniciar_tarea`, `marcar_paso`, `terminar_tarea`, `terminar_en_cero`, `revisar_tarea`, `reasignar_tarea`, etc.). La pantalla no puede escribir directo en la tabla.
- **Terminar en cero:** una tarea sin movimiento (por ejemplo, una facturación por objetivo no cumplido) se termina con `terminar_en_cero` y un motivo obligatorio, que queda en la tarea y como comentario.
- **Cierre de mes:** `cerrar_periodo` lo hace el jefe. Las tareas sin terminar pasan al mes siguiente con `de_otro_mes` y `mes_origen_nombre` (vista `tareas_con_mes`). El mes cerrado queda congelado, también para el jefe; las correcciones van con `crear_tarea_anexa`.
- **Vencimientos oficiales:** la fecha de una tarea impositiva (ej. ASIENTO IVA) sale de `calendario_fiscal` según la terminación del CUIT de su empresa; un fin de semana se rechaza. Una fecha nueva o corregida se carga con `cargar_fecha_oficial` (jefe o administrador) y las tareas abiertas se corren solas. Si el mes no tiene fecha oficial cargada, la tarea usa su día de antes.
- **Mes nuevo limpio:** no trae comentarios, checklist marcado, fechas ni anotaciones del anterior.

## Pruebas

En cada cambio, GitHub levanta una base vacía, corre todas las migraciones y todos los archivos `supabase/tests/NN_*.sql` (uno nuevo entra solo). También corre tipos, pruebas de pantalla y armado, y controla que ninguna migración ya unida se haya editado. Las pruebas de base corren dentro de una transacción que se deshace: no dejan datos en ninguna base.

Además corren las pruebas de punta a punta con Playwright en Chromium, Firefox y WebKit, en un entorno igual a Supabase (base, ingreso, API y correo): ver [e2e/README.md](e2e/README.md), donde también están las pruebas de carga.

Para correrlas a mano contra una base vacía y descartable:

```
DATABASE_URL=postgres://... bash supabase/tests/correr_pruebas.sh
```

## Publicación y entornos

Prueba se publica sola en cada cambio de `main`; producción, solo desde la rama `produccion`. El paso a paso, los entornos y cómo se promueve un cambio están en [PUBLICAR.md](PUBLICAR.md). Versiones estables, reglas de las migraciones y cómo volver a una versión anterior: [VERSIONES.md](VERSIONES.md).

## Monitoreo y mantenimiento

Registro de errores, monitoreo cada 15 minutos, alertas, dependencias y auditorías: [MANTENIMIENTO.md](MANTENIMIENTO.md). Qué hacer si algo se rompe: [INCIDENTES.md](INCIDENTES.md).
