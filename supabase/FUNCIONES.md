# Índice de la base

Generado por `node scripts/indice_funciones.mjs` a partir de `supabase/migrations`. No se edita a mano: GitHub verifica que esté al día.

Las migraciones solo van hacia adelante: cuando una función se corrige, se vuelve a definir en una migración nueva y **vale la última**. Esta tabla dice en qué archivo está la versión vigente de cada una (236 objetos; 53 se definieron más de una vez).

## Funciones

| Función | Versión vigente en | Veces definida |
|---|---|---|
| `privado.abrir_analisis_si_se_repite` | `20261231151724_control_y_auditoria` | 1 |
| `privado.antes_de_cada_pedido` | `20261231170540_clave_por_accion` | 1 |
| `privado.anular_firmas` | `20261231151724_control_y_auditoria` | 1 |
| `privado.areas_que_dirijo` | `20261229171850_auditoria_backend` | 1 |
| `privado.asiento_sugerido` | `20261231151724_control_y_auditoria` | 1 |
| `privado.atar_programacion_a_vencimiento` | `20261229180633_vencimientos_oficiales` | 1 |
| `privado.atar_programaciones_existentes` | `20261229180633_vencimientos_oficiales` | 1 |
| `privado.ausente` | `20261231190243_equipos_y_pedidos` | 1 |
| `privado.auth_clave_con_correo_confirmado` | `20261229182628_seguridad_ingreso_y_limites` | 1 |
| `privado.auth_limpiar_clave_al_confirmar` | `20261230011500_ingreso_primera_vez` | 1 |
| `privado.auth_usuario_permitido` | `20261230011500_ingreso_primera_vez` | 3 (antes: reglas_de_trabajo, seguridad_ingreso_y_limites) |
| `privado.auth_vincular_persona` | `20261226191202_reglas_de_trabajo` | 1 |
| `privado.avisar_cambio_clave` | `20261226191202_reglas_de_trabajo` | 1 |
| `privado.avisar_pedido_nuevo` | `20261231190243_equipos_y_pedidos` | 1 |
| `privado.bloquear_mes_cerrado` | `20261231151253_cobro_en_el_checklist` | 2 (antes: reglas_de_trabajo) |
| `privado.borrar_vencimiento_de_calendario` | `20261229180633_vencimientos_oficiales` | 1 |
| `privado.calcular_vence` | `20261231153751_cierre_y_mejora_continua` | 4 (antes: apertura_y_cierre_de_mes, vencimientos_oficiales, logica_de_negocio) |
| `privado.cantidad` | `20261229180257_baja_y_reparto` | 1 |
| `privado.cerrar_periodo_interno` | `20261229171850_auditoria_backend` | 2 (antes: cierre_de_mes_seguro) |
| `privado.cerrar_tarea` | `20261231151724_control_y_auditoria` | 4 (antes: reglas_de_trabajo, primera_ronda_correcciones, auditoria_backend) |
| `privado.cierres_del_area` | `20261231153751_cierre_y_mejora_continua` | 1 |
| `privado.clave_nombre` | `20261229180247_catalogo_sin_tildes` | 1 |
| `privado.comparto_area` | `20261226191037_quien_ve_que` | 1 |
| `privado.conciliacion_para_cambiar` | `20261231151724_control_y_auditoria` | 1 |
| `privado.crear_seguimiento_cobro` | `20261231151253_cobro_en_el_checklist` | 2 (antes: seguimiento_de_cobro_completo) |
| `privado.crear_tarea_de_programacion` | `20261228193432_primera_ronda_correcciones` | 1 |
| `privado.cubro_hoy` | `20261229171850_auditoria_backend` | 1 |
| `privado.despertar_avisos` | `20261231190853_posponer_avisos` | 1 |
| `privado.detalle_de_cambio` | `20261230193859_trazabilidad` | 1 |
| `privado.elegir_muestras` | `20261231151724_control_y_auditoria` | 1 |
| `privado.equipo_de` | `20261231192915_reporte_de_gestion` | 1 |
| `privado.es_admin` | `20261226191037_quien_ve_que` | 1 |
| `privado.es_habil` | `20261226191249_apertura_y_cierre_de_mes` | 1 |
| `privado.es_jefe_de` | `20261226191037_quien_ve_que` | 1 |
| `privado.estoy_en_area` | `20261226191037_quien_ve_que` | 1 |
| `privado.eventos_calendario` | `20261229210752_calendario_y_avisos` | 1 |
| `privado.exigir_en_area` | `20261229171850_auditoria_backend` | 1 |
| `privado.exigir_gestion` | `20261226191202_reglas_de_trabajo` | 1 |
| `privado.exigir_para_terminar` | `20261231152002_exigir_con_paso_de_cobro` | 4 (antes: primera_ronda_correcciones, cobro_en_el_checklist, control_y_auditoria) |
| `privado.exigir_trabajo` | `20261226191202_reglas_de_trabajo` | 1 |
| `privado.explicado_por_partidas` | `20261231151724_control_y_auditoria` | 1 |
| `privado.fecha_de_adopcion` | `20261231153751_cierre_y_mejora_continua` | 1 |
| `privado.fecha_de_alta` | `20261229173920_revision_base_de_datos` | 1 |
| `privado.fecha_prevista` | `20261229210752_calendario_y_avisos` | 1 |
| `privado.fin_de_mes_de` | `20261231151724_control_y_auditoria` | 1 |
| `privado.firmas_si_cambia_asiento` | `20261231151724_control_y_auditoria` | 1 |
| `privado.firmas_si_cambian_saldos` | `20261231151724_control_y_auditoria` | 1 |
| `privado.generar_periodo_interno` | `20261229171850_auditoria_backend` | 1 |
| `privado.gestiono_persona` | `20261226191037_quien_ve_que` | 1 |
| `privado.habil_anterior` | `20261226191249_apertura_y_cierre_de_mes` | 1 |
| `privado.habil_siguiente` | `20261226191249_apertura_y_cierre_de_mes` | 1 |
| `privado.habiles_entre` | `20261231153751_cierre_y_mejora_continua` | 1 |
| `privado.historial_sin_cobertura` | `20261230193859_trazabilidad` | 1 |
| `privado.hoy` | `20261226191037_quien_ve_que` | 1 |
| `privado.huella_historial` | `20261230193859_trazabilidad` | 1 |
| `privado.importe` | `20261230185828_integridad_y_concurrencia` | 1 |
| `privado.instructivo_a_revisar` | `20261231153751_cierre_y_mejora_continua` | 1 |
| `privado.jefe_del_acceso` | `20261226191037_quien_ve_que` | 1 |
| `privado.la_cubro_hoy` | `20261226191037_quien_ve_que` | 1 |
| `privado.limitar_frecuencia` | `20261229182628_seguridad_ingreso_y_limites` | 1 |
| `privado.limpiar_claves_accion` | `20261231170540_clave_por_accion` | 1 |
| `privado.limpiar_texto` | `20261229205806_monitoreo_y_alertas` | 1 |
| `privado.lista_partes` | `20261229180257_baja_y_reparto` | 1 |
| `privado.mayuscula_inicial` | `20261229180038_validaciones_y_api` | 1 |
| `privado.membresia_sin_superponer` | `20261229173920_revision_base_de_datos` | 1 |
| `privado.membresia_vigente` | `20261229171850_auditoria_backend` | 1 |
| `privado.mi_equipo` | `20261229171850_auditoria_backend` | 2 (antes: quien_ve_que) |
| `privado.mi_equipo_en` | `20261229171850_auditoria_backend` | 1 |
| `privado.mi_equipo_por_area` | `20261229171850_auditoria_backend` | 1 |
| `privado.minutos_tarea` | `20261229180038_validaciones_y_api` | 1 |
| `privado.mis_areas` | `20261229171850_auditoria_backend` | 1 |
| `privado.n_dia_habil` | `20261226191249_apertura_y_cierre_de_mes` | 1 |
| `privado.nombre_de_fila` | `20261230193859_trazabilidad` | 1 |
| `privado.nombre_de_tabla` | `20261230193859_trazabilidad` | 1 |
| `privado.nombre_mes` | `20261226191249_apertura_y_cierre_de_mes` | 1 |
| `privado.nombre_persona` | `20261228193432_primera_ronda_correcciones` | 1 |
| `privado.pasar_hallazgos_pendientes` | `20261229173920_revision_base_de_datos` | 1 |
| `privado.pasos_hechos` | `20261231151253_cobro_en_el_checklist` | 2 (antes: validaciones_y_api) |
| `privado.pasos_total` | `20261231151253_cobro_en_el_checklist` | 2 (antes: validaciones_y_api) |
| `privado.pasos_validos` | `20261229180038_validaciones_y_api` | 1 |
| `privado.pendientes_baja` | `20261229180257_baja_y_reparto` | 1 |
| `privado.periodo_abierto` | `20261226191037_quien_ve_que` | 1 |
| `privado.periodo_actual` | `20261226191202_reglas_de_trabajo` | 1 |
| `privado.periodo_inmutable` | `20261229173920_revision_base_de_datos` | 1 |
| `privado.persona_actual` | `20261226191037_quien_ve_que` | 1 |
| `privado.personas_de_mis_areas` | `20261229171850_auditoria_backend` | 1 |
| `privado.poner_paso_cobro` | `20261231151253_cobro_en_el_checklist` | 1 |
| `privado.preparar_pedido` | `20261231190243_equipos_y_pedidos` | 1 |
| `privado.puede_gestionar_tarea` | `20261229171850_auditoria_backend` | 2 (antes: quien_ve_que) |
| `privado.puede_trabajar_tarea` | `20261229171850_auditoria_backend` | 2 (antes: reglas_de_trabajo) |
| `privado.puede_ver_tarea` | `20261229171850_auditoria_backend` | 2 (antes: quien_ve_que) |
| `privado.recalcular_por_cierre` | `20261226191249_apertura_y_cierre_de_mes` | 1 |
| `privado.recalcular_por_feriado` | `20261229171850_auditoria_backend` | 1 |
| `privado.recalcular_por_vencimiento` | `20261229180633_vencimientos_oficiales` | 2 (antes: apertura_y_cierre_de_mes) |
| `privado.registrar_historial` | `20261230193859_trazabilidad` | 3 (antes: historial, revision_base_de_datos) |
| `privado.resumen_baja` | `20261229180257_baja_y_reparto` | 1 |
| `privado.revisar_indices` | `20261231190750_base_para_crecer` | 1 |
| `privado.revisar_salud` | `20261230193859_trazabilidad` | 2 (antes: monitoreo_y_alertas) |
| `privado.rol_en_area` | `20261226191037_quien_ve_que` | 1 |
| `privado.seguimiento_cobro_por_defecto` | `20261231144022_seguimiento_de_cobro_completo` | 1 |
| `privado.sellar_historial` | `20261230193859_trazabilidad` | 1 |
| `privado.sin_tildes` | `20261231190750_base_para_crecer` | 1 |
| `privado.sincronizar_vencimientos` | `20261229180633_vencimientos_oficiales` | 1 |
| `privado.sincronizar_vencimientos_disparador` | `20261229180633_vencimientos_oficiales` | 1 |
| `privado.solo_agregar` | `20261226191202_reglas_de_trabajo` | 1 |
| `privado.soy_titular` | `20261226191037_quien_ve_que` | 1 |
| `privado.sumar_habiles` | `20261231190243_equipos_y_pedidos` | 1 |
| `privado.superiores_de` | `20261228193432_primera_ronda_correcciones` | 1 |
| `privado.tarea_para_cambiar` | `20261226191202_reglas_de_trabajo` | 1 |
| `privado.tareas_consistencia` | `20261226191202_reglas_de_trabajo` | 1 |
| `privado.tareas_de_ausencia` | `20261229210752_calendario_y_avisos` | 1 |
| `privado.tareas_relaciones` | `20261230185828_integridad_y_concurrencia` | 1 |
| `privado.terminacion_cuit` | `20261229180633_vencimientos_oficiales` | 1 |
| `privado.texto` | `20261229180038_validaciones_y_api` | 1 |
| `privado.tipo_de_cambio` | `20261230193859_trazabilidad` | 1 |
| `privado.titulo_alerta` | `20261230193859_trazabilidad` | 2 (antes: monitoreo_y_alertas) |
| `privado.tolerancia_de` | `20261231151724_control_y_auditoria` | 1 |
| `privado.turno_por_persona` | `20261230185828_integridad_y_concurrencia` | 1 |
| `privado.validar_ausencia` | `20261230142722_logica_de_negocio` | 3 (antes: primera_ronda_correcciones, validaciones_y_api) |
| `privado.validar_cierre_empresa` | `20261229180038_validaciones_y_api` | 1 |
| `privado.validar_correo` | `20261226191202_reglas_de_trabajo` | 1 |
| `privado.validar_dependencia` | `20261230161157_roles_y_aislamiento` | 1 |
| `privado.validar_jefe_directo` | `20261230185828_integridad_y_concurrencia` | 3 (antes: ajustes_de_seguridad, auditoria_backend) |
| `privado.validar_largos` | `20261229180038_validaciones_y_api` | 1 |
| `privado.validar_nombre_catalogo` | `20261229180247_catalogo_sin_tildes` | 1 |
| `privado.validar_nota` | `20261229180038_validaciones_y_api` | 1 |
| `privado.validar_pedido` | `20261230161157_roles_y_aislamiento` | 2 (antes: validaciones_y_api) |
| `privado.validar_programacion` | `20261229180038_validaciones_y_api` | 2 (antes: auditoria_backend) |
| `privado.validar_programacion_unica` | `20261230185828_integridad_y_concurrencia` | 1 |
| `privado.validar_titular` | `20261229180038_validaciones_y_api` | 1 |
| `privado.validar_traspaso` | `20261230142722_logica_de_negocio` | 3 (antes: auditoria_backend, validaciones_y_api) |
| `privado.validar_ubicacion` | `20261229180038_validaciones_y_api` | 1 |
| `privado.validar_vence` | `20261229180038_validaciones_y_api` | 1 |
| `privado.valor_indicador` | `20261231153751_cierre_y_mejora_continua` | 1 |
| `privado.valor_legible` | `20261230193859_trazabilidad` | 1 |
| `privado.verificar_historial` | `20261230193859_trazabilidad` | 1 |
| `privado.yo` | `20261226191202_reglas_de_trabajo` | 1 |
| `public.abrir_meses_automatico` | `20261228203655_cierre_de_mes_seguro` | 2 (antes: apertura_y_cierre_de_mes) |
| `public.agregar_partida` | `20261231151724_control_y_auditoria` | 1 |
| `public.anular_tarea` | `20261229180038_validaciones_y_api` | 2 (antes: reglas_de_trabajo) |
| `public.asignar_pedido` | `20261231190243_equipos_y_pedidos` | 1 |
| `public.atar_mejora` | `20261231153751_cierre_y_mejora_continua` | 1 |
| `public.auditoria_del_historial` | `20261230193859_trazabilidad` | 1 |
| `public.avance_del_mes` | `20261228203655_cierre_de_mes_seguro` | 1 |
| `public.avance_objetivos` | `20261231153751_cierre_y_mejora_continua` | 1 |
| `public.avisar_instructivos_vencidos` | `20261231153751_cierre_y_mejora_continua` | 1 |
| `public.avisar_partidas_viejas` | `20261231151724_control_y_auditoria` | 1 |
| `public.avisar_pedidos_por_vencer` | `20261231190243_equipos_y_pedidos` | 1 |
| `public.bajas_del_area` | `20261229180257_baja_y_reparto` | 1 |
| `public.buscar_en_el_area` | `20261231190750_base_para_crecer` | 1 |
| `public.calendario` | `20261229210752_calendario_y_avisos` | 1 |
| `public.cambiar_en_lote` | `20261231190750_base_para_crecer` | 1 |
| `public.cambiar_interruptor` | `20261231190750_base_para_crecer` | 1 |
| `public.cambiar_membresia` | `20261229180038_validaciones_y_api` | 3 (antes: reglas_de_trabajo, ajustes_de_seguridad) |
| `public.capacidad_contra_carga` | `20261231190243_equipos_y_pedidos` | 1 |
| `public.cargar_fecha_oficial` | `20261229180633_vencimientos_oficiales` | 1 |
| `public.cargar_hallazgo` | `20261229180038_validaciones_y_api` | 2 (antes: reglas_de_trabajo) |
| `public.cerrar_meses_vencidos` | `20261229171850_auditoria_backend` | 3 (antes: cierre_de_mes_seguro, cierre_automatico_dia_1) |
| `public.cerrar_partida` | `20261231151724_control_y_auditoria` | 1 |
| `public.cerrar_periodo` | `20261228203655_cierre_de_mes_seguro` | 2 (antes: apertura_y_cierre_de_mes) |
| `public.clasificar_pedido` | `20261231190243_equipos_y_pedidos` | 1 |
| `public.cobros_por_seguir` | `20261231151253_cobro_en_el_checklist` | 1 |
| `public.completar_analisis` | `20261231151724_control_y_auditoria` | 1 |
| `public.copia_de_respaldo` | `20261229205806_monitoreo_y_alertas` | 2 (antes: copia_de_respaldo) |
| `public.corregir_hallazgo` | `20261228035430_ajustes_de_seguridad` | 2 (antes: reglas_de_trabajo) |
| `public.correos_por_enviar` | `20261229210752_calendario_y_avisos` | 2 (antes: baja_y_reparto) |
| `public.crear_acceso` | `20261230185828_integridad_y_concurrencia` | 1 |
| `public.crear_tarea` | `20261230151847_peso_propuesto` | 5 (antes: primera_ronda_correcciones, auditoria_backend, validaciones_y_api, catalogo_sin_tildes) |
| `public.crear_tarea_anexa` | `20261229180038_validaciones_y_api` | 2 (antes: reglas_de_trabajo) |
| `public.crear_tarea_suelta` | `20261229180038_validaciones_y_api` | 3 (antes: reglas_de_trabajo, auditoria_backend) |
| `public.dar_de_alta` | `20261229180038_validaciones_y_api` | 3 (antes: reglas_de_trabajo, ajustes_de_seguridad) |
| `public.dar_de_baja` | `20261229180257_baja_y_reparto` | 3 (antes: reglas_de_trabajo, ajustes_de_seguridad) |
| `public.decidir_seiri` | `20261231153751_cierre_y_mejora_continua` | 1 |
| `public.detener_cronometro` | `20261226191202_reglas_de_trabajo` | 1 |
| `public.duracion_cierres` | `20261231153751_cierre_y_mejora_continua` | 1 |
| `public.elegir_muestras_automatico` | `20261231151724_control_y_auditoria` | 1 |
| `public.estado_sistema` | `20261229205806_monitoreo_y_alertas` | 1 |
| `public.estandar_contra_real` | `20261231153751_cierre_y_mejora_continua` | 1 |
| `public.exportar_tareas` | `20261231190750_base_para_crecer` | 1 |
| `public.fijar_habilidad` | `20261231190243_equipos_y_pedidos` | 1 |
| `public.fijar_horas_semana` | `20261231190243_equipos_y_pedidos` | 1 |
| `public.fijar_peso` | `20261230161157_roles_y_aislamiento` | 4 (antes: primera_ronda_correcciones, auditoria_backend, peso_propuesto) |
| `public.fijar_pesos` | `20261230185828_integridad_y_concurrencia` | 1 |
| `public.generar_avisos_calendario` | `20261229210752_calendario_y_avisos` | 1 |
| `public.generar_periodo` | `20261229180038_validaciones_y_api` | 4 (antes: apertura_y_cierre_de_mes, primera_ronda_correcciones, auditoria_backend) |
| `public.guardar_ajustes_area` | `20261231151724_control_y_auditoria` | 1 |
| `public.guardar_ajustes_equipo` | `20261231190243_equipos_y_pedidos` | 1 |
| `public.guardar_checklist` | `20261231151253_cobro_en_el_checklist` | 5 (antes: checklist_a_tareas_abiertas, auditoria_backend, validaciones_y_api, roles_y_aislamiento) |
| `public.guardar_conciliacion` | `20261230185828_integridad_y_concurrencia` | 4 (antes: reglas_de_trabajo, ajustes_de_seguridad, validaciones_y_api) |
| `public.guardar_evidencia` | `20261231151724_control_y_auditoria` | 1 |
| `public.guardar_objetivo` | `20261231153751_cierre_y_mejora_continua` | 1 |
| `public.guardar_tarea_tipo` | `20261231151724_control_y_auditoria` | 2 (antes: integridad_y_concurrencia) |
| `public.guardar_tipo_pedido` | `20261231190243_equipos_y_pedidos` | 1 |
| `public.guardar_turno_pedidos` | `20261231190243_equipos_y_pedidos` | 1 |
| `public.hallazgos_repetidos` | `20261231151724_control_y_auditoria` | 1 |
| `public.historial_de_cambios` | `20261230193859_trazabilidad` | 1 |
| `public.impacto_mejora` | `20261231153751_cierre_y_mejora_continua` | 1 |
| `public.iniciar_cronometro` | `20261230185828_integridad_y_concurrencia` | 3 (antes: reglas_de_trabajo, validaciones_y_api) |
| `public.iniciar_tarea` | `20261226191202_reglas_de_trabajo` | 1 |
| `public.leer_instructivo` | `20261231153751_cierre_y_mejora_continua` | 1 |
| `public.marcar_cobro` | `20261231151253_cobro_en_el_checklist` | 1 |
| `public.marcar_correo_enviado` | `20261229180257_baja_y_reparto` | 1 |
| `public.marcar_paso` | `20261231151253_cobro_en_el_checklist` | 3 (antes: reglas_de_trabajo, validaciones_y_api) |
| `public.marcar_urgente` | `20261229180038_validaciones_y_api` | 2 (antes: reglas_de_trabajo) |
| `public.matriz_polivalencia` | `20261231190243_equipos_y_pedidos` | 1 |
| `public.mis_interruptores` | `20261231190750_base_para_crecer` | 1 |
| `public.ordenar_la_semana` | `20261231153751_cierre_y_mejora_continua` | 1 |
| `public.panel_baja` | `20261229180257_baja_y_reparto` | 1 |
| `public.partidas_de_conciliacion` | `20261231151724_control_y_auditoria` | 1 |
| `public.pedir_revision` | `20261229171850_auditoria_backend` | 2 (antes: primera_ronda_correcciones) |
| `public.plazo` | `20261231190243_equipos_y_pedidos` | 1 |
| `public.poner_esperando` | `20261230142722_logica_de_negocio` | 4 (antes: reglas_de_trabajo, ajustes_de_seguridad, validaciones_y_api) |
| `public.posponer_aviso` | `20261231190853_posponer_avisos` | 1 |
| `public.quitar_objetivo` | `20261231153751_cierre_y_mejora_continua` | 1 |
| `public.quitar_partida` | `20261231151724_control_y_auditoria` | 1 |
| `public.reabrir_tarea` | `20261229180038_validaciones_y_api` | 3 (antes: reglas_de_trabajo, primera_ronda_correcciones) |
| `public.reasignar_tarea` | `20261230142722_logica_de_negocio` | 4 (antes: reglas_de_trabajo, auditoria_backend, validaciones_y_api) |
| `public.registrar_error` | `20261229205806_monitoreo_y_alertas` | 1 |
| `public.registrar_muestreo` | `20261231151724_control_y_auditoria` | 1 |
| `public.registrar_velocidad` | `20261231190750_base_para_crecer` | 1 |
| `public.repartir_baja` | `20261229180257_baja_y_reparto` | 1 |
| `public.reporte_de_gestion` | `20261231192915_reporte_de_gestion` | 1 |
| `public.revisar_tarea` | `20261229180038_validaciones_y_api` | 4 (antes: reglas_de_trabajo, ajustes_de_seguridad, primera_ronda_correcciones) |
| `public.revision_de_accesos` | `20261229205806_monitoreo_y_alertas` | 1 |
| `public.riesgos_polivalencia` | `20261231190243_equipos_y_pedidos` | 1 |
| `public.sugerencias_de_indices` | `20261231190750_base_para_crecer` | 1 |
| `public.tareas_de_ausencia` | `20261230161157_roles_y_aislamiento` | 2 (antes: calendario_y_avisos) |
| `public.tendencia_hallazgos` | `20261231151724_control_y_auditoria` | 1 |
| `public.terminar_en_cero` | `20261229180038_validaciones_y_api` | 2 (antes: reglas_de_trabajo) |
| `public.terminar_tarea` | `20261228193432_primera_ronda_correcciones` | 2 (antes: reglas_de_trabajo) |
| `public.velocidad_real` | `20261231190750_base_para_crecer` | 1 |
| `public.verificar_instructivo` | `20261231153751_cierre_y_mejora_continua` | 1 |
| `public.version_base` | `20261230164213_version_de_la_base` | 1 |
| `public.volver_a_pendiente` | `20261228193432_primera_ronda_correcciones` | 1 |

## Vistas

| Vista | Versión vigente en | Veces definida |
|---|---|---|
| `public.tareas_con_mes` | `20261229180038_validaciones_y_api` | 3 (antes: apertura_y_cierre_de_mes, cierre_de_mes_seguro) |
| `public.tareas_origen_vencimiento` | `20261229180633_vencimientos_oficiales` | 1 |
