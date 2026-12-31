# Historial de modificaciones

Qué cambió en el tablero, día por día, en palabras simples. Lo más nuevo arriba.
Cada línea es un cambio unido a `main` (con su número de PR en GitHub, donde está el detalle) y, si tocó la base, su migración.

- **Cómo se agrega:** cada PR suma su línea arriba de todo, en el día que corresponde. GitHub no deja unir un cambio de código, base o scripts sin tocar este archivo (control `migraciones`; los PR de Dependabot quedan afuera porque solo suben versiones).
- **Versiones estables** (las que se pueden usar para volver atrás): GitHub → Releases, y [VERSIONES.md](VERSIONES.md).
- **Quién hizo cada cosa dentro del tablero** (tareas, cierres, personas) no va acá: está en la pantalla **Historial de cambios**.
- Las razones de fondo de cada decisión están en [docs/DECISIONES.md](docs/DECISIONES.md).

## 31/12/2026

- Reportes para dirección: pantalla **Reportes** (solo el jefe) con ocho indicadores medidos por empresa y por equipo para el período elegido (cumplimiento a tiempo, vencimientos impositivos, atrasos, cierre para fábrica, conciliaciones, hallazgos, Kaizen y horas), con gráficos y exportación a PDF (imprimir del navegador, A4) y a Excel (armado en el navegador, una hoja por indicador). El detalle por persona queda solo en pantalla. Migración `20261231192915_reporte_de_gestion` (solo lectura).
- Posponer un aviso de la Bandeja (hasta mañana, el lunes, una semana o hasta una novedad de la tarea; los pospuestos quedan aparte con "Mostrar ahora") y botón de un clic "Terminar y seguir" en la ficha, que abre la próxima tarea propia que vence primero (ideas del brainstorming, etapa 4). Migración `20261231190853_posponer_avisos`.
- Equipos y pedidos (ideas del brainstorming, etapa 3): matriz de polivalencia con las tareas que dependen de una sola persona, capacidad contra carga (en Carga de trabajo y al reasignar), pedidos con tipo y plazo en días hábiles, responsable por turno que saltea ausentes, aceptar, rechazar con motivo, duplicado y posponer, y avisos antes y después de vencer; pantalla **Polivalencia** y ajustes del equipo en Administración. Migración `20261231190243_equipos_y_pedidos`.
- Base para crecer: el buscador (Ctrl + K) lee el detalle, los comentarios y los pasos, sin tildes y aceptando errores de tipeo; en el Tablero se eligen varias tarjetas (o con X) y se cambian juntas, todo o nada (urgente, en curso, pendiente o reasignar); "Descargar a Excel" con lo que se ve o lo elegido; el jefe prende o apaga estas funciones para el área en Administración; un cambio trabado detrás de otro se corta a los 3 segundos con un aviso claro; el día 1 de cada mes la base anota los índices que convendría agregar (Estado del sistema). Velocidad que ve la gente (Core Web Vitals reales) en Estado del sistema, metas con número y presupuesto de errores, análisis sin culpables después de una caída y pasos para la página de estado. Los nombres de funciones y tablas que usa la página salen de los tipos generados de la base: uno mal escrito no compila. Migración `20261231190750_base_para_crecer`.
- Clave única por acción (como Stripe y Mercado Pago): cada cambio que manda la página lleva su clave; si la red se corta, se repite una vez con la misma clave y la base no lo hace dos veces (responde "ya aplicada" y la página lo toma como hecho). Cambio al instante: los comentarios y las notas del Anotador aparecen enseguida y, si la base no los guarda, el texto vuelve al campo. Migración `20261231170540_clave_por_accion`.
- Uso de todos los días: atajos de teclado ("?" muestra la lista, N tarea nueva, G + letra cambia de pantalla), mover tarjetas del tablero sin mouse (Alt + flechas o el botón ⋯), "Deshacer" en el aviso en vez de "¿Seguro?" (quitar un caso del catálogo y mover tarjetas entre Pendientes, En curso y Esperando) y pantallas vacías que dicen qué hacer, con su botón. Sin migración.
- Controles en cada cambio: escáner de código CodeQL, revisión de paquetes nuevos, acciones de GitHub fijadas por huella, Squawk para las migraciones nuevas, Lighthouse, accesibilidad con axe (21 pantallas, ficha e ingreso, claro y oscuro) y pruebas de imagen. Corregido lo que encontró axe: contraste del texto gris en claro y oscuro, nombre del botón Buscar y de los días del calendario. Trusted Types en la política de contenido y encabezado para que los buscadores no muestren la página. Sin migración.
- Cierre y mejora continua (ideas del brainstorming, etapa 2): duración del cierre por empresa contra la fecha estimada, tareas que vencen días después del cierre, estándar contra real, instructivo con dueño y fecha de revisión, Ordenar la semana (Seiri) con datos, mejoras atadas a sus tareas con su impacto medido y objetivos del trimestre; pantalla **Mejora continua**. Migración `20261231153751_cierre_y_mejora_continua`.
- Control y auditoría (ideas del brainstorming, etapa 1): conciliación con partidas abiertas y antigüedad (rojo a los 60 días, aviso al supervisor con asiento sugerido a los 100, las abiertas aparecen en el mes siguiente para cerrarlas con su fecha), tolerancia de la conciliación, la firma se cae si cambia un saldo o el asiento, nivel de riesgo por tarea, evidencia obligatoria (papel de trabajo del mes y asiento de Quiter), revisión por muestreo todas las noches, hallazgos con tendencia y cinco porqués; pantalla **Control** y ajustes del área en Administración. Migración `20261231151724_control_y_auditoria`, con el ajuste `20261231152002_exigir_con_paso_de_cobro`.
- El cobro de cada facturación pasa a ser un paso opcional de su checklist: "COBRADO" no frena el terminar, vence a los 15 días de terminada la factura y se tilda aunque la tarea esté terminada o su mes cerrado; la ficha lo muestra aparte y Hoy suma "Cobros por seguir". Ya no se crea la tarea aparte. Migración `20261231151253_cobro_en_el_checklist`.
- Seguimiento del cobro de cada facturación: al terminar una tarea de facturación con factura se crea sola "SEGUIMIENTO COBRO - ...", que vence a los 15 días como máximo, con su checklist y aviso en la Bandeja; en cero no se crea. Migraciones `20261231143938_seguimiento_de_cobro` (registro vacío, quedó anotado sin contenido en prueba) y `20261231144022_seguimiento_de_cobro_completo`.
- Vencimientos de IIBB San Luis de los anticipos 11 y 12 de 2026 (#34) (vencen en enero y febrero de 2027), de la Ley Impositiva 2026 de San Luis, art. 27; las DDJJ de enero ya no nacen sin fecha. Migración `20261231141820_iibb_san_luis_anticipos_11_12`.

## 30/12/2026

- Prueba completa de punta a punta (#33): desde la ficha, el jefe o el supervisor marca urgente, reasigna, anula y reabre una tarea anulada; una tarea de un mes cerrado se encuentra con el buscador y se corrige con una tarea anexa; en el catálogo el jefe ve a quién le toca cada caso y cómo vence, y lo cambia o lo quita. Textos corregidos para el jefe (reabrir, Hoy, Resumen, Cierre) y un aviso de "reabierta" que salía aunque la base lo rechazara. Sin migración.
- Documentación y trazabilidad: índice de toda la documentación, API de la base generada sola, registro de decisiones, este historial, instalación paso a paso; los repartos de una baja quedan en el historial, el historial se sella cada hora para detectar cualquier alteración, y pantalla **Historial de cambios** para el jefe y el administrador. Migración `20261230193859_trazabilidad`.
- Integridad de datos: nada repetido, nada que se pise y nada a medias con dos personas a la vez (#31). Migración `20261230185828_integridad_y_concurrencia`.
- Versionado: versiones estables, migraciones compatibles y vuelta a una versión anterior (#30). Migración `20261230164213_version_de_la_base`.
- Roles, permisos y aislamiento entre áreas (#29). Migración `20261230161157_roles_y_aislamiento`.
- Peso propuesto: el empleado propone y el jefe o el supervisor confirma (#28). Migración `20261230151847_peso_propuesto`.
- Lógica de negocio: cuentas iguales en todas las pantallas y errores de carga contemplados (#27). Migración `20261230142722_logica_de_negocio`.
- Arquitectura: capas, menú único y partes repetidas unificadas, sin cambios en lo que se ve (#25).
- Mantenimiento: monitor externo de Better Stack (#26) y frecuencia real del monitoreo de GitHub (#24).
- Dependencias: actualizaciones menores de paquetes (#18) y de las acciones de GitHub (#23).

## 29/12/2026

- Pruebas y calidad: de punta a punta en 3 navegadores, seguridad, carga con 300 personas y arreglo del primer ingreso (#22). Migración `20261230011500_ingreso_primera_vez`.
- Ronda de vale del 29/12: un solo ojo en la contraseña, globo en el mapa, menú de tema arriba, tareas de cada reemplazo y pantalla Calendario (#20). Migración `20261229210752_calendario_y_avisos`.
- Monitoreo y mantenimiento: registro de errores, disponibilidad, alertas, dependencias, auditorías y plan ante incidentes (#16). Migración `20261229205806_monitoreo_y_alertas`.
- Rendimiento: página más liviana, tablero con miles de tareas, caché y consultas más rápidas (#15). Migración `20261229203743_rendimiento_reglas_por_tarea`.
- Seguridad: cuentas solo por enlace al correo, límites, política de contenido y sesiones (#14). Migración `20261229182628_seguridad_ingreso_y_limites`.
- Publicación: pruebas antes de publicar, migraciones en orden y camino a producción (#13).
- Vencimientos impositivos desde el calendario oficial 2027 (#12). Migración `20261229180633_vencimientos_oficiales`.
- Baja de una persona: aviso al jefe y panel para repartir sus tareas (#8). Migración `20261229180257_baja_y_reparto`.
- Validaciones del servidor y comunicación con la base (#11). Migraciones `20261229180038_validaciones_y_api` y `20261229180247_catalogo_sin_tildes`.
- Página en blanco después de publicar: revalidar y recargar si faltan archivos (#10).
- Respaldo nocturno en Google Drive (#9). Migración `20261229174929_copia_de_respaldo`.
- Página y Supabase: más de 1000 filas, sesión vencida, reintentos, doble envío y errores visibles (#7).
- Revisión de la base de datos: 9 errores corregidos, respaldo y recuperación (#6). Migración `20261229173920_revision_base_de_datos`.
- Revisión de la página: doble firma, reemplazos, importes, fechas, búsqueda sin tildes y foco (#5).
- Feriados nacionales 2027, Ley 27.399 (#4). Migración `20261229172642_feriados_nacionales_2027`.
- Revisión del backend: 11 errores corregidos (#3). Migración `20261229171850_auditoria_backend`.
- El checklist del catálogo se agrega también a las tareas abiertas que no tienen. Migración `20261229150548_checklist_a_tareas_abiertas`.
- El mes se cierra solo el día 1 a las 00:20 y la pantalla Cierre lo explica. Migración `20261229131847_cierre_automatico_dia_1`.

## 28/12/2026

- Cierre de mes seguro: no antes de fin de mes, en orden, la revisión pasa al mes siguiente y marca "De diciembre". Migración `20261228203655_cierre_de_mes_seguro`.
- Notebook al 100%, columnas que se pliegan, menú Tema y Mi equipo como organigrama.
- Primera ronda de correcciones de vale: mover tarjetas, reabrir con aviso, pedir revisión, tareas mensuales con peso y checklist, modo oscuro, cierre por inactividad, catálogo sin duplicados. Migración `20261228193432_primera_ronda_correcciones`.
- Instalable desde el navegador.
- Pantallas: Ausencias, Accesos, Catálogo, Mejoras, buscador, hallazgos, primer ingreso, tutorial, celular; Bandeja, Pedidos, Mapa del mes, Resumen para el jefe y Carga de trabajo; Mi equipo; Cierre y Anotador; Tablero por estado; ingreso con enlace al correo; Hoy y ficha de tarea.
- Ajustes de seguridad tras revisar las 22 funciones que marcó Supabase. Migración `20261228035430_ajustes_de_seguridad`.

## 26/12/2026

- Base de datos y seguridad del tablero nuevo: organización y personas, catálogo y meses, quién ve qué, reglas de trabajo, apertura y cierre de mes, historial imborrable. Migraciones `20261226190853` a `20261226191302`.

## 17/12/2026

- Esqueleto del proyecto (React, Vite, TypeScript), pruebas automáticas y publicación en Cloudflare.
