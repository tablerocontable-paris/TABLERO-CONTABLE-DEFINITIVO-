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

## Crecer

- **Más personas y tareas:** cada persona lee solo su área; las tareas se leen en páginas de 1000 ordenadas por id y el tablero dibuja 60 tarjetas por columna. La seguridad por fila de la base limita lo que cada uno puede leer.
- **Más áreas:** el modelo ya las tiene (áreas, membresías, selector de área en el lateral). Una área nueva se da de alta en la base; la página no cambia.
- **Más pantallas:** se bajan aparte (`lazy`), así la primera carga no crece.
