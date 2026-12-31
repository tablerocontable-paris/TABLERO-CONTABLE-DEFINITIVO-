# API de la base: funciones y tablas que usa la página

Generado por `node scripts/documentar_api.mjs` desde una base armada con todas las migraciones. No se edita a mano:
las descripciones son los `comment on` de las migraciones y GitHub verifica en cada cambio que este archivo esté al día
y que nada quede sin descripción. Índice de dónde está definida cada función: [supabase/FUNCIONES.md](../supabase/FUNCIONES.md).

## Cómo se usa

- La página habla con la base por la API de Supabase (PostgREST) con la **clave publicable** y la sesión de la persona.
- **Funciones:** `supabase.rpc('nombre', { p_parametro: valor })`. Los cambios sobre una tarea van siempre por una función: la página no escribe directo en `tareas`.
- **Tablas:** `supabase.from('tabla').select(...)`. La seguridad por fila decide qué filas ve cada uno; la columna "Desde la página" dice qué operaciones tiene permitidas el rol con sesión.
- **Errores:** las funciones responden con un mensaje en castellano para mostrar tal cual (`textoError` en `src/lib/supabase.ts`). Código `42501` = no tiene permiso; `23505`/`23P01` = repetido o superpuesto; `hint = conflicto` = otra persona guardó mientras tanto.
- Sin sesión no se puede usar nada (ninguna función ni tabla está abierta al rol anónimo).

## Funciones que usa la página (87)

### `agregar_partida`

Agrega una partida que explica la diferencia de una conciliación (fecha, comprobante, descripción, importe con signo y tipo). Si la tarea estaba firmada, las firmas se caen.

- **Recibe:** `p_tarea uuid, p_fecha date, p_comprobante text, p_descripcion text, p_importe numeric, p_tipo tipo_partida`
- **Devuelve:** `uuid`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `pantallas/FichaControl.tsx`
- **Definida en:** `20261231151724_control_y_auditoria`

### `anular_tarea`

Anula una tarea del mes con un motivo obligatorio (jefe o supervisor). No se borra: queda anulada y en el historial.

- **Recibe:** `p_tarea uuid, p_motivo text`
- **Devuelve:** `void`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `lib/datos.ts`
- **Definida en:** `20261229180038_validaciones_y_api`

### `asignar_pedido`

Jefe o supervisor: cambia a quién le toca un pedido y le avisa.

- **Recibe:** `p_pedido uuid, p_persona uuid`
- **Devuelve:** `void`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `pantallas/Pedidos.tsx`
- **Definida en:** `20261231190243_equipos_y_pedidos`

### `atar_mejora`

Fija a qué definiciones del catálogo afecta una mejora (jefe o supervisor).

- **Recibe:** `p_mejora uuid, p_tareas_tipo uuid[]`
- **Devuelve:** `integer`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `pantallas/Mejoras.tsx`
- **Definida en:** `20261231153751_cierre_y_mejora_continua`

### `auditoria_del_historial`

Administrador: cuántos registros tiene el historial, sus sellos, la verificación completa (si algo sellado cambió) y si alguna tabla dejó de registrar.

- **Recibe:** nada
- **Devuelve:** `jsonb`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `pantallas/Historial.tsx`
- **Definida en:** `20261230193859_trazabilidad`

### `avance_del_mes`

Avance de un mes por empresa: cada tarea una sola vez, con su estado final aunque se haya terminado en un mes posterior. Respeta lo que cada uno puede ver.

- **Recibe:** `p_periodo uuid`
- **Devuelve:** `TABLE(empresa_id uuid, total integer, terminadas_en_el_mes integer, terminadas_despues integer, en_cero integer, sin_terminar integer, anuladas integer)`
- **Quién:** con sesión; la función controla el rol (corre con los permisos de quien la usa)
- **La usa:** `lib/supabase.ts`, `pantallas/Cierre.tsx`
- **Definida en:** `20261228203655_cierre_de_mes_seguro`

### `avance_objetivos`

Objetivos de un trimestre con su valor actual, el del trimestre anterior y si se cumple (menos es mejor), calculados con los datos del tablero.

- **Recibe:** `p_area uuid, p_anio smallint, p_trimestre smallint`
- **Devuelve:** `TABLE(id uuid, indicador indicador_objetivo, empresa_id uuid, meta numeric, descripcion text, actual numeric, anterior numeric, cumple boolean)`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `pantallas/MejoraContinua.tsx`
- **Definida en:** `20261231153751_cierre_y_mejora_continua`

### `bajas_del_area`

Bajas de un área con lo que falta repartir de cada una (jefe del área o administrador).

- **Recibe:** `p_area uuid`
- **Devuelve:** `TABLE(id uuid, persona_id uuid, persona_nombre text, rol rol_area, dada_el timestamp with time zone, efectiva_el date, dada_por_nombre text, pendientes integer, repartida_el timestamp with time zone, volvio boolean)`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `lib/datos.ts`, `lib/supabase.ts`, `pantallas/Bajas.tsx`
- **Definida en:** `20261229180257_baja_y_reparto`

### `buscar_en_el_area`

Buscador (Ctrl + K): nombre, detalle, comentarios y pasos de las tareas que la persona puede ver, sin tildes y aceptando errores de tipeo.

- **Recibe:** `p_area uuid, p_texto text, p_limite integer`
- **Devuelve:** `TABLE(id uuid, nombre text, empresa_id uuid, mes_nombre text, periodo_id uuid, estado text, donde text, fragmento text, puntaje real)`
- **Quién:** con sesión; la función controla el rol (corre con los permisos de quien la usa)
- **La usa:** `lib/supabase.ts`, `ui/Buscador.tsx`
- **Definida en:** `20261231190750_base_para_crecer`

### `calendario`

Pantalla Calendario: vencimientos impositivos, Ganancias, cierres de mes y de ejercicio, ausencias y feriados entre dos fechas, según lo que puede ver cada uno.

- **Recibe:** `p_desde date, p_hasta date`
- **Devuelve:** `TABLE(tipo text, fecha date, hasta date, titulo text, detalle text, empresa_id uuid, persona_id uuid, ref uuid)`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `App.tsx`, `lib/navegacion.ts`, `lib/supabase.ts`, `pantallas/Calendario.tsx`, `pantallas/Ficha.tsx`, `ui/Atajos.tsx`
- **Definida en:** `20261229210752_calendario_y_avisos`

### `cambiar_en_lote`

Cambia hasta 200 tareas juntas (urgente, no urgente, en curso, pendiente o reasignar) con los mismos controles de siempre: todo o nada.

- **Recibe:** `p_tareas uuid[], p_accion text, p_valor text`
- **Devuelve:** `integer`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `pantallas/Tablero.tsx`
- **Definida en:** `20261231190750_base_para_crecer`

### `cambiar_interruptor`

El jefe del área (o el administrador) prende o apaga una función para el área o para una persona; null la vuelve al valor de siempre.

- **Recibe:** `p_clave text, p_area uuid, p_persona uuid, p_encendido boolean`
- **Devuelve:** `void`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `pantallas/FuncionesArea.tsx`
- **Definida en:** `20261231190750_base_para_crecer`

### `cambiar_membresia`

Cambia el rol de una persona en un área y su jefe directo (jefe del área o administrador). Controla que nadie quede a cargo de su propio jefe.

- **Recibe:** `p_persona uuid, p_area uuid, p_rol rol_area, p_jefe_directo uuid`
- **Devuelve:** `void`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `pantallas/Administracion.tsx`
- **Definida en:** `20261229180038_validaciones_y_api`

### `capacidad_contra_carga`

Por persona: horas disponibles en el rango (días hábiles menos ausencias, por las horas semanales) contra los minutos estándar que le faltan a lo que tiene abierto y vence en el rango (o sin fecha). El jefe ve a todos; el supervisor, a su equipo.

- **Recibe:** `p_area uuid, p_desde date, p_hasta date`
- **Devuelve:** `TABLE(persona_id uuid, horas_semana numeric, dias_habiles integer, dias_ausente integer, horas_disponibles numeric, tareas integer, sin_estandar integer, horas_carga numeric, porcentaje integer, se_pasa boolean)`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `pantallas/Carga.tsx`, `pantallas/Ficha.tsx`
- **Definida en:** `20261231190243_equipos_y_pedidos`

### `cargar_fecha_oficial`

Carga o corrige una fecha oficial de vencimiento por terminación de CUIT (jefe o administrador). Las tareas abiertas atadas a ese impuesto se corren solas. Devuelve cuántas terminaciones cargó.

- **Recibe:** `p_organismo text, p_impuesto text, p_periodo date, p_terminaciones smallint[], p_fecha date, p_fuente text`
- **Devuelve:** `integer`
- **Quién:** con sesión; la función controla el rol
- **La usa:** ninguna pantalla todavía
- **Definida en:** `20261229180633_vencimientos_oficiales`

### `cargar_hallazgo`

Quien revisa anota un error sobre una tarea, con su tipo (registración, imputación, clasificación, período, duplicación u omisión).

- **Recibe:** `p_tarea uuid, p_tipo tipo_hallazgo, p_detalle text`
- **Devuelve:** `uuid`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `pantallas/Ficha.tsx`
- **Definida en:** `20261229180038_validaciones_y_api`

### `cerrar_partida`

Cierra una partida abierta desde la conciliación del mes abierto de la misma cuenta, con la fecha en que se resolvió (desde el inicio de ese mes hasta hoy).

- **Recibe:** `p_partida uuid, p_tarea uuid, p_fecha date`
- **Devuelve:** `void`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `pantallas/FichaControl.tsx`
- **Definida en:** `20261231151724_control_y_auditoria`

### `cerrar_periodo`

Cierre de un mes que confirma el jefe desde la pantalla Cierre. No antes de fin de mes y en orden. El mes cerrado queda congelado. Devuelve cuántas tareas pasaron al mes siguiente.

- **Recibe:** `p_periodo uuid`
- **Devuelve:** `integer`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `pantallas/Cierre.tsx`
- **Definida en:** `20261228203655_cierre_de_mes_seguro`

### `clasificar_pedido`

Clasifica un pedido: aceptar, resolver, rechazar (con motivo), duplicado (de otro pedido del área), posponer (hasta una fecha; el plazo vuelve a correr desde ahí) o reabrir (jefe o supervisor).

- **Recibe:** `p_pedido uuid, p_accion text, p_motivo text, p_duplicado_de uuid, p_hasta date`
- **Devuelve:** `void`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `pantallas/Pedidos.tsx`
- **Definida en:** `20261231190243_equipos_y_pedidos`

### `cobros_por_seguir`

Mis facturaciones terminadas con el cobro sin tildar, de cualquier mes, por vencimiento del cobro (pantalla Hoy).

- **Recibe:** nada
- **Devuelve:** `TABLE(tarea_id uuid, nombre text, empresa_id uuid, responsable_id uuid, terminada_el timestamp with time zone, vence_el date, mes_nombre text)`
- **Quién:** con sesión; la función controla el rol (corre con los permisos de quien la usa)
- **La usa:** `lib/datos.ts`
- **Definida en:** `20261231151253_cobro_en_el_checklist`

### `completar_analisis`

Cierra un análisis de cinco porqués (jefe o supervisor): guarda los porqués y la causa, y crea la mejora que sale de él.

- **Recibe:** `p_analisis uuid, p_porques text[], p_causa text, p_mejora text`
- **Devuelve:** `uuid`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `pantallas/Control.tsx`
- **Definida en:** `20261231151724_control_y_auditoria`

### `corregir_hallazgo`

Marca como corregido un hallazgo de una tarea.

- **Recibe:** `p_hallazgo uuid`
- **Devuelve:** `void`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `pantallas/Ficha.tsx`
- **Definida en:** `20261228035430_ajustes_de_seguridad`

### `crear_acceso`

Crea un acceso (sitio y usuario, nunca la clave) con sus titulares, todo junto o nada.

- **Recibe:** `p_area uuid, p_sitio text, p_direccion text, p_usuario text, p_empresa uuid, p_titulares uuid[]`
- **Devuelve:** `uuid`
- **Quién:** con sesión; la función controla el rol (corre con los permisos de quien la usa)
- **La usa:** `pantallas/Accesos.tsx`
- **Definida en:** `20261230185828_integridad_y_concurrencia`

### `crear_tarea`

Nueva tarea: suelta (una vez) o mensual (se suma al catálogo y aparece sola cada mes). El peso que propone un empleado queda a confirmar por el jefe o el supervisor.

- **Recibe:** `p_area uuid, p_nombre text, p_peso smallint, p_repite boolean, p_pasos text[], p_responsable uuid, p_empresa uuid, p_vence_el date, p_dia smallint, p_detalle text, p_referencia text, p_origen origen_tarea`
- **Devuelve:** `uuid`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `pantallas/NuevaTarea.tsx`
- **Definida en:** `20261230151847_peso_propuesto`

### `crear_tarea_anexa`

Tarea en el mes abierto atada a una de un mes cerrado: así se corrige algo de un mes que ya no se puede tocar.

- **Recibe:** `p_tarea_original uuid, p_nombre text, p_detalle text`
- **Devuelve:** `uuid`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `lib/datos.ts`
- **Definida en:** `20261229180038_validaciones_y_api`

### `crear_tarea_suelta`

Tarea de una sola vez en el mes abierto, con responsable, empresa y vencimiento.

- **Recibe:** `p_area uuid, p_nombre text, p_responsable uuid, p_vence_el date, p_detalle text, p_empresa uuid, p_sucursal uuid, p_unidad uuid, p_peso smallint, p_origen origen_tarea`
- **Devuelve:** `uuid`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `lib/datos.ts`
- **Definida en:** `20261229180038_validaciones_y_api`

### `dar_de_alta`

Alta de una persona en un área con su rol y jefe directo (jefe del área o administrador). Solo correos de los dominios permitidos.

- **Recibe:** `p_nombre text, p_correo text, p_area uuid, p_rol rol_area, p_jefe_directo uuid`
- **Devuelve:** `uuid`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `pantallas/Administracion.tsx`
- **Definida en:** `20261229180038_validaciones_y_api`

### `dar_de_baja`

Baja de una persona de un área: deja de entrar, avisa a su jefe directo y a los jefes, y abre el reparto de lo que tenía a cargo.

- **Recibe:** `p_persona uuid, p_area uuid`
- **Devuelve:** `uuid`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `pantallas/Administracion.tsx`
- **Definida en:** `20261229180257_baja_y_reparto`

### `decidir_seiri`

Ordenar la semana: mantener una propuesta (no vuelve en 90 días), quitar el caso (solo el jefe; no se abre más desde el mes siguiente) o marcar el instructivo para revisar.

- **Recibe:** `p_area uuid, p_tipo text, p_objeto uuid, p_decision text`
- **Devuelve:** `void`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `pantallas/MejoraContinua.tsx`
- **Definida en:** `20261231153751_cierre_y_mejora_continua`

### `detener_cronometro`

Detiene el cronómetro que la persona tenga en marcha.

- **Recibe:** nada
- **Devuelve:** `void`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `lib/datos.ts`
- **Definida en:** `20261226191202_reglas_de_trabajo`

### `duracion_cierres`

Jefe: por mes y empresa, en qué día hábil se terminó la última tarea de cierre, contra la fecha estimada, y si va a tiempo, en riesgo (faltan 2 días hábiles o menos), atrasado o cerrado.

- **Recibe:** `p_area uuid, p_meses integer`
- **Devuelve:** `TABLE(anio smallint, mes smallint, empresa_id uuid, fecha_estimada date, tareas integer, abiertas integer, ultima_terminada date, dia_habil_cierre integer, dias_contra_estimada integer, estado text)`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `pantallas/MejoraContinua.tsx`
- **Definida en:** `20261231153751_cierre_y_mejora_continua`

### `estado_sistema`

Administrador: alertas, fallas de la pantalla, tareas automáticas, respaldo, espacio y última migración.

- **Recibe:** nada
- **Devuelve:** `jsonb`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `lib/supabase.ts`, `pantallas/Estado.tsx`
- **Definida en:** `20261229205806_monitoreo_y_alertas`

### `estandar_contra_real`

Minutos estándar del catálogo (o del caso) contra el promedio real del cronómetro en las tareas terminadas de los últimos meses; marca desvíos de más del 30 %. Cada persona ve lo de las tareas que puede ver.

- **Recibe:** `p_area uuid, p_meses integer`
- **Devuelve:** `TABLE(tarea_tipo_id uuid, programacion_id uuid, nombre text, empresa_id uuid, minutos_estandar integer, promedio_real numeric, tareas integer, desvio_pct integer, fuera boolean)`
- **Quién:** con sesión; la función controla el rol (corre con los permisos de quien la usa)
- **La usa:** `pantallas/MejoraContinua.tsx`
- **Definida en:** `20261231153751_cierre_y_mejora_continua`

### `exportar_tareas`

Filas para descargar a Excel: las tareas de esos meses (o las elegidas) que la persona puede ver, con nombres de empresa y responsable.

- **Recibe:** `p_periodos uuid[], p_tareas uuid[]`
- **Devuelve:** `TABLE(mes text, empresa text, tarea text, responsable text, estado text, vence date, terminada date, pasos_hechos integer, pasos_total integer, minutos integer, peso smallint, urgente boolean, origen text)`
- **Quién:** con sesión; la función controla el rol (corre con los permisos de quien la usa)
- **La usa:** `lib/supabase.ts`, `pantallas/Tablero.tsx`
- **Definida en:** `20261231190750_base_para_crecer`

### `fijar_habilidad`

Jefe o supervisor: qué tan bien sabe hacer una persona una tarea del catálogo (vacío: lo saca de la matriz).

- **Recibe:** `p_persona uuid, p_tarea_tipo uuid, p_nivel nivel_habilidad`
- **Devuelve:** `void`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `pantallas/Polivalencia.tsx`
- **Definida en:** `20261231190243_equipos_y_pedidos`

### `fijar_horas_semana`

Jefe del área: horas por semana de una persona (vacío: las del área).

- **Recibe:** `p_area uuid, p_persona uuid, p_horas numeric`
- **Devuelve:** `void`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `pantallas/Carga.tsx`
- **Definida en:** `20261231190243_equipos_y_pedidos`

### `fijar_peso`

Fija el peso y los minutos de una tarea mensual (jefe o supervisor del área). También confirma un peso propuesto.

- **Recibe:** `p_programacion uuid, p_peso smallint, p_minutos integer`
- **Devuelve:** `void`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `pantallas/Catalogo.tsx`
- **Definida en:** `20261230161157_roles_y_aislamiento`

### `fijar_pesos`

Pesos y minutos del primer ingreso, todos juntos o ninguno (jefe o supervisor).

- **Recibe:** `p_cambios jsonb`
- **Devuelve:** `void`
- **Quién:** con sesión; la función controla el rol (corre con los permisos de quien la usa)
- **La usa:** `pantallas/Bienvenida.tsx`
- **Definida en:** `20261230185828_integridad_y_concurrencia`

### `generar_periodo`

Abre un mes de un área desde el catálogo. Si ya existe no duplica nada. Devuelve cuántas tareas creó.

- **Recibe:** `p_area uuid, p_anio integer, p_mes integer`
- **Devuelve:** `integer`
- **Quién:** con sesión; la función controla el rol
- **La usa:** ninguna pantalla todavía
- **Definida en:** `20261229180038_validaciones_y_api`

### `guardar_ajustes_area`

Jefe del área: tolerancia de las conciliaciones (pesos) y porcentaje de la revisión por muestreo.

- **Recibe:** `p_area uuid, p_tolerancia numeric, p_muestreo smallint`
- **Devuelve:** `void`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `pantallas/AjustesArea.tsx`
- **Definida en:** `20261231151724_control_y_auditoria`

### `guardar_ajustes_equipo`

Jefe del área: horas por semana de cada persona (para la capacidad) y plazo de los pedidos sin tipo (días hábiles).

- **Recibe:** `p_area uuid, p_horas_semana numeric, p_plazo_pedidos smallint`
- **Devuelve:** `void`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `pantallas/AjustesArea.tsx`
- **Definida en:** `20261231190243_equipos_y_pedidos`

### `guardar_checklist`

Reemplaza el checklist de una definición del catálogo; las tareas abiertas que no tenían checklist lo reciben.

- **Recibe:** `p_tarea_tipo uuid, p_pasos text[]`
- **Devuelve:** `integer`
- **Quién:** con sesión; la función controla el rol
- **La usa:** ninguna pantalla todavía
- **Definida en:** `20261231151253_cobro_en_el_checklist`

### `guardar_conciliacion`

Guarda los saldos y la explicación de una conciliación. Si otra persona guardó mientras estaba abierta, no pisa y avisa. Devuelve la diferencia.

- **Recibe:** `p_tarea uuid, p_saldo_libros numeric, p_saldo_otra_fuente numeric, p_explicacion text, p_leida_el timestamp with time zone`
- **Devuelve:** `numeric`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `lib/datos.ts`
- **Definida en:** `20261230185828_integridad_y_concurrencia`

### `guardar_evidencia`

Guarda la evidencia de una tarea: ruta del archivo del papel de trabajo del mes y número de asiento de Quiter. Si cambia el asiento después de firmar, las firmas se caen.

- **Recibe:** `p_tarea uuid, p_ruta text, p_asiento text`
- **Devuelve:** `void`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `pantallas/FichaControl.tsx`
- **Definida en:** `20261231151724_control_y_auditoria`

### `guardar_objetivo`

Jefe: fija (o cambia) la meta de un indicador para un trimestre y una empresa (o todas).

- **Recibe:** `p_area uuid, p_anio smallint, p_trimestre smallint, p_indicador indicador_objetivo, p_empresa uuid, p_meta numeric, p_descripcion text`
- **Devuelve:** `uuid`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `pantallas/MejoraContinua.tsx`
- **Definida en:** `20261231153751_cierre_y_mejora_continua`

### `guardar_tarea_tipo`

Guarda una definición del catálogo y su checklist juntos (jefe o supervisor). Riesgo (lo fija el jefe; alto = doble firma), evidencia que pide y tolerancia de la conciliación (negativa = la del área). Con la versión que se abrió, no pisa a otro.

- **Recibe:** `p_tarea_tipo uuid, p_instructivo text, p_peso smallint, p_minutos integer, p_ruta text, p_permite_en_cero boolean, p_doble_firma boolean, p_pasos text[], p_version integer, p_riesgo riesgo_tarea, p_pide_ruta_papel boolean, p_pide_asiento boolean, p_tolerancia numeric`
- **Devuelve:** `integer`
- **Quién:** con sesión; la función controla el rol (corre con los permisos de quien la usa)
- **La usa:** `pantallas/Catalogo.tsx`
- **Definida en:** `20261231151724_control_y_auditoria`

### `guardar_tipo_pedido`

Jefe del área: crea o cambia un tipo de pedido con su plazo en días hábiles (vale para los pedidos nuevos).

- **Recibe:** `p_area uuid, p_tipo uuid, p_nombre text, p_plazo smallint, p_activo boolean`
- **Devuelve:** `uuid`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `pantallas/AjustesArea.tsx`
- **Definida en:** `20261231190243_equipos_y_pedidos`

### `guardar_turno_pedidos`

Jefe del área: quiénes reciben por turno los pedidos nuevos, en orden (vacío: sin turno).

- **Recibe:** `p_area uuid, p_personas uuid[]`
- **Devuelve:** `integer`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `pantallas/AjustesArea.tsx`
- **Definida en:** `20261231190243_equipos_y_pedidos`

### `hallazgos_repetidos`

Hallazgos del mismo tipo en la misma definición y empresa durante tres meses seguidos o más: un patrón, no un caso.

- **Recibe:** `p_area uuid`
- **Devuelve:** `TABLE(tipo tipo_hallazgo, empresa_id uuid, tarea_tipo_id uuid, definicion text, meses_seguidos integer, desde_anio smallint, desde_mes smallint, hasta_anio smallint, hasta_mes smallint)`
- **Quién:** con sesión; la función controla el rol (corre con los permisos de quien la usa)
- **La usa:** `pantallas/Control.tsx`
- **Definida en:** `20261231151724_control_y_auditoria`

### `historial_de_cambios`

Historial en palabras (pantalla Historial de cambios): quién, cuándo, qué y el antes y después. El jefe ve su área; el administrador, todo. De a páginas (p_antes_de).

- **Recibe:** `p_desde date, p_hasta date, p_persona uuid, p_tipo text, p_tarea uuid, p_antes_de bigint, p_limite integer`
- **Devuelve:** `TABLE(id bigint, cuando timestamp with time zone, quien text, automatico boolean, tipo text, objeto text, accion text, nombre text, detalle text, tarea_id uuid, area text)`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `pantallas/Historial.tsx`
- **Definida en:** `20261230193859_trazabilidad`

### `impacto_mejora`

Kaizen medido: para cada tarea a la que afecta una mejora adoptada, tareas terminadas, minutos promedio del cronómetro y hallazgos de los tres meses antes y después de adoptarla.

- **Recibe:** `p_mejora uuid`
- **Devuelve:** `TABLE(tarea_tipo_id uuid, nombre text, antes_tareas integer, antes_minutos numeric, antes_hallazgos integer, despues_tareas integer, despues_minutos numeric, despues_hallazgos integer)`
- **Quién:** con sesión; la función controla el rol (corre con los permisos de quien la usa)
- **La usa:** `pantallas/Mejoras.tsx`
- **Definida en:** `20261231153751_cierre_y_mejora_continua`

### `iniciar_cronometro`

Arranca el cronómetro de una tarea (corta el que estuviera en marcha). Devuelve el registro de tiempo.

- **Recibe:** `p_tarea uuid`
- **Devuelve:** `uuid`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `lib/datos.ts`
- **Definida en:** `20261230185828_integridad_y_concurrencia`

### `iniciar_tarea`

Pasa una tarea a En curso (el responsable o su reemplazo).

- **Recibe:** `p_tarea uuid`
- **Devuelve:** `void`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `lib/datos.ts`
- **Definida en:** `20261226191202_reglas_de_trabajo`

### `leer_instructivo`

Anota que alguien abrió el "¿Cómo se hace?" de una definición (solo cuántas veces por mes, no quién).

- **Recibe:** `p_tarea_tipo uuid`
- **Devuelve:** `void`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `pantallas/Ficha.tsx`
- **Definida en:** `20261231153751_cierre_y_mejora_continua`

### `marcar_cobro`

Tilda o destilda el paso de cobro de una facturación, aunque la tarea esté terminada o su mes cerrado.

- **Recibe:** `p_tarea uuid, p_cobrado boolean`
- **Devuelve:** `void`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `lib/datos.ts`
- **Definida en:** `20261231151253_cobro_en_el_checklist`

### `marcar_paso`

Tilda o destilda un paso del checklist, con la ruta del respaldo si el paso lo pide.

- **Recibe:** `p_paso uuid, p_hecho boolean, p_ruta_respaldo text`
- **Devuelve:** `void`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `lib/datos.ts`
- **Definida en:** `20261231151253_cobro_en_el_checklist`

### `marcar_urgente`

Marca o desmarca una tarea como urgente (jefe o supervisor).

- **Recibe:** `p_tarea uuid, p_urgente boolean`
- **Devuelve:** `void`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `lib/datos.ts`
- **Definida en:** `20261229180038_validaciones_y_api`

### `matriz_polivalencia`

Jefe y supervisores: por tarea del catálogo (con casos activos) y persona del área, el nivel cargado, cuántas veces la terminó en 12 meses y si sabe hacerla.

- **Recibe:** `p_area uuid`
- **Devuelve:** `TABLE(tarea_tipo_id uuid, nombre text, persona_id uuid, nivel nivel_habilidad, terminadas integer, sabe boolean)`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `pantallas/Polivalencia.tsx`
- **Definida en:** `20261231190243_equipos_y_pedidos`

### `mis_interruptores`

Qué funciones tengo prendidas en esta área (persona, si no área, si no el valor de siempre).

- **Recibe:** `p_area uuid`
- **Devuelve:** `jsonb`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `lib/interruptores.ts`, `lib/supabase.ts`
- **Definida en:** `20261231190750_base_para_crecer`

### `ordenar_la_semana`

Seiri: propone qué sobra con datos (casos que terminaron en cero o que nadie terminó los últimos tres meses, instructivos que nadie abrió en tres meses), sin lo que ya se decidió mantener.

- **Recibe:** `p_area uuid`
- **Devuelve:** `TABLE(tipo text, objeto_id uuid, nombre text, empresa_id uuid, detalle text)`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `pantallas/MejoraContinua.tsx`
- **Definida en:** `20261231153751_cierre_y_mejora_continua`

### `panel_baja`

Todo lo que tenía a cargo una persona dada de baja (tareas, tareas mensuales, revisiones, personas a cargo) y quién puede recibirlo.

- **Recibe:** `p_baja uuid`
- **Devuelve:** `jsonb`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `lib/supabase.ts`, `pantallas/Bajas.tsx`
- **Definida en:** `20261229180257_baja_y_reparto`

### `partidas_de_conciliacion`

Partidas de una conciliación: las cargadas en ella y las que siguen abiertas de meses anteriores de la misma cuenta, con días de antigüedad, si explican la diferencia del mes y el asiento sugerido (errores, o temporarias de más de 100 días).

- **Recibe:** `p_tarea uuid`
- **Devuelve:** `TABLE(id uuid, fecha date, comprobante text, descripcion text, importe numeric, tipo tipo_partida, dias integer, de_este_mes boolean, explica boolean, cerrada_el date, cerrada_aca boolean, asiento_sugerido text)`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `pantallas/FichaControl.tsx`
- **Definida en:** `20261231151724_control_y_auditoria`

### `pedir_revision`

Manda una tarea a revisión de otra persona (doble firma). Quien preparó no revisa.

- **Recibe:** `p_tarea uuid, p_revisor uuid`
- **Devuelve:** `estado_tarea`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `lib/datos.ts`
- **Definida en:** `20261229171850_auditoria_backend`

### `plazo`

Estado del plazo de respuesta de un pedido (se lee como columna "plazo"): cerrado, pospuesto, sin_plazo, vencido, en_riesgo o a_tiempo.

- **Recibe:** `p pedidos`
- **Devuelve:** `text`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `lib/base.types.ts`
- **Definida en:** `20261231190243_equipos_y_pedidos`

### `poner_esperando`

Marca una tarea como Esperando a otro (con a quién y desde cuándo) y corta el cronómetro.

- **Recibe:** `p_tarea uuid, p_a_quien text`
- **Devuelve:** `void`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `lib/datos.ts`
- **Definida en:** `20261230142722_logica_de_negocio`

### `posponer_aviso`

Pospone un aviso propio hasta una fecha o hasta que llegue otro de la misma tarea; sin fecha ni novedad, lo vuelve a mostrar.

- **Recibe:** `p_aviso uuid, p_hasta date, p_por_novedad boolean`
- **Devuelve:** `void`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `pantallas/Bandeja.tsx`
- **Definida en:** `20261231190853_posponer_avisos`

### `quitar_objetivo`

Jefe: quita un objetivo (queda en el historial).

- **Recibe:** `p_objetivo uuid`
- **Devuelve:** `void`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `pantallas/MejoraContinua.tsx`
- **Definida en:** `20261231153751_cierre_y_mejora_continua`

### `quitar_partida`

Quita una partida cargada por error, solo en la conciliación donde se cargó y mientras esa tarea se pueda trabajar (queda en el historial).

- **Recibe:** `p_partida uuid`
- **Devuelve:** `void`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `pantallas/FichaControl.tsx`
- **Definida en:** `20261231151724_control_y_auditoria`

### `reabrir_tarea`

Reabre una tarea terminada con un motivo, que se avisa al responsable. No en un mes cerrado.

- **Recibe:** `p_tarea uuid, p_motivo text, p_a_pendiente boolean`
- **Devuelve:** `void`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `lib/datos.ts`
- **Definida en:** `20261229180038_validaciones_y_api`

### `reasignar_tarea`

Pasa una tarea a otra persona del área y corta el cronómetro de quien la tenía.

- **Recibe:** `p_tarea uuid, p_responsable uuid`
- **Devuelve:** `void`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `lib/datos.ts`
- **Definida en:** `20261230142722_logica_de_negocio`

### `registrar_error`

La pantalla anota una falla (sin correos, tokens ni claves), con topes por persona y por día.

- **Recibe:** `p_tipo text, p_mensaje text, p_detalle text, p_pantalla text, p_version text, p_navegador text`
- **Devuelve:** `void`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `lib/supabase.ts`, `main.tsx`
- **Definida en:** `20261229205806_monitoreo_y_alertas`

### `registrar_muestreo`

Resultado de una revisión por muestreo (quien la tiene asignada, el supervisor o el jefe; nunca quien hizo la tarea). Con observaciones, avisa al responsable.

- **Recibe:** `p_muestreo uuid, p_resultado text, p_nota text`
- **Devuelve:** `void`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `pantallas/Control.tsx`
- **Definida en:** `20261231151724_control_y_auditoria`

### `registrar_velocidad`

La página anota la velocidad real de la visita (LCP, INP, CLS, FCP, TTFB), hasta 10 medidas por envío.

- **Recibe:** `p_metricas jsonb`
- **Devuelve:** `integer`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `lib/supabase.ts`, `main.tsx`
- **Definida en:** `20261231190750_base_para_crecer`

### `repartir_baja`

Reparte lo que tenía una persona dada de baja. Cada reparto queda en reasignaciones_baja y en el historial.

- **Recibe:** `p_baja uuid, p_cambios jsonb`
- **Devuelve:** `integer`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `pantallas/Bajas.tsx`
- **Definida en:** `20261229180257_baja_y_reparto`

### `reporte_de_gestion`

Jefe: reporte de gestión de un rango de meses (hasta 24) para dirección: cumplimiento a tiempo, vencimientos impositivos, atrasos, cierre para fábrica, conciliaciones, hallazgos, Kaizen medido y horas, por empresa y por equipo. Solo lectura.

- **Recibe:** `p_area uuid, p_desde date, p_hasta date`
- **Devuelve:** `jsonb`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `lib/reporte.ts`, `lib/supabase.ts`, `pantallas/Reportes.tsx`
- **Definida en:** `20261231192915_reporte_de_gestion`

### `revisar_tarea`

Quien revisa aprueba o devuelve una tarea con comentario. Quien preparó no la revisa, aunque sea el jefe.

- **Recibe:** `p_tarea uuid, p_aprobada boolean, p_comentario text`
- **Devuelve:** `estado_tarea`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `lib/datos.ts`
- **Definida en:** `20261229180038_validaciones_y_api`

### `revision_de_accesos`

Administrador: auditoría mensual de accesos (administradores, jefes, quién no entra hace 60 días, bajas con cuenta, dominios y dos controles que tienen que dar 0).

- **Recibe:** nada
- **Devuelve:** `jsonb`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `lib/supabase.ts`, `pantallas/Estado.tsx`
- **Definida en:** `20261229205806_monitoreo_y_alertas`

### `riesgos_polivalencia`

Tareas que nadie sabe hacer o que dependen de una sola persona, con su próxima ausencia en los próximos días (30 si no se dice).

- **Recibe:** `p_area uuid, p_dias integer`
- **Devuelve:** `TABLE(tarea_tipo_id uuid, nombre text, saben integer, unica_persona_id uuid, ausente_desde date, ausente_hasta date)`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `pantallas/Polivalencia.tsx`
- **Definida en:** `20261231190243_equipos_y_pedidos`

### `sugerencias_de_indices`

Administrador: índices sugeridos en la última revisión mensual (consulta, veces, tiempo total y cuánto bajaría su costo).

- **Recibe:** nada
- **Devuelve:** `TABLE(revisada_el timestamp with time zone, consulta text, llamadas bigint, ms_total numeric, mejora_pct integer, indices text[])`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `lib/supabase.ts`, `pantallas/IndicesSugeridos.tsx`
- **Definida en:** `20261231190750_base_para_crecer`

### `tareas_de_ausencia`

Qué tareas toma el reemplazo durante una ausencia, también las previstas de meses sin abrir. Las ven la persona, su reemplazo y quien la gestiona.

- **Recibe:** `p_ausencia uuid`
- **Devuelve:** `TABLE(origen text, tarea_id uuid, nombre text, empresa_id uuid, fecha date, estado text, peso smallint)`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `lib/supabase.ts`, `pantallas/Ausencias.tsx`
- **Definida en:** `20261230161157_roles_y_aislamiento`

### `tendencia_hallazgos`

Hallazgos por mes de la tarea, tipo, empresa y definición (últimos meses, hasta 24). Cada persona ve los de las tareas que puede ver.

- **Recibe:** `p_area uuid, p_meses integer`
- **Devuelve:** `TABLE(anio smallint, mes smallint, tipo tipo_hallazgo, empresa_id uuid, tarea_tipo_id uuid, definicion text, cantidad bigint, sin_corregir bigint)`
- **Quién:** con sesión; la función controla el rol (corre con los permisos de quien la usa)
- **La usa:** `pantallas/Control.tsx`
- **Definida en:** `20261231151724_control_y_auditoria`

### `terminar_en_cero`

Termina una tarea sin movimiento con un motivo obligatorio, que queda en la tarea y como comentario.

- **Recibe:** `p_tarea uuid, p_motivo text`
- **Devuelve:** `estado_tarea`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `lib/datos.ts`
- **Definida en:** `20261229180038_validaciones_y_api`

### `terminar_tarea`

Termina una tarea si tiene el checklist completo (con doble firma, pasa a revisión).

- **Recibe:** `p_tarea uuid`
- **Devuelve:** `estado_tarea`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `lib/datos.ts`
- **Definida en:** `20261228193432_primera_ronda_correcciones`

### `velocidad_real`

Administrador: percentil 75 de la velocidad real (LCP, INP, CLS, FCP, TTFB) por equipo, y cuántas visitas fueron buenas.

- **Recibe:** `p_dias integer`
- **Devuelve:** `TABLE(metrica text, equipo text, p75 numeric, medidas bigint, buenas_pct integer)`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `lib/supabase.ts`, `pantallas/VelocidadReal.tsx`
- **Definida en:** `20261231190750_base_para_crecer`

### `verificar_instructivo`

Marca revisado el instructivo de una definición por unos meses (6 si no se dice) y fija su dueño. Lo hacen el dueño, el supervisor o el jefe.

- **Recibe:** `p_tarea_tipo uuid, p_dueno uuid, p_meses integer`
- **Devuelve:** `date`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `pantallas/Catalogo.tsx`
- **Definida en:** `20261231153751_cierre_y_mejora_continua`

### `version_base`

Última migración aplicada: la página la compara con la que necesita.

- **Recibe:** nada
- **Devuelve:** `text`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `lib/supabase.ts`, `lib/version.ts`
- **Definida en:** `20261230164213_version_de_la_base`

### `volver_a_pendiente`

Vuelve una tarea a Pendiente desde En curso o Esperando (por ejemplo, al mover la tarjeta).

- **Recibe:** `p_tarea uuid`
- **Devuelve:** `void`
- **Quién:** con sesión; la función controla el rol
- **La usa:** `lib/datos.ts`
- **Definida en:** `20261228193432_primera_ronda_correcciones`

## Funciones automáticas y del servidor (10)

No las puede llamar la página. Las corren las tareas automáticas de la base (pg_cron) o el respaldo nocturno con la clave secreta.

| Función | Qué hace | Quién | Definida en |
|---|---|---|---|
| `abrir_meses_automatico()` | Automática (todos los días, 00:30): abre el mes en curso de cada área desde el catálogo. Si un área ya tiene el mes cerrado, la saltea. | solo el servidor (clave secreta) | `20261228203655_cierre_de_mes_seguro` |
| `avisar_instructivos_vencidos()` | Automática (todos los días, 8:20): avisa una vez al dueño de cada instructivo con la revisión vencida. | solo el servidor (clave secreta) | `20261231153751_cierre_y_mejora_continua` |
| `avisar_partidas_viejas()` | Automática (todos los días, 8:10): avisa una sola vez al supervisor de cada partida de conciliación abierta hace más de 100 días, con el asiento sugerido. | solo el servidor (clave secreta) | `20261231151724_control_y_auditoria` |
| `avisar_pedidos_por_vencer()` | Automática (todos los días, 8:30): avisa una vez antes de que venza un pedido y una vez cuando vence sin respuesta. | solo el servidor (clave secreta) | `20261231190243_equipos_y_pedidos` |
| `cerrar_meses_vencidos()` | Automática (día 1, 00:20): cierra los meses ya terminados de cada área; lo sin terminar pasa al mes siguiente marcado con su mes de origen. Avisa si falla. | solo el servidor (clave secreta) | `20261229171850_auditoria_backend` |
| `copia_de_respaldo()` | Solo el respaldo nocturno (clave secreta): copia completa de las tablas, la lista de migraciones y el latido del respaldo. | solo el servidor (clave secreta) | `20261229205806_monitoreo_y_alertas` |
| `correos_por_enviar(p_limite integer)` | Solo el servidor de correo (cuando se encienda): avisos que piden correo y todavía no salieron. | solo el servidor (clave secreta) | `20261229210752_calendario_y_avisos` |
| `elegir_muestras_automatico()` | Automática (todas las noches, 23:30): elige al azar las tareas terminadas del día para la revisión por muestreo y avisa a quien revisa. | solo el servidor (clave secreta) | `20261231151724_control_y_auditoria` |
| `generar_avisos_calendario(p_hoy date)` | Automática (8 de la mañana): recordatorios de calendario a la Bandeja de cada uno, según los días que eligió. | solo el servidor (clave secreta) | `20261229210752_calendario_y_avisos` |
| `marcar_correo_enviado(p_aviso uuid)` | Solo el servidor de correo: marca un aviso como enviado. | solo el servidor (clave secreta) | `20261229180257_baja_y_reparto` |

## Tablas y vistas (56)

Todas con seguridad por fila. "Desde la página" es lo que permite el rol con sesión; además, cada regla por fila limita qué filas.

| Tabla | Qué guarda | Desde la página | La usa |
|---|---|---|---|
| `accesos` | Sitio y usuario. Nunca la clave: el tablero no guarda contraseñas. | lee, agrega, cambia | `App.tsx`, `lib/base.types.ts`, `lib/navegacion.ts`, `pantallas/Accesos.tsx`, `pantallas/Historial.tsx` |
| `accesos_cambios` | Quién cambió la clave y cuándo. Avisa a los demás titulares. | lee, agrega | `pantallas/Accesos.tsx` |
| `accesos_titulares` | Quiénes usan cada acceso. Cuando uno cambia la clave, se avisa a los demás. | lee, agrega, borra | — |
| `ajustes_area` | Parámetros de control de cada área que fija el jefe: tolerancia de las conciliaciones y porcentaje de la revisión por muestreo. | lee | `pantallas/AjustesArea.tsx`, `pantallas/Ficha.tsx` |
| `ajustes_correo` | Correo de los avisos. Apagado hasta que haya un servidor de correo propio. | nada | — |
| `analisis_causa` | Cinco porqués: al tercer hallazgo del mismo tipo en una definición se abre un análisis corto que termina en una mejora. | lee | `pantallas/Control.tsx` |
| `anotador` | Notas rápidas de cada persona (celular y compu). Con un toque se pasan a tarea. | lee, agrega, cambia, borra | `App.tsx`, `lib/base.types.ts`, `lib/navegacion.ts`, `pantallas/Anotador.tsx`, `pantallas/Marco.tsx`, `pantallas/NuevaTarea.tsx`, `ui/Atajos.tsx` |
| `areas` | Áreas del grupo. Hoy Contabilidad; las demás se agregan como dato. | lee, agrega, cambia | `lib/base.types.ts`, `lib/sesion.tsx` |
| `ausencias` | Quién falta y quién lo reemplaza. Sin motivo: no se guardan licencias médicas. | lee, agrega, cambia, borra | `App.tsx`, `lib/cubiertos.ts`, `lib/navegacion.ts`, `pantallas/Ausencias.tsx`, `pantallas/Calendario.tsx` |
| `avisos` | Bandeja de cada persona: menciones, asignaciones, revisiones, vencimientos y alertas. Algunos piden correo. | lee | `pantallas/Bandeja.tsx` |
| `avisos_calendario` | Recordatorios de calendario que quiere cada persona: días de anticipación por tipo; vacío = no lo quiere. Sin fila = valores de fábrica. | lee, agrega, cambia | `pantallas/Calendario.tsx` |
| `bajas` | Cada baja de una persona en un área. Sin motivo: no se guardan razones personales. | lee | `App.tsx`, `lib/base.types.ts`, `lib/navegacion.ts`, `pantallas/Bajas.tsx` |
| `calendario_fiscal` | Fechas oficiales de vencimiento por terminación de CUIT. Un organismo nunca fija un vencimiento en fin de semana: la tabla lo rechaza. | lee | — |
| `cierres_empresa` | Fecha de cierre contable de cada empresa en el mes (la pone el jefe; es estimativa). | lee, agrega, cambia | `lib/datos.ts`, `pantallas/Cierre.tsx` |
| `comentarios` | Conversación dentro de una tarea. Solo admite agregar. | lee, agrega | `pantallas/Ficha.tsx` |
| `conciliaciones` | Saldos de una conciliación (libros y otra fuente) y la explicación de la diferencia. No se termina hasta que da cero o queda explicada. | lee | `pantallas/Ficha.tsx` |
| `dependencias` | Una definición del catálogo que depende de otra de la misma área: queda trabada hasta que la otra termina. | lee, agrega, borra | — |
| `dominios_permitidos` | Solo entran correos de estos dominios. | lee, agrega, cambia | `pantallas/Administracion.tsx` |
| `empresas` | Empresas del grupo, con CUIT (su terminación fija los vencimientos), si cierran mes y su color. | lee, agrega, cambia | `lib/base.types.ts`, `lib/sesion.tsx` |
| `feriados` | Feriados nacionales y de San Luis: corren vencimientos y fechas hábiles. | lee, agrega, cambia | — |
| `firmas` | Firmas de una tarea con doble firma: quién preparó y quién revisó. Solo admite agregar. | lee | `lib/base.types.ts`, `pantallas/FichaControl.tsx` |
| `firmas_anuladas` | Firmas que se cayeron porque cambió un saldo o el asiento después de firmar. Solo admite agregar. | lee | — |
| `habilidades` | Matriz de polivalencia: qué definiciones del catálogo sabe hacer cada persona (aprendiendo, sabe o enseña). La cargan el jefe o un supervisor. | lee | — |
| `hallazgos` | Errores que anota quien revisa, con su tipo. Alimentan el Kaizen. | lee | `lib/base.types.ts`, `pantallas/Ficha.tsx`, `pantallas/MejoraContinua.tsx` |
| `historial` | Cada alta, cambio y baja. Alta y baja: la fila completa. Cambio (desde el 29/12/2026): solo los campos que cambiaron, con su antes y su después. Nadie lo puede editar ni borrar. | lee | `App.tsx`, `lib/navegacion.ts`, `pantallas/Historial.tsx`, `pantallas/MejoraContinua.tsx`, `pantallas/NuevaTarea.tsx` |
| `historial_sellos` | Huellas (SHA-256) encadenadas del historial: cada sello cubre las filas desde_id < id <= hasta_id y arrastra la huella del anterior. Si una fila sellada se cambia o se borra, la huella deja de coincidir. Solo admite agregar. La copia nocturna a Drive se los lleva. | nada | — |
| `interruptores` | Excepciones de un interruptor para un área o una persona (la persona gana sobre el área, y el área sobre el valor de siempre). | lee | `pantallas/FuncionesArea.tsx` |
| `interruptores_catalogo` | Funciones del tablero que se pueden prender o apagar por área o por persona, con su valor de siempre. | lee | `lib/base.types.ts`, `pantallas/FuncionesArea.tsx` |
| `marcas` | Marcas de cada empresa. | lee, agrega, cambia | — |
| `mejoras` | Kaizen: propuestas de mejora del área y su seguimiento. | lee, agrega | `App.tsx`, `lib/base.types.ts`, `lib/navegacion.ts`, `pantallas/Control.tsx`, `pantallas/Mejoras.tsx` |
| `mejoras_tareas` | A qué definiciones del catálogo afecta cada mejora (para medir su impacto). | lee | — |
| `membresias` | Rol de cada persona en cada área (jefe, supervisor o empleado), su jefe directo y desde/hasta cuándo. | lee | `lib/datos.ts`, `pantallas/Administracion.tsx` |
| `muestreos` | Tareas terminadas que el tablero eligió al azar para revisar su evidencia, con el resultado de la revisión. | lee | `pantallas/Control.tsx` |
| `objetivos` | Objetivos del área por trimestre: indicador, empresa (o todas) y meta (en todos, menos es mejor). El avance lo calcula el tablero. | lee | — |
| `obligaciones` | Impuestos y presentaciones de cada empresa (organismo e impuesto). | lee, agrega, cambia | `lib/base.types.ts` |
| `partidas_conciliacion` | Partidas que explican la diferencia de una conciliación (libros menos la otra fuente). Las abiertas siguen apareciendo en la conciliación de la misma cuenta los meses siguientes hasta cerrarlas con su fecha. | lee | — |
| `pedidos` | Pedidos de otras áreas a esta (o cargados a mano), con quién pidió, para cuándo y por dónde llegó. | lee, agrega | `App.tsx`, `lib/base.types.ts`, `lib/navegacion.ts`, `pantallas/Bienvenida.tsx`, `pantallas/Historial.tsx`, `pantallas/Pedidos.tsx`, `ui/Atajos.tsx` |
| `periodos` | Meses de trabajo de cada área: abierto o cerrado, quién y cuándo cerró. Un mes cerrado no se reabre. | lee | `lib/base.types.ts`, `lib/sesion.tsx`, `pantallas/Cierre.tsx` |
| `personas` | Personas que pueden entrar (con su correo real de la empresa), si son administradores y si están activas. | lee | `lib/base.types.ts`, `lib/sesion.tsx`, `pantallas/Administracion.tsx`, `pantallas/Estado.tsx`, `pantallas/Historial.tsx`, `pantallas/Tablero.tsx` |
| `programaciones` | Tareas mensuales: qué definición del catálogo, de quién, de qué empresa, qué día vence y en qué meses. | lee, agrega, cambia | `lib/base.types.ts`, `pantallas/Bienvenida.tsx`, `pantallas/Catalogo.tsx` |
| `reasignaciones_baja` | Quién repartió qué de una baja, a quién y cuándo. Solo admite agregar. | lee | — |
| `seiri_decisiones` | Ordenar la semana: qué se decidió con cada propuesta (mantener por 90 días, quitar el caso o revisar el instructivo). | lee | — |
| `sucursales` | Sucursales (San Luis, Villa Mercedes, Merlo, San Juan). | lee, agrega, cambia | `lib/base.types.ts` |
| `tareas` | Cada tarea de un mes: una fila por vez, nunca se reinicia. Solo cambia con las funciones de la base. | lee | `lib/base.types.ts`, `pantallas/Ausencias.tsx`, `pantallas/Bajas.tsx`, `pantallas/Calendario.tsx`, `pantallas/Ficha.tsx`, `pantallas/Historial.tsx`, `pantallas/Mapa.tsx` |
| `tareas_con_mes` (vista) | Tareas con el nombre del mes; de_otro_mes marca las que pasaron sin terminar desde un mes anterior. | lee | `lib/base.types.ts`, `lib/datos.ts`, `pantallas/Ficha.tsx`, `ui/Buscador.tsx` |
| `tareas_origen_vencimiento` (vista) | De qué impuesto y fecha oficial sale el vencimiento de cada tarea impositiva. | lee | `lib/base.types.ts` |
| `tareas_pasos` | Checklist de una tarea del mes, con quién tildó cada paso y su respaldo. | lee | `pantallas/Ficha.tsx` |
| `tareas_tipo` | Catálogo: la definición de cada tarea (nombre, instructivo, peso, minutos, checklist, doble firma). | lee, agrega, cambia | `lib/base.types.ts`, `pantallas/Catalogo.tsx`, `pantallas/Ficha.tsx`, `pantallas/MejoraContinua.tsx`, `pantallas/Mejoras.tsx`, `pantallas/NuevaTarea.tsx` |
| `tareas_tipo_pasos` | Checklist de cada definición del catálogo. | lee, agrega, cambia, borra | — |
| `tiempos` | Registros del cronómetro de cada tarea. | lee | `lib/datos.ts` |
| `tipos_pedido` | Tipos de pedido que recibe un área, cada uno con su plazo de respuesta en días hábiles. Los fija el jefe. | lee | `lib/base.types.ts`, `pantallas/AjustesArea.tsx`, `pantallas/Pedidos.tsx` |
| `traspasos` | Traspasos de cartera de una persona a otra, definitivos o con fecha de vuelta. | lee, agrega, cambia, borra | `lib/cubiertos.ts`, `pantallas/Ausencias.tsx` |
| `turno_pedidos` | Quiénes reciben por turno los pedidos nuevos del área; se saltea a quien está ausente ese día. | lee | `pantallas/AjustesArea.tsx` |
| `unidades` | Áreas internas de negocio (nuevos, usados, postventa, plan de ahorro). No son empresas. | lee, agrega, cambia | `lib/base.types.ts` |
| `vencimientos` | Vencimiento de cada obligación de cada empresa en cada mes (sale del calendario oficial). | lee, agrega, cambia | — |
| `vistas_guardadas` | Filtros que cada persona guarda con un nombre. | lee, agrega, cambia, borra | — |

### Columnas

- **`accesos`:** `id` uuid, `area_id` uuid, `empresa_id` uuid?, `sitio` text, `direccion` text?, `usuario` text?, `activo` boolean
- **`accesos_cambios`:** `id` uuid, `acceso_id` uuid, `persona_id` uuid, `cambiado_el` timestamp with time zone
- **`accesos_titulares`:** `acceso_id` uuid, `persona_id` uuid
- **`ajustes_area`:** `area_id` uuid, `tolerancia_conciliacion` numeric(18,2), `muestreo_porcentaje` smallint, `actualizado_el` timestamp with time zone, `actualizado_por` uuid?, `horas_semana` numeric(4,1), `plazo_pedidos` smallint
- **`ajustes_correo`:** `una_sola` boolean, `activo` boolean, `remitente` text?, `actualizado_el` timestamp with time zone
- **`analisis_causa`:** `id` uuid, `area_id` uuid, `tarea_tipo_id` uuid, `tipo` tipo_hallazgo, `abierto_el` timestamp with time zone, `porques` text[]?, `causa` text?, `mejora_id` uuid?, `hecho_por` uuid?, `hecho_el` timestamp with time zone?
- **`anotador`:** `id` uuid, `persona_id` uuid, `texto` text, `tarea_id` uuid?, `creado_el` timestamp with time zone
- **`areas`:** `id` uuid, `nombre` text, `activa` boolean, `creada_el` timestamp with time zone
- **`ausencias`:** `id` uuid, `persona_id` uuid, `desde` date, `hasta` date, `reemplazo_id` uuid?, `creada_por` uuid?, `creada_el` timestamp with time zone
- **`avisos`:** `id` uuid, `persona_id` uuid, `motivo` text, `tarea_id` uuid?, `creado_el` timestamp with time zone, `leido_el` timestamp with time zone?, `enviado_correo_el` timestamp with time zone?, `baja_id` uuid?, `pide_correo` boolean, `clave` text?, `pospuesto_hasta` date?, `pospuesto_por_novedad` boolean
- **`avisos_calendario`:** `persona_id` uuid, `impuestos` smallint?, `ganancias` smallint?, `cierre_mes` smallint?, `cierre_ejercicio` smallint?, `ausencias` smallint?, `actualizado_el` timestamp with time zone
- **`bajas`:** `id` uuid, `persona_id` uuid, `area_id` uuid, `rol` rol_area, `jefe_directo_id` uuid?, `dada_por` uuid?, `dada_el` timestamp with time zone, `efectiva_el` date, `notas` text[], `repartida_el` timestamp with time zone?
- **`calendario_fiscal`:** `id` uuid, `organismo` text, `impuesto` text, `periodo` date, `terminacion` smallint, `fecha` date, `fuente` text, `consultado_el` date
- **`cierres_empresa`:** `id` uuid, `periodo_id` uuid, `empresa_id` uuid, `fecha_estimada` date?, `fecha_real` date?
- **`comentarios`:** `id` uuid, `tarea_id` uuid, `autor_id` uuid, `texto` text, `creado_el` timestamp with time zone
- **`conciliaciones`:** `tarea_id` uuid, `saldo_libros` numeric(18,2)?, `saldo_otra_fuente` numeric(18,2)?, `diferencia` numeric(18,2)?, `explicacion` text?, `actualizada_el` timestamp with time zone
- **`dependencias`:** `tarea_tipo_id` uuid, `depende_de_id` uuid
- **`dominios_permitidos`:** `dominio` text
- **`empresas`:** `id` uuid, `nombre` text, `cuit` text?, `color` text?, `reporta_a_fabrica` boolean, `activa` boolean
- **`feriados`:** `fecha` date, `alcance` alcance_feriado, `nombre` text
- **`firmas`:** `id` uuid, `tarea_id` uuid, `persona_id` uuid, `tipo` tipo_firma, `firmada_el` timestamp with time zone
- **`firmas_anuladas`:** `firma_id` uuid, `tarea_id` uuid, `motivo` text, `anulada_el` timestamp with time zone, `anulada_por` uuid?
- **`habilidades`:** `persona_id` uuid, `tarea_tipo_id` uuid, `nivel` nivel_habilidad, `fijado_por` uuid?, `fijado_el` timestamp with time zone
- **`hallazgos`:** `id` uuid, `tarea_id` uuid, `tipo` tipo_hallazgo, `detalle` text, `cargado_por` uuid, `cargado_el` timestamp with time zone, `corregido` boolean, `corregido_por` uuid?, `corregido_el` timestamp with time zone?
- **`historial`:** `id` bigint, `cuando` timestamp with time zone, `quien_persona_id` uuid?, `quien_usuario` uuid?, `tabla` text, `fila_id` text?, `area_id` uuid?, `tarea_id` uuid?, `accion` text, `antes` jsonb?, `despues` jsonb?
- **`historial_sellos`:** `id` bigint, `sellado_el` timestamp with time zone, `desde_id` bigint, `hasta_id` bigint, `filas` integer, `huella_anterior` text?, `huella` text
- **`interruptores`:** `id` uuid, `clave` text, `area_id` uuid?, `persona_id` uuid?, `encendido` boolean, `cambiado_por` uuid?, `cambiado_el` timestamp with time zone
- **`interruptores_catalogo`:** `clave` text, `titulo` text, `descripcion` text, `encendido_por_defecto` boolean
- **`marcas`:** `id` uuid, `empresa_id` uuid, `nombre` text, `activa` boolean
- **`mejoras`:** `id` uuid, `area_id` uuid, `propuesta_por` uuid, `titulo` text, `detalle` text?, `estado` estado_mejora, `creada_el` timestamp with time zone, `adoptada_el` timestamp with time zone?
- **`mejoras_tareas`:** `mejora_id` uuid, `tarea_tipo_id` uuid
- **`membresias`:** `id` uuid, `persona_id` uuid, `area_id` uuid, `rol` rol_area, `jefe_directo_id` uuid?, `desde` date, `hasta` date?, `horas_semana` numeric(4,1)?
- **`muestreos`:** `id` uuid, `area_id` uuid, `tarea_id` uuid, `revisor_id` uuid, `elegida_el` timestamp with time zone, `resultado` text?, `nota` text?, `revisada_el` timestamp with time zone?, `revisada_por` uuid?
- **`objetivos`:** `id` uuid, `area_id` uuid, `anio` smallint, `trimestre` smallint, `indicador` indicador_objetivo, `empresa_id` uuid?, `meta` numeric(12,2), `descripcion` text?, `creado_por` uuid?, `creado_el` timestamp with time zone
- **`obligaciones`:** `id` uuid, `empresa_id` uuid, `organismo` text, `impuesto` text, `activa` boolean, `periodos` smallint[]?
- **`partidas_conciliacion`:** `id` uuid, `area_id` uuid, `tarea_id` uuid, `programacion_id` uuid?, `fecha` date, `comprobante` text?, `descripcion` text, `importe` numeric(18,2), `tipo` tipo_partida, `cerrada_el` date?, `cerrada_en_tarea_id` uuid?, `cerrada_por` uuid?, `avisada_el` timestamp with time zone?, `creada_por` uuid?, `creada_el` timestamp with time zone
- **`pedidos`:** `id` uuid, `area_origen_id` uuid?, `externo` text?, `area_destino_id` uuid, `canal` canal_pedido, `pedido_por_id` uuid?, `pedido_por_texto` text?, `detalle` text, `tarea_id` uuid?, `estado` estado_pedido, `creado_por` uuid, `creado_el` timestamp with time zone, `tipo_id` uuid?, `responsable_id` uuid?, `vence_el` date?, `motivo` text?, `duplicado_de` uuid?, `pospuesto_hasta` date?, `clasificado_el` timestamp with time zone?, `avisado_vence_el` date?, `avisado_vencido_el` date?
- **`periodos`:** `id` uuid, `area_id` uuid, `anio` smallint, `mes` smallint, `estado` estado_periodo, `abierto_el` timestamp with time zone, `cerrado_el` timestamp with time zone?, `cerrado_por` uuid?
- **`personas`:** `id` uuid, `auth_user_id` uuid?, `nombre` text, `correo` text, `activa` boolean, `ve_todas_las_areas` boolean, `es_admin` boolean, `creada_por` uuid?, `creada_el` timestamp with time zone
- **`programaciones`:** `id` uuid, `tarea_tipo_id` uuid, `empresa_id` uuid?, `sucursal_id` uuid?, `unidad_id` uuid?, `responsable_id` uuid, `revisor_id` uuid?, `regla` regla_fecha, `dia` smallint?, `obligacion_id` uuid?, `dias_antes` smallint, `meses` smallint[]?, `activa` boolean, `creada_el` timestamp with time zone, `referencia` text?, `peso` smallint?, `minutos_estandar` integer?, `peso_propuesto` smallint?, `peso_propuesto_por` uuid?, `dias_despues` smallint
- **`reasignaciones_baja`:** `id` bigint, `baja_id` uuid, `que` text, `objeto_id` uuid, `descripcion` text, `a_id` uuid, `por_id` uuid, `cuando` timestamp with time zone
- **`seiri_decisiones`:** `id` uuid, `area_id` uuid, `tipo` text, `objeto_id` uuid, `decision` text, `hasta` date?, `decidido_por` uuid?, `decidido_el` timestamp with time zone
- **`sucursales`:** `id` uuid, `nombre` text, `alcance_feriados` alcance_feriado, `activa` boolean
- **`tareas`:** `id` uuid, `periodo_id` uuid, `area_id` uuid, `tarea_tipo_id` uuid?, `programacion_id` uuid?, `nombre` text, `detalle` text?, `tipo` tipo_tarea, `empresa_id` uuid?, `sucursal_id` uuid?, `unidad_id` uuid?, `responsable_id` uuid, `revisor_id` uuid?, `peso` smallint, `urgente` boolean, `doble_firma` boolean, `permite_en_cero` boolean, `ruta_papel` text?, `estado` estado_tarea, `resultado` resultado_tarea?, `motivo_en_cero` text?, `vence_el` date?, `origen` origen_tarea, `tarea_origen_id` uuid?, `periodo_origen_id` uuid?, `esperando_a` text?, `esperando_desde` timestamp with time zone?, `iniciada_el` timestamp with time zone?, `terminada_el` timestamp with time zone?, `terminada_por` uuid?, `estado_al_cierre` estado_tarea?, `creada_por` uuid?, `creada_el` timestamp with time zone, `seguimiento_de` uuid?, `evidencia_ruta` text?, `asiento_quiter` text?
- **`tareas_con_mes`:** `id` uuid?, `periodo_id` uuid?, `area_id` uuid?, `tarea_tipo_id` uuid?, `programacion_id` uuid?, `nombre` text?, `detalle` text?, `tipo` tipo_tarea?, `empresa_id` uuid?, `sucursal_id` uuid?, `unidad_id` uuid?, `responsable_id` uuid?, `revisor_id` uuid?, `peso` smallint?, `urgente` boolean?, `doble_firma` boolean?, `permite_en_cero` boolean?, `ruta_papel` text?, `estado` estado_tarea?, `resultado` resultado_tarea?, `motivo_en_cero` text?, `vence_el` date?, `origen` origen_tarea?, `tarea_origen_id` uuid?, `periodo_origen_id` uuid?, `esperando_a` text?, `esperando_desde` timestamp with time zone?, `iniciada_el` timestamp with time zone?, `terminada_el` timestamp with time zone?, `terminada_por` uuid?, `estado_al_cierre` estado_tarea?, `creada_por` uuid?, `creada_el` timestamp with time zone?, `anio` smallint?, `mes` smallint?, `mes_nombre` text?, `de_otro_mes` boolean?, `mes_origen_nombre` text?, `mes_trabajo_id` uuid?, `mes_trabajo_nombre` text?, `pasos_total` integer?, `pasos_hechos` integer?, `minutos` numeric?
- **`tareas_origen_vencimiento`:** `tarea_id` uuid?, `organismo` text?, `impuesto` text?, `periodo_fiscal` date?, `vencimiento_oficial` date?, `fuente` text?
- **`tareas_pasos`:** `id` uuid, `tarea_id` uuid, `orden` smallint, `texto` text, `es_control` boolean, `pide_respaldo` boolean, `hecho` boolean, `hecho_por` uuid?, `hecho_el` timestamp with time zone?, `ruta_respaldo` text?, `es_cobro` boolean?, `vence_el` date?
- **`tareas_tipo`:** `id` uuid, `area_id` uuid, `nombre` text, `tipo` tipo_tarea, `instructivo` text?, `minutos_estandar` integer?, `peso` smallint, `doble_firma` boolean, `permite_en_cero` boolean, `ruta_papel` text?, `version` integer, `activa` boolean, `creada_el` timestamp with time zone, `vence_con_organismo` text?, `vence_con_impuesto` text?, `seguimiento_cobro_dias` smallint?, `riesgo` riesgo_tarea, `pide_ruta_papel` boolean, `pide_asiento` boolean, `tolerancia` numeric(18,2)?, `instructivo_dueno_id` uuid?, `instructivo_revisado_hasta` date?, `instructivo_para_revisar` text?, `instructivo_avisado_el` date?
- **`tareas_tipo_pasos`:** `id` uuid, `tarea_tipo_id` uuid, `orden` smallint, `texto` text, `es_control` boolean, `pide_respaldo` boolean
- **`tiempos`:** `id` uuid, `tarea_id` uuid, `persona_id` uuid, `inicio` timestamp with time zone, `fin` timestamp with time zone?
- **`tipos_pedido`:** `id` uuid, `area_id` uuid, `nombre` text, `plazo_habiles` smallint, `activo` boolean, `creado_el` timestamp with time zone
- **`traspasos`:** `id` uuid, `de_id` uuid, `a_id` uuid, `desde` date, `hasta` date?, `programacion_id` uuid?, `creado_por` uuid?, `creado_el` timestamp with time zone
- **`turno_pedidos`:** `area_id` uuid, `persona_id` uuid, `orden` smallint, `ultimo_asignado_el` timestamp with time zone?
- **`unidades`:** `id` uuid, `nombre` text, `activa` boolean
- **`vencimientos`:** `id` uuid, `obligacion_id` uuid, `periodo_fiscal` date, `fecha` date, `fuente` text?, `confirmado_por` uuid?, `confirmado_el` timestamp with time zone?
- **`vistas_guardadas`:** `id` uuid, `persona_id` uuid, `nombre` text, `filtros` jsonb

`?` = puede quedar vacía.
