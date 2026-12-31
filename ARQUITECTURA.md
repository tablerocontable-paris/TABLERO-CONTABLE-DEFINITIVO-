# Cómo está armado el código

Guía para quien tenga que cambiar o agregar algo. Lo visual y el comportamiento aprobados están en el [README](README.md); acá va la organización.

## Capas de la página (`src/`)

```
pantallas/   una carpeta por pantalla del menú, más Marco (lateral y encabezado), Ficha (panel de una tarea) y NuevaTarea
   ↓ usa
ui/          piezas que se reutilizan en varias pantallas: chips, filtros, ventanas, avisos, buscador, foco del teclado
   ↓ usa
lib/         datos y reglas sin pantallas: conexión con Supabase, sesión, tareas, fechas, estados, menú, caché
```

Regla: **una capa de abajo nunca importa a una de arriba** (lib no conoce ui ni pantallas; ui no conoce pantallas). Lo controla `src/arquitectura.test.ts` en cada cambio. Si una pieza de `lib/` necesita mostrar una pantalla (como la sesión, que muestra el ingreso o la bienvenida), la recibe de `App.tsx` en vez de importarla.

| Archivo | Para qué |
|---|---|
| `lib/supabase.ts` | Cliente liviano (solo ingreso y datos), reintentos, sesión vencida, registro de fallas del servidor |
| `lib/sesion.tsx` | Quién ingresó, su área, rol, empresas y meses abiertos; cierre por inactividad |
| `lib/datos.ts` | Lecturas que usan varias pantallas (tareas, personas del área, fechas de cierre, bajas pendientes) y **todas las acciones sobre una tarea** (`acciones`), que pasan por las funciones de la base |
| `lib/estados.ts` | Estados de una tarea como se muestran: vencida, por vencer, abiertas, texto de vencimiento, mes anterior, y el **mes en curso** (`periodoEnCurso`, la misma regla que `periodo_actual` de la base: nunca `periodos[0]`) |
| `lib/ambientes.ts` | Color y tinte de cada empresa |
| `lib/navegacion.ts` | El menú (una sola lista para el lateral, el celular y el buscador) y qué ve cada rol |
| `lib/fechas.ts`, `lib/texto.ts` | Fechas en hora argentina, nombres de meses, importes, búsqueda sin tildes |
| `lib/cache.ts` | Lo ya leído queda en memoria de la pestaña 30 s (personas del área: 5 min) |
| `ui/piezas.tsx` | Chip de estado, etiqueta de empresa, filtro por empresa, insignia "De noviembre", avatar, progreso, peso, campos de clave y fecha |
| `ui/Ventana.tsx` | Ventana con foco atrapado y salida suave; `VentanaTexto` para pedir un motivo |

## Dónde va cada cosa nueva

- **Una pantalla nueva:** archivo en `pantallas/`, una línea en el menú (`lib/navegacion.ts`, con `solo` o `soloAdmin` si es restringida) y un `case` en `Pantallas` de `App.tsx` (con `lazy` si no es de todos los días). La pantalla arma su contenido dentro de `<Marco activo="id" …>`. La base vuelve a validar el permiso: ocultar del menú no alcanza como seguridad.
- **Una lectura de la base:** si la usa una sola pantalla, puede quedar en esa pantalla. Si la usan dos o más, va a `lib/datos.ts` (así no se lee lo mismo de dos formas distintas).
- **Un cambio sobre una tarea:** siempre una función de la base (`supabase/migrations`) y su entrada en `acciones` de `lib/datos.ts`. La pantalla nunca escribe directo en la tabla de tareas.
- **Una pieza visual que aparece en dos pantallas:** a `ui/`. Si son reglas o cálculos sin dibujo, a `lib/`.
- **Un texto o lista que se repite** (meses, roles, estados): una sola vez en `lib/`, importada donde haga falta.

## Base de datos (`supabase/`)

- `migrations/`: en orden y solo hacia adelante. Una migración ya unida no se edita (lo controla GitHub); una corrección va en un archivo nuevo que vuelve a definir la función. Una migración solo agrega: no puede romper la página publicada (reglas y controles en [VERSIONES.md](VERSIONES.md#migraciones-de-la-base)).
- Por eso una función puede estar definida varias veces. **La versión que vale es la última**, y [supabase/FUNCIONES.md](supabase/FUNCIONES.md) dice en qué archivo está cada una. Al agregar una migración: `node scripts/indice_funciones.mjs` (GitHub avisa si quedó desactualizado).
- `tests/`: un archivo por tema, corren todos en cada cambio contra una base vacía.
- **Descripción de cada función y tabla pública:** un `comment on` en la migración que la crea o la cambia. Con eso se arma [docs/API.md](docs/API.md) (`scripts/documentar_api.mjs`); GitHub falla si algo queda sin descripción o si el archivo quedó viejo.

## Crecer

- **Más personas y tareas:** cada persona lee solo su área; las tareas se leen en páginas de 1000 ordenadas por id y el tablero dibuja 60 tarjetas por columna. La seguridad por fila de la base limita lo que cada uno puede leer.
- **Más áreas:** el modelo ya las tiene (áreas, membresías, selector de área en el lateral). Una área nueva se da de alta en la base; la página no cambia.
- **Más pantallas:** se bajan aparte (`lazy`), así la primera carga no crece.

## Integridad de datos y dos personas a la vez

Lo que tiene que ser único o no superponerse lo frena **la base**, no la pantalla (revisión del 30/12/2026, punto 5):

- **Nada repetido:** empresas, sucursales, unidades, áreas, marcas, obligaciones y definiciones del catálogo no se repiten aunque cambien mayúsculas, tildes o espacios (índices sobre `privado.clave_nombre`). Una misma tarea programada dos veces igual (persona, empresa, referencia, regla, día y meses) tampoco.
- **Nada que se pise:** ausencias, traspasos y roles de una persona en el área tienen una restricción de exclusión por fechas, además del control con el aviso claro.
- **Relaciones dentro del área:** una tarea no puede quedar atada a una definición, una tarea de origen o una programación de otra área (`privado.tareas_relaciones`).
- **Turnos:** los controles que leen antes de grabar toman un turno (`pg_advisory_xact_lock`) para que dos cargas a la vez no pasen las dos: por persona en ausencias, traspasos y roles (`privado.turno_por_persona`), por área en los cambios de jefe directo, por persona en el cronómetro y por definición en las programaciones. Las acciones sobre una tarea ya bloquean la fila (`privado.tarea_para_cambiar`).
- **Todo o nada:** lo que se guarda en dos partes es una sola función de la base (definición del catálogo + checklist: `guardar_tarea_tipo`; acceso + titulares: `crear_acceso`; pesos del primer ingreso: `fijar_pesos`). Si una parte falla, no queda nada a medias. Regla para lo nuevo: si una pantalla necesita dos escrituras seguidas, va una función.
- **No pisar a otro:** la conciliación y la definición del catálogo mandan lo que tenían al abrir (`p_leida_el`, `p_version`); si otra persona guardó en el medio, la base no pisa y avisa (error con `hint = 'conflicto'`, `esConflicto` en `lib/supabase.ts`).
- **Nunca dos veces (clave por acción):** cada cambio que manda la página lleva una clave única dentro de `X-Client-Info` (`conClave` en `lib/supabase.ts`). Antes de cada pedido, la base la anota (`privado.antes_de_cada_pedido`, `pgrst.db_pre_request`) en la misma transacción: si la red se corta y la página repite el pedido, la segunda vez contesta 409 `ya_aplicada` y la página lo toma como hecho; si el primero había fallado, su clave se deshace con él. Regla para lo nuevo: los cambios van siempre por `fetchTablero` (el cliente `supabase`), nunca con un `fetch` suelto.
- **Cambios en lote:** varias tareas a la vez van por `cambiar_en_lote`, que llama a la misma función de siempre por cada una (mismos permisos) dentro de una sola transacción: si una falla, no cambia ninguna.
- **Interruptores:** una función nueva se puede prender solo para un área o una persona (`interruptores`, `mis_interruptores`, `useInterruptor` en `lib/interruptores.ts`). La persona gana sobre el área y el área sobre el valor de siempre.
- **Tipos de la base:** `lib/base.types.ts` se genera desde la base de prueba; `supabase.rpc` y `supabase.from` solo aceptan nombres que existen. Regla para lo nuevo: después de cada migración, regenerar los tipos en la misma rama (MANTENIMIENTO.md).
- **Pantalla al día:** después de cualquier cambio en la base se vacía lo guardado en memoria (`cambiaDatos` en `lib/supabase.ts`), así otra pantalla no muestra datos viejos. Los choques que frena la base se explican sin texto técnico (`textoError`).
- **Pruebas:** `supabase/tests/16_pruebas_integridad.sql` y `16_carreras.sh`, que abre dos conexiones de verdad y carga lo mismo a la vez.

## Trazabilidad: quién hizo qué

Revisión del 30/12/2026, punto 6. Detalle de dónde queda cada registro en [DOCUMENTACION.md](DOCUMENTACION.md#trazabilidad-dónde-queda-registrado-cada-cosa).

- **Todo queda en el historial:** cada tabla de `public` tiene el disparador `historial` (`privado.registrar_historial`), que guarda quién, cuándo, la fila y, en un cambio, solo los campos que cambiaron con su antes y su después. Quedan afuera `historial`, `historial_sellos` y `avisos` (la Bandeja). **Una tabla nueva lleva su disparador** en la misma migración: si no, falla `supabase/tests/17_pruebas_trazabilidad.sql` y la revisión de salud abre una alerta.
- **Imborrable:** `historial` (y los comentarios, firmas, cambios de clave, repartos y sellos) tienen el disparador `solo_agregar`, que rechaza editar, borrar o vaciar, también a la clave secreta. La página solo puede leer.
- **Sellado:** quien tenga acceso total a la base podría apagar esos disparadores. Para que eso no pase sin que se note, la revisión de salud de cada hora sella lo registrado hace más de una hora: `historial_sellos` guarda la huella SHA-256 de cada tramo encadenada con la anterior (`privado.sellar_historial`). `privado.verificar_historial` la vuelve a calcular (todo a las 4 de la mañana; los últimos dos días, cada hora); si no coincide, falta una fila o se cortó la cadena, salta la alerta "el historial de cambios tiene un problema". La copia nocturna a Drive se lleva los sellos, así una copia vieja sirve para comprobar que nadie reescribió también los sellos.
- **Consulta:** `historial_de_cambios()` lo devuelve en palabras (qué, de qué tarea o persona, campo: antes → después, nombres en vez de códigos) para la pantalla Historial de cambios: el jefe ve su área y el administrador todo. `auditoria_del_historial()` (administrador) muestra los sellos y la verificación completa.

