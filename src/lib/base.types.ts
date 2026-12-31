// Tipos de la base de prueba (twzklwjsrlkujjrexgyw), generados por Supabase. No editar a mano:
// después de cada migración, regenerarlos (ver MANTENIMIENTO.md, "Tipos de la base").
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.2"
  }
  public: {
    Tables: {
      accesos: {
        Row: {
          activo: boolean
          area_id: string
          direccion: string | null
          empresa_id: string | null
          id: string
          sitio: string
          usuario: string | null
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          area_id: string
          direccion?: string | null
          empresa_id?: string | null
          id?: string
          sitio: string
          usuario?: string | null
        }
        Update: {
          activo?: boolean
          area_id?: string
          direccion?: string | null
          empresa_id?: string | null
          id?: string
          sitio?: string
          usuario?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "accesos_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accesos_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      accesos_cambios: {
        Row: {
          acceso_id: string
          cambiado_el: string
          id: string
          persona_id: string
        }
        ComputedFields: never
        Insert: {
          acceso_id: string
          cambiado_el?: string
          id?: string
          persona_id: string
        }
        Update: {
          acceso_id?: string
          cambiado_el?: string
          id?: string
          persona_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "accesos_cambios_acceso_id_fkey"
            columns: ["acceso_id"]
            isOneToOne: false
            referencedRelation: "accesos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accesos_cambios_persona_id_fkey"
            columns: ["persona_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
        ]
      }
      accesos_titulares: {
        Row: {
          acceso_id: string
          persona_id: string
        }
        ComputedFields: never
        Insert: {
          acceso_id: string
          persona_id: string
        }
        Update: {
          acceso_id?: string
          persona_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "accesos_titulares_acceso_id_fkey"
            columns: ["acceso_id"]
            isOneToOne: false
            referencedRelation: "accesos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accesos_titulares_persona_id_fkey"
            columns: ["persona_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
        ]
      }
      ajustes_area: {
        Row: {
          actualizado_el: string
          actualizado_por: string | null
          area_id: string
          horas_semana: number
          muestreo_porcentaje: number
          plazo_pedidos: number
          tolerancia_conciliacion: number
        }
        ComputedFields: never
        Insert: {
          actualizado_el?: string
          actualizado_por?: string | null
          area_id: string
          horas_semana?: number
          muestreo_porcentaje?: number
          plazo_pedidos?: number
          tolerancia_conciliacion?: number
        }
        Update: {
          actualizado_el?: string
          actualizado_por?: string | null
          area_id?: string
          horas_semana?: number
          muestreo_porcentaje?: number
          plazo_pedidos?: number
          tolerancia_conciliacion?: number
        }
        Relationships: [
          {
            foreignKeyName: "ajustes_area_actualizado_por_fkey"
            columns: ["actualizado_por"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ajustes_area_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: true
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
        ]
      }
      ajustes_correo: {
        Row: {
          activo: boolean
          actualizado_el: string
          remitente: string | null
          una_sola: boolean
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          actualizado_el?: string
          remitente?: string | null
          una_sola?: boolean
        }
        Update: {
          activo?: boolean
          actualizado_el?: string
          remitente?: string | null
          una_sola?: boolean
        }
        Relationships: []
      }
      analisis_causa: {
        Row: {
          abierto_el: string
          area_id: string
          causa: string | null
          hecho_el: string | null
          hecho_por: string | null
          id: string
          mejora_id: string | null
          porques: string[] | null
          tarea_tipo_id: string
          tipo: Database["public"]["Enums"]["tipo_hallazgo"]
        }
        ComputedFields: never
        Insert: {
          abierto_el?: string
          area_id: string
          causa?: string | null
          hecho_el?: string | null
          hecho_por?: string | null
          id?: string
          mejora_id?: string | null
          porques?: string[] | null
          tarea_tipo_id: string
          tipo: Database["public"]["Enums"]["tipo_hallazgo"]
        }
        Update: {
          abierto_el?: string
          area_id?: string
          causa?: string | null
          hecho_el?: string | null
          hecho_por?: string | null
          id?: string
          mejora_id?: string | null
          porques?: string[] | null
          tarea_tipo_id?: string
          tipo?: Database["public"]["Enums"]["tipo_hallazgo"]
        }
        Relationships: [
          {
            foreignKeyName: "analisis_causa_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "analisis_causa_hecho_por_fkey"
            columns: ["hecho_por"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "analisis_causa_mejora_id_fkey"
            columns: ["mejora_id"]
            isOneToOne: false
            referencedRelation: "mejoras"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "analisis_causa_tarea_tipo_id_fkey"
            columns: ["tarea_tipo_id"]
            isOneToOne: false
            referencedRelation: "tareas_tipo"
            referencedColumns: ["id"]
          },
        ]
      }
      anotador: {
        Row: {
          creado_el: string
          id: string
          persona_id: string
          tarea_id: string | null
          texto: string
        }
        ComputedFields: never
        Insert: {
          creado_el?: string
          id?: string
          persona_id: string
          tarea_id?: string | null
          texto: string
        }
        Update: {
          creado_el?: string
          id?: string
          persona_id?: string
          tarea_id?: string | null
          texto?: string
        }
        Relationships: [
          {
            foreignKeyName: "anotador_persona_id_fkey"
            columns: ["persona_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "anotador_tarea_id_fkey"
            columns: ["tarea_id"]
            isOneToOne: false
            referencedRelation: "tareas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "anotador_tarea_id_fkey"
            columns: ["tarea_id"]
            isOneToOne: false
            referencedRelation: "tareas_con_mes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "anotador_tarea_id_fkey"
            columns: ["tarea_id"]
            isOneToOne: false
            referencedRelation: "tareas_origen_vencimiento"
            referencedColumns: ["tarea_id"]
          },
        ]
      }
      areas: {
        Row: {
          activa: boolean
          creada_el: string
          id: string
          nombre: string
        }
        ComputedFields: never
        Insert: {
          activa?: boolean
          creada_el?: string
          id?: string
          nombre: string
        }
        Update: {
          activa?: boolean
          creada_el?: string
          id?: string
          nombre?: string
        }
        Relationships: []
      }
      ausencias: {
        Row: {
          creada_el: string
          creada_por: string | null
          desde: string
          hasta: string
          id: string
          persona_id: string
          reemplazo_id: string | null
        }
        ComputedFields: never
        Insert: {
          creada_el?: string
          creada_por?: string | null
          desde: string
          hasta: string
          id?: string
          persona_id: string
          reemplazo_id?: string | null
        }
        Update: {
          creada_el?: string
          creada_por?: string | null
          desde?: string
          hasta?: string
          id?: string
          persona_id?: string
          reemplazo_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ausencias_creada_por_fkey"
            columns: ["creada_por"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ausencias_persona_id_fkey"
            columns: ["persona_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ausencias_reemplazo_id_fkey"
            columns: ["reemplazo_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
        ]
      }
      avisos: {
        Row: {
          baja_id: string | null
          clave: string | null
          creado_el: string
          enviado_correo_el: string | null
          id: string
          leido_el: string | null
          motivo: string
          persona_id: string
          pide_correo: boolean
          pospuesto_hasta: string | null
          pospuesto_por_novedad: boolean
          tarea_id: string | null
        }
        ComputedFields: never
        Insert: {
          baja_id?: string | null
          clave?: string | null
          creado_el?: string
          enviado_correo_el?: string | null
          id?: string
          leido_el?: string | null
          motivo: string
          persona_id: string
          pide_correo?: boolean
          pospuesto_hasta?: string | null
          pospuesto_por_novedad?: boolean
          tarea_id?: string | null
        }
        Update: {
          baja_id?: string | null
          clave?: string | null
          creado_el?: string
          enviado_correo_el?: string | null
          id?: string
          leido_el?: string | null
          motivo?: string
          persona_id?: string
          pide_correo?: boolean
          pospuesto_hasta?: string | null
          pospuesto_por_novedad?: boolean
          tarea_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "avisos_baja_id_fkey"
            columns: ["baja_id"]
            isOneToOne: false
            referencedRelation: "bajas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "avisos_persona_id_fkey"
            columns: ["persona_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "avisos_tarea_id_fkey"
            columns: ["tarea_id"]
            isOneToOne: false
            referencedRelation: "tareas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "avisos_tarea_id_fkey"
            columns: ["tarea_id"]
            isOneToOne: false
            referencedRelation: "tareas_con_mes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "avisos_tarea_id_fkey"
            columns: ["tarea_id"]
            isOneToOne: false
            referencedRelation: "tareas_origen_vencimiento"
            referencedColumns: ["tarea_id"]
          },
        ]
      }
      avisos_calendario: {
        Row: {
          actualizado_el: string
          ausencias: number | null
          cierre_ejercicio: number | null
          cierre_mes: number | null
          ganancias: number | null
          impuestos: number | null
          persona_id: string
        }
        ComputedFields: never
        Insert: {
          actualizado_el?: string
          ausencias?: number | null
          cierre_ejercicio?: number | null
          cierre_mes?: number | null
          ganancias?: number | null
          impuestos?: number | null
          persona_id: string
        }
        Update: {
          actualizado_el?: string
          ausencias?: number | null
          cierre_ejercicio?: number | null
          cierre_mes?: number | null
          ganancias?: number | null
          impuestos?: number | null
          persona_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "avisos_calendario_persona_id_fkey"
            columns: ["persona_id"]
            isOneToOne: true
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
        ]
      }
      bajas: {
        Row: {
          area_id: string
          dada_el: string
          dada_por: string | null
          efectiva_el: string
          id: string
          jefe_directo_id: string | null
          notas: string[]
          persona_id: string
          repartida_el: string | null
          rol: Database["public"]["Enums"]["rol_area"]
        }
        ComputedFields: never
        Insert: {
          area_id: string
          dada_el?: string
          dada_por?: string | null
          efectiva_el: string
          id?: string
          jefe_directo_id?: string | null
          notas?: string[]
          persona_id: string
          repartida_el?: string | null
          rol: Database["public"]["Enums"]["rol_area"]
        }
        Update: {
          area_id?: string
          dada_el?: string
          dada_por?: string | null
          efectiva_el?: string
          id?: string
          jefe_directo_id?: string | null
          notas?: string[]
          persona_id?: string
          repartida_el?: string | null
          rol?: Database["public"]["Enums"]["rol_area"]
        }
        Relationships: [
          {
            foreignKeyName: "bajas_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bajas_dada_por_fkey"
            columns: ["dada_por"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bajas_jefe_directo_id_fkey"
            columns: ["jefe_directo_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bajas_persona_id_fkey"
            columns: ["persona_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
        ]
      }
      calendario_fiscal: {
        Row: {
          consultado_el: string
          fecha: string
          fuente: string
          id: string
          impuesto: string
          organismo: string
          periodo: string
          terminacion: number
        }
        ComputedFields: never
        Insert: {
          consultado_el?: string
          fecha: string
          fuente: string
          id?: string
          impuesto: string
          organismo: string
          periodo: string
          terminacion: number
        }
        Update: {
          consultado_el?: string
          fecha?: string
          fuente?: string
          id?: string
          impuesto?: string
          organismo?: string
          periodo?: string
          terminacion?: number
        }
        Relationships: []
      }
      cierres_empresa: {
        Row: {
          empresa_id: string
          fecha_estimada: string | null
          fecha_real: string | null
          id: string
          periodo_id: string
        }
        ComputedFields: never
        Insert: {
          empresa_id: string
          fecha_estimada?: string | null
          fecha_real?: string | null
          id?: string
          periodo_id: string
        }
        Update: {
          empresa_id?: string
          fecha_estimada?: string | null
          fecha_real?: string | null
          id?: string
          periodo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cierres_empresa_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cierres_empresa_periodo_id_fkey"
            columns: ["periodo_id"]
            isOneToOne: false
            referencedRelation: "periodos"
            referencedColumns: ["id"]
          },
        ]
      }
      comentarios: {
        Row: {
          autor_id: string
          creado_el: string
          id: string
          tarea_id: string
          texto: string
        }
        ComputedFields: never
        Insert: {
          autor_id: string
          creado_el?: string
          id?: string
          tarea_id: string
          texto: string
        }
        Update: {
          autor_id?: string
          creado_el?: string
          id?: string
          tarea_id?: string
          texto?: string
        }
        Relationships: [
          {
            foreignKeyName: "comentarios_autor_id_fkey"
            columns: ["autor_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comentarios_tarea_id_fkey"
            columns: ["tarea_id"]
            isOneToOne: false
            referencedRelation: "tareas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comentarios_tarea_id_fkey"
            columns: ["tarea_id"]
            isOneToOne: false
            referencedRelation: "tareas_con_mes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comentarios_tarea_id_fkey"
            columns: ["tarea_id"]
            isOneToOne: false
            referencedRelation: "tareas_origen_vencimiento"
            referencedColumns: ["tarea_id"]
          },
        ]
      }
      conciliaciones: {
        Row: {
          actualizada_el: string
          diferencia: number | null
          explicacion: string | null
          saldo_libros: number | null
          saldo_otra_fuente: number | null
          tarea_id: string
        }
        ComputedFields: never
        Insert: {
          actualizada_el?: string
          diferencia?: never
          explicacion?: string | null
          saldo_libros?: number | null
          saldo_otra_fuente?: number | null
          tarea_id: string
        }
        Update: {
          actualizada_el?: string
          diferencia?: never
          explicacion?: string | null
          saldo_libros?: number | null
          saldo_otra_fuente?: number | null
          tarea_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "conciliaciones_tarea_id_fkey"
            columns: ["tarea_id"]
            isOneToOne: true
            referencedRelation: "tareas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conciliaciones_tarea_id_fkey"
            columns: ["tarea_id"]
            isOneToOne: true
            referencedRelation: "tareas_con_mes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conciliaciones_tarea_id_fkey"
            columns: ["tarea_id"]
            isOneToOne: true
            referencedRelation: "tareas_origen_vencimiento"
            referencedColumns: ["tarea_id"]
          },
        ]
      }
      dependencias: {
        Row: {
          depende_de_id: string
          tarea_tipo_id: string
        }
        ComputedFields: never
        Insert: {
          depende_de_id: string
          tarea_tipo_id: string
        }
        Update: {
          depende_de_id?: string
          tarea_tipo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "dependencias_depende_de_id_fkey"
            columns: ["depende_de_id"]
            isOneToOne: false
            referencedRelation: "tareas_tipo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dependencias_tarea_tipo_id_fkey"
            columns: ["tarea_tipo_id"]
            isOneToOne: false
            referencedRelation: "tareas_tipo"
            referencedColumns: ["id"]
          },
        ]
      }
      dominios_permitidos: {
        Row: {
          dominio: string
        }
        ComputedFields: never
        Insert: {
          dominio: string
        }
        Update: {
          dominio?: string
        }
        Relationships: []
      }
      empresas: {
        Row: {
          activa: boolean
          color: string | null
          cuit: string | null
          id: string
          nombre: string
          reporta_a_fabrica: boolean
        }
        ComputedFields: never
        Insert: {
          activa?: boolean
          color?: string | null
          cuit?: string | null
          id?: string
          nombre: string
          reporta_a_fabrica?: boolean
        }
        Update: {
          activa?: boolean
          color?: string | null
          cuit?: string | null
          id?: string
          nombre?: string
          reporta_a_fabrica?: boolean
        }
        Relationships: []
      }
      feriados: {
        Row: {
          alcance: Database["public"]["Enums"]["alcance_feriado"]
          fecha: string
          nombre: string
        }
        ComputedFields: never
        Insert: {
          alcance: Database["public"]["Enums"]["alcance_feriado"]
          fecha: string
          nombre: string
        }
        Update: {
          alcance?: Database["public"]["Enums"]["alcance_feriado"]
          fecha?: string
          nombre?: string
        }
        Relationships: []
      }
      firmas: {
        Row: {
          firmada_el: string
          id: string
          persona_id: string
          tarea_id: string
          tipo: Database["public"]["Enums"]["tipo_firma"]
        }
        ComputedFields: never
        Insert: {
          firmada_el?: string
          id?: string
          persona_id: string
          tarea_id: string
          tipo: Database["public"]["Enums"]["tipo_firma"]
        }
        Update: {
          firmada_el?: string
          id?: string
          persona_id?: string
          tarea_id?: string
          tipo?: Database["public"]["Enums"]["tipo_firma"]
        }
        Relationships: [
          {
            foreignKeyName: "firmas_persona_id_fkey"
            columns: ["persona_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "firmas_tarea_id_fkey"
            columns: ["tarea_id"]
            isOneToOne: false
            referencedRelation: "tareas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "firmas_tarea_id_fkey"
            columns: ["tarea_id"]
            isOneToOne: false
            referencedRelation: "tareas_con_mes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "firmas_tarea_id_fkey"
            columns: ["tarea_id"]
            isOneToOne: false
            referencedRelation: "tareas_origen_vencimiento"
            referencedColumns: ["tarea_id"]
          },
        ]
      }
      firmas_anuladas: {
        Row: {
          anulada_el: string
          anulada_por: string | null
          firma_id: string
          motivo: string
          tarea_id: string
        }
        ComputedFields: never
        Insert: {
          anulada_el?: string
          anulada_por?: string | null
          firma_id: string
          motivo: string
          tarea_id: string
        }
        Update: {
          anulada_el?: string
          anulada_por?: string | null
          firma_id?: string
          motivo?: string
          tarea_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "firmas_anuladas_anulada_por_fkey"
            columns: ["anulada_por"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "firmas_anuladas_firma_id_fkey"
            columns: ["firma_id"]
            isOneToOne: true
            referencedRelation: "firmas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "firmas_anuladas_tarea_id_fkey"
            columns: ["tarea_id"]
            isOneToOne: false
            referencedRelation: "tareas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "firmas_anuladas_tarea_id_fkey"
            columns: ["tarea_id"]
            isOneToOne: false
            referencedRelation: "tareas_con_mes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "firmas_anuladas_tarea_id_fkey"
            columns: ["tarea_id"]
            isOneToOne: false
            referencedRelation: "tareas_origen_vencimiento"
            referencedColumns: ["tarea_id"]
          },
        ]
      }
      habilidades: {
        Row: {
          fijado_el: string
          fijado_por: string | null
          nivel: Database["public"]["Enums"]["nivel_habilidad"]
          persona_id: string
          tarea_tipo_id: string
        }
        ComputedFields: never
        Insert: {
          fijado_el?: string
          fijado_por?: string | null
          nivel: Database["public"]["Enums"]["nivel_habilidad"]
          persona_id: string
          tarea_tipo_id: string
        }
        Update: {
          fijado_el?: string
          fijado_por?: string | null
          nivel?: Database["public"]["Enums"]["nivel_habilidad"]
          persona_id?: string
          tarea_tipo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "habilidades_fijado_por_fkey"
            columns: ["fijado_por"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "habilidades_persona_id_fkey"
            columns: ["persona_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "habilidades_tarea_tipo_id_fkey"
            columns: ["tarea_tipo_id"]
            isOneToOne: false
            referencedRelation: "tareas_tipo"
            referencedColumns: ["id"]
          },
        ]
      }
      hallazgos: {
        Row: {
          cargado_el: string
          cargado_por: string
          corregido: boolean
          corregido_el: string | null
          corregido_por: string | null
          detalle: string
          id: string
          tarea_id: string
          tipo: Database["public"]["Enums"]["tipo_hallazgo"]
        }
        ComputedFields: never
        Insert: {
          cargado_el?: string
          cargado_por: string
          corregido?: boolean
          corregido_el?: string | null
          corregido_por?: string | null
          detalle: string
          id?: string
          tarea_id: string
          tipo: Database["public"]["Enums"]["tipo_hallazgo"]
        }
        Update: {
          cargado_el?: string
          cargado_por?: string
          corregido?: boolean
          corregido_el?: string | null
          corregido_por?: string | null
          detalle?: string
          id?: string
          tarea_id?: string
          tipo?: Database["public"]["Enums"]["tipo_hallazgo"]
        }
        Relationships: [
          {
            foreignKeyName: "hallazgos_cargado_por_fkey"
            columns: ["cargado_por"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hallazgos_corregido_por_fkey"
            columns: ["corregido_por"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hallazgos_tarea_id_fkey"
            columns: ["tarea_id"]
            isOneToOne: false
            referencedRelation: "tareas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hallazgos_tarea_id_fkey"
            columns: ["tarea_id"]
            isOneToOne: false
            referencedRelation: "tareas_con_mes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hallazgos_tarea_id_fkey"
            columns: ["tarea_id"]
            isOneToOne: false
            referencedRelation: "tareas_origen_vencimiento"
            referencedColumns: ["tarea_id"]
          },
        ]
      }
      historial: {
        Row: {
          accion: string
          antes: Json | null
          area_id: string | null
          cuando: string
          despues: Json | null
          fila_id: string | null
          id: number
          quien_persona_id: string | null
          quien_usuario: string | null
          tabla: string
          tarea_id: string | null
        }
        ComputedFields: never
        Insert: {
          accion: string
          antes?: Json | null
          area_id?: string | null
          cuando?: string
          despues?: Json | null
          fila_id?: string | null
          id?: never
          quien_persona_id?: string | null
          quien_usuario?: string | null
          tabla: string
          tarea_id?: string | null
        }
        Update: {
          accion?: string
          antes?: Json | null
          area_id?: string | null
          cuando?: string
          despues?: Json | null
          fila_id?: string | null
          id?: never
          quien_persona_id?: string | null
          quien_usuario?: string | null
          tabla?: string
          tarea_id?: string | null
        }
        Relationships: []
      }
      historial_sellos: {
        Row: {
          desde_id: number
          filas: number
          hasta_id: number
          huella: string
          huella_anterior: string | null
          id: number
          sellado_el: string
        }
        ComputedFields: never
        Insert: {
          desde_id: number
          filas: number
          hasta_id: number
          huella: string
          huella_anterior?: string | null
          id?: never
          sellado_el?: string
        }
        Update: {
          desde_id?: number
          filas?: number
          hasta_id?: number
          huella?: string
          huella_anterior?: string | null
          id?: never
          sellado_el?: string
        }
        Relationships: []
      }
      interruptores: {
        Row: {
          area_id: string | null
          cambiado_el: string
          cambiado_por: string | null
          clave: string
          encendido: boolean
          id: string
          persona_id: string | null
        }
        ComputedFields: never
        Insert: {
          area_id?: string | null
          cambiado_el?: string
          cambiado_por?: string | null
          clave: string
          encendido: boolean
          id?: string
          persona_id?: string | null
        }
        Update: {
          area_id?: string | null
          cambiado_el?: string
          cambiado_por?: string | null
          clave?: string
          encendido?: boolean
          id?: string
          persona_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "interruptores_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "interruptores_cambiado_por_fkey"
            columns: ["cambiado_por"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "interruptores_clave_fkey"
            columns: ["clave"]
            isOneToOne: false
            referencedRelation: "interruptores_catalogo"
            referencedColumns: ["clave"]
          },
          {
            foreignKeyName: "interruptores_persona_id_fkey"
            columns: ["persona_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
        ]
      }
      interruptores_catalogo: {
        Row: {
          clave: string
          descripcion: string
          encendido_por_defecto: boolean
          titulo: string
        }
        ComputedFields: never
        Insert: {
          clave: string
          descripcion: string
          encendido_por_defecto?: boolean
          titulo: string
        }
        Update: {
          clave?: string
          descripcion?: string
          encendido_por_defecto?: boolean
          titulo?: string
        }
        Relationships: []
      }
      marcas: {
        Row: {
          activa: boolean
          empresa_id: string
          id: string
          nombre: string
        }
        ComputedFields: never
        Insert: {
          activa?: boolean
          empresa_id: string
          id?: string
          nombre: string
        }
        Update: {
          activa?: boolean
          empresa_id?: string
          id?: string
          nombre?: string
        }
        Relationships: [
          {
            foreignKeyName: "marcas_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      mejoras: {
        Row: {
          adoptada_el: string | null
          area_id: string
          creada_el: string
          detalle: string | null
          estado: Database["public"]["Enums"]["estado_mejora"]
          id: string
          propuesta_por: string
          titulo: string
        }
        ComputedFields: never
        Insert: {
          adoptada_el?: string | null
          area_id: string
          creada_el?: string
          detalle?: string | null
          estado?: Database["public"]["Enums"]["estado_mejora"]
          id?: string
          propuesta_por: string
          titulo: string
        }
        Update: {
          adoptada_el?: string | null
          area_id?: string
          creada_el?: string
          detalle?: string | null
          estado?: Database["public"]["Enums"]["estado_mejora"]
          id?: string
          propuesta_por?: string
          titulo?: string
        }
        Relationships: [
          {
            foreignKeyName: "mejoras_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mejoras_propuesta_por_fkey"
            columns: ["propuesta_por"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
        ]
      }
      mejoras_tareas: {
        Row: {
          mejora_id: string
          tarea_tipo_id: string
        }
        ComputedFields: never
        Insert: {
          mejora_id: string
          tarea_tipo_id: string
        }
        Update: {
          mejora_id?: string
          tarea_tipo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mejoras_tareas_mejora_id_fkey"
            columns: ["mejora_id"]
            isOneToOne: false
            referencedRelation: "mejoras"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mejoras_tareas_tarea_tipo_id_fkey"
            columns: ["tarea_tipo_id"]
            isOneToOne: false
            referencedRelation: "tareas_tipo"
            referencedColumns: ["id"]
          },
        ]
      }
      membresias: {
        Row: {
          area_id: string
          desde: string
          hasta: string | null
          horas_semana: number | null
          id: string
          jefe_directo_id: string | null
          persona_id: string
          rol: Database["public"]["Enums"]["rol_area"]
        }
        ComputedFields: never
        Insert: {
          area_id: string
          desde?: string
          hasta?: string | null
          horas_semana?: number | null
          id?: string
          jefe_directo_id?: string | null
          persona_id: string
          rol: Database["public"]["Enums"]["rol_area"]
        }
        Update: {
          area_id?: string
          desde?: string
          hasta?: string | null
          horas_semana?: number | null
          id?: string
          jefe_directo_id?: string | null
          persona_id?: string
          rol?: Database["public"]["Enums"]["rol_area"]
        }
        Relationships: [
          {
            foreignKeyName: "membresias_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "membresias_jefe_directo_id_fkey"
            columns: ["jefe_directo_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "membresias_persona_id_fkey"
            columns: ["persona_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
        ]
      }
      muestreos: {
        Row: {
          area_id: string
          elegida_el: string
          id: string
          nota: string | null
          resultado: string | null
          revisada_el: string | null
          revisada_por: string | null
          revisor_id: string
          tarea_id: string
        }
        ComputedFields: never
        Insert: {
          area_id: string
          elegida_el?: string
          id?: string
          nota?: string | null
          resultado?: string | null
          revisada_el?: string | null
          revisada_por?: string | null
          revisor_id: string
          tarea_id: string
        }
        Update: {
          area_id?: string
          elegida_el?: string
          id?: string
          nota?: string | null
          resultado?: string | null
          revisada_el?: string | null
          revisada_por?: string | null
          revisor_id?: string
          tarea_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "muestreos_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "muestreos_revisada_por_fkey"
            columns: ["revisada_por"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "muestreos_revisor_id_fkey"
            columns: ["revisor_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "muestreos_tarea_id_fkey"
            columns: ["tarea_id"]
            isOneToOne: true
            referencedRelation: "tareas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "muestreos_tarea_id_fkey"
            columns: ["tarea_id"]
            isOneToOne: true
            referencedRelation: "tareas_con_mes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "muestreos_tarea_id_fkey"
            columns: ["tarea_id"]
            isOneToOne: true
            referencedRelation: "tareas_origen_vencimiento"
            referencedColumns: ["tarea_id"]
          },
        ]
      }
      objetivos: {
        Row: {
          anio: number
          area_id: string
          creado_el: string
          creado_por: string | null
          descripcion: string | null
          empresa_id: string | null
          id: string
          indicador: Database["public"]["Enums"]["indicador_objetivo"]
          meta: number
          trimestre: number
        }
        ComputedFields: never
        Insert: {
          anio: number
          area_id: string
          creado_el?: string
          creado_por?: string | null
          descripcion?: string | null
          empresa_id?: string | null
          id?: string
          indicador: Database["public"]["Enums"]["indicador_objetivo"]
          meta: number
          trimestre: number
        }
        Update: {
          anio?: number
          area_id?: string
          creado_el?: string
          creado_por?: string | null
          descripcion?: string | null
          empresa_id?: string | null
          id?: string
          indicador?: Database["public"]["Enums"]["indicador_objetivo"]
          meta?: number
          trimestre?: number
        }
        Relationships: [
          {
            foreignKeyName: "objetivos_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "objetivos_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "objetivos_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      obligaciones: {
        Row: {
          activa: boolean
          empresa_id: string
          id: string
          impuesto: string
          organismo: string
          periodos: number[] | null
        }
        ComputedFields: never
        Insert: {
          activa?: boolean
          empresa_id: string
          id?: string
          impuesto: string
          organismo: string
          periodos?: number[] | null
        }
        Update: {
          activa?: boolean
          empresa_id?: string
          id?: string
          impuesto?: string
          organismo?: string
          periodos?: number[] | null
        }
        Relationships: [
          {
            foreignKeyName: "obligaciones_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
        ]
      }
      partidas_conciliacion: {
        Row: {
          area_id: string
          avisada_el: string | null
          cerrada_el: string | null
          cerrada_en_tarea_id: string | null
          cerrada_por: string | null
          comprobante: string | null
          creada_el: string
          creada_por: string | null
          descripcion: string
          fecha: string
          id: string
          importe: number
          programacion_id: string | null
          tarea_id: string
          tipo: Database["public"]["Enums"]["tipo_partida"]
        }
        ComputedFields: never
        Insert: {
          area_id: string
          avisada_el?: string | null
          cerrada_el?: string | null
          cerrada_en_tarea_id?: string | null
          cerrada_por?: string | null
          comprobante?: string | null
          creada_el?: string
          creada_por?: string | null
          descripcion: string
          fecha: string
          id?: string
          importe: number
          programacion_id?: string | null
          tarea_id: string
          tipo: Database["public"]["Enums"]["tipo_partida"]
        }
        Update: {
          area_id?: string
          avisada_el?: string | null
          cerrada_el?: string | null
          cerrada_en_tarea_id?: string | null
          cerrada_por?: string | null
          comprobante?: string | null
          creada_el?: string
          creada_por?: string | null
          descripcion?: string
          fecha?: string
          id?: string
          importe?: number
          programacion_id?: string | null
          tarea_id?: string
          tipo?: Database["public"]["Enums"]["tipo_partida"]
        }
        Relationships: [
          {
            foreignKeyName: "partidas_conciliacion_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partidas_conciliacion_cerrada_en_tarea_id_fkey"
            columns: ["cerrada_en_tarea_id"]
            isOneToOne: false
            referencedRelation: "tareas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partidas_conciliacion_cerrada_en_tarea_id_fkey"
            columns: ["cerrada_en_tarea_id"]
            isOneToOne: false
            referencedRelation: "tareas_con_mes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partidas_conciliacion_cerrada_en_tarea_id_fkey"
            columns: ["cerrada_en_tarea_id"]
            isOneToOne: false
            referencedRelation: "tareas_origen_vencimiento"
            referencedColumns: ["tarea_id"]
          },
          {
            foreignKeyName: "partidas_conciliacion_cerrada_por_fkey"
            columns: ["cerrada_por"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partidas_conciliacion_creada_por_fkey"
            columns: ["creada_por"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partidas_conciliacion_programacion_id_fkey"
            columns: ["programacion_id"]
            isOneToOne: false
            referencedRelation: "programaciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partidas_conciliacion_tarea_id_fkey"
            columns: ["tarea_id"]
            isOneToOne: false
            referencedRelation: "tareas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partidas_conciliacion_tarea_id_fkey"
            columns: ["tarea_id"]
            isOneToOne: false
            referencedRelation: "tareas_con_mes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "partidas_conciliacion_tarea_id_fkey"
            columns: ["tarea_id"]
            isOneToOne: false
            referencedRelation: "tareas_origen_vencimiento"
            referencedColumns: ["tarea_id"]
          },
        ]
      }
      pedidos: {
        Row: {
          area_destino_id: string
          area_origen_id: string | null
          avisado_vence_el: string | null
          avisado_vencido_el: string | null
          canal: Database["public"]["Enums"]["canal_pedido"]
          clasificado_el: string | null
          creado_el: string
          creado_por: string
          detalle: string
          duplicado_de: string | null
          estado: Database["public"]["Enums"]["estado_pedido"]
          externo: string | null
          id: string
          motivo: string | null
          pedido_por_id: string | null
          pedido_por_texto: string | null
          pospuesto_hasta: string | null
          responsable_id: string | null
          tarea_id: string | null
          tipo_id: string | null
          vence_el: string | null
          plazo: string | null
        }
        ComputedFields: "plazo"
        Insert: {
          area_destino_id: string
          area_origen_id?: string | null
          avisado_vence_el?: string | null
          avisado_vencido_el?: string | null
          canal?: Database["public"]["Enums"]["canal_pedido"]
          clasificado_el?: string | null
          creado_el?: string
          creado_por: string
          detalle: string
          duplicado_de?: string | null
          estado?: Database["public"]["Enums"]["estado_pedido"]
          externo?: string | null
          id?: string
          motivo?: string | null
          pedido_por_id?: string | null
          pedido_por_texto?: string | null
          pospuesto_hasta?: string | null
          responsable_id?: string | null
          tarea_id?: string | null
          tipo_id?: string | null
          vence_el?: string | null
        }
        Update: {
          area_destino_id?: string
          area_origen_id?: string | null
          avisado_vence_el?: string | null
          avisado_vencido_el?: string | null
          canal?: Database["public"]["Enums"]["canal_pedido"]
          clasificado_el?: string | null
          creado_el?: string
          creado_por?: string
          detalle?: string
          duplicado_de?: string | null
          estado?: Database["public"]["Enums"]["estado_pedido"]
          externo?: string | null
          id?: string
          motivo?: string | null
          pedido_por_id?: string | null
          pedido_por_texto?: string | null
          pospuesto_hasta?: string | null
          responsable_id?: string | null
          tarea_id?: string | null
          tipo_id?: string | null
          vence_el?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pedidos_area_destino_id_fkey"
            columns: ["area_destino_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedidos_area_origen_id_fkey"
            columns: ["area_origen_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedidos_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedidos_duplicado_de_fkey"
            columns: ["duplicado_de"]
            isOneToOne: false
            referencedRelation: "pedidos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedidos_pedido_por_id_fkey"
            columns: ["pedido_por_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedidos_responsable_id_fkey"
            columns: ["responsable_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedidos_tarea_id_fkey"
            columns: ["tarea_id"]
            isOneToOne: false
            referencedRelation: "tareas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedidos_tarea_id_fkey"
            columns: ["tarea_id"]
            isOneToOne: false
            referencedRelation: "tareas_con_mes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pedidos_tarea_id_fkey"
            columns: ["tarea_id"]
            isOneToOne: false
            referencedRelation: "tareas_origen_vencimiento"
            referencedColumns: ["tarea_id"]
          },
          {
            foreignKeyName: "pedidos_tipo_id_fkey"
            columns: ["tipo_id"]
            isOneToOne: false
            referencedRelation: "tipos_pedido"
            referencedColumns: ["id"]
          },
        ]
      }
      periodos: {
        Row: {
          abierto_el: string
          anio: number
          area_id: string
          cerrado_el: string | null
          cerrado_por: string | null
          estado: Database["public"]["Enums"]["estado_periodo"]
          id: string
          mes: number
        }
        ComputedFields: never
        Insert: {
          abierto_el?: string
          anio: number
          area_id: string
          cerrado_el?: string | null
          cerrado_por?: string | null
          estado?: Database["public"]["Enums"]["estado_periodo"]
          id?: string
          mes: number
        }
        Update: {
          abierto_el?: string
          anio?: number
          area_id?: string
          cerrado_el?: string | null
          cerrado_por?: string | null
          estado?: Database["public"]["Enums"]["estado_periodo"]
          id?: string
          mes?: number
        }
        Relationships: [
          {
            foreignKeyName: "periodos_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "periodos_cerrado_por_fkey"
            columns: ["cerrado_por"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
        ]
      }
      personas: {
        Row: {
          activa: boolean
          auth_user_id: string | null
          correo: string
          creada_el: string
          creada_por: string | null
          es_admin: boolean
          id: string
          nombre: string
          ve_todas_las_areas: boolean
        }
        ComputedFields: never
        Insert: {
          activa?: boolean
          auth_user_id?: string | null
          correo: string
          creada_el?: string
          creada_por?: string | null
          es_admin?: boolean
          id?: string
          nombre: string
          ve_todas_las_areas?: boolean
        }
        Update: {
          activa?: boolean
          auth_user_id?: string | null
          correo?: string
          creada_el?: string
          creada_por?: string | null
          es_admin?: boolean
          id?: string
          nombre?: string
          ve_todas_las_areas?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "personas_creada_por_fkey"
            columns: ["creada_por"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
        ]
      }
      programaciones: {
        Row: {
          activa: boolean
          creada_el: string
          dia: number | null
          dias_antes: number
          dias_despues: number
          empresa_id: string | null
          id: string
          meses: number[] | null
          minutos_estandar: number | null
          obligacion_id: string | null
          peso: number | null
          peso_propuesto: number | null
          peso_propuesto_por: string | null
          referencia: string | null
          regla: Database["public"]["Enums"]["regla_fecha"]
          responsable_id: string
          revisor_id: string | null
          sucursal_id: string | null
          tarea_tipo_id: string
          unidad_id: string | null
        }
        ComputedFields: never
        Insert: {
          activa?: boolean
          creada_el?: string
          dia?: number | null
          dias_antes?: number
          dias_despues?: number
          empresa_id?: string | null
          id?: string
          meses?: number[] | null
          minutos_estandar?: number | null
          obligacion_id?: string | null
          peso?: number | null
          peso_propuesto?: number | null
          peso_propuesto_por?: string | null
          referencia?: string | null
          regla?: Database["public"]["Enums"]["regla_fecha"]
          responsable_id: string
          revisor_id?: string | null
          sucursal_id?: string | null
          tarea_tipo_id: string
          unidad_id?: string | null
        }
        Update: {
          activa?: boolean
          creada_el?: string
          dia?: number | null
          dias_antes?: number
          dias_despues?: number
          empresa_id?: string | null
          id?: string
          meses?: number[] | null
          minutos_estandar?: number | null
          obligacion_id?: string | null
          peso?: number | null
          peso_propuesto?: number | null
          peso_propuesto_por?: string | null
          referencia?: string | null
          regla?: Database["public"]["Enums"]["regla_fecha"]
          responsable_id?: string
          revisor_id?: string | null
          sucursal_id?: string | null
          tarea_tipo_id?: string
          unidad_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "programaciones_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "programaciones_obligacion_id_fkey"
            columns: ["obligacion_id"]
            isOneToOne: false
            referencedRelation: "obligaciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "programaciones_peso_propuesto_por_fkey"
            columns: ["peso_propuesto_por"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "programaciones_responsable_id_fkey"
            columns: ["responsable_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "programaciones_revisor_id_fkey"
            columns: ["revisor_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "programaciones_sucursal_id_fkey"
            columns: ["sucursal_id"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "programaciones_tarea_tipo_id_fkey"
            columns: ["tarea_tipo_id"]
            isOneToOne: false
            referencedRelation: "tareas_tipo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "programaciones_unidad_id_fkey"
            columns: ["unidad_id"]
            isOneToOne: false
            referencedRelation: "unidades"
            referencedColumns: ["id"]
          },
        ]
      }
      reasignaciones_baja: {
        Row: {
          a_id: string
          baja_id: string
          cuando: string
          descripcion: string
          id: number
          objeto_id: string
          por_id: string
          que: string
        }
        ComputedFields: never
        Insert: {
          a_id: string
          baja_id: string
          cuando?: string
          descripcion: string
          id?: never
          objeto_id: string
          por_id: string
          que: string
        }
        Update: {
          a_id?: string
          baja_id?: string
          cuando?: string
          descripcion?: string
          id?: never
          objeto_id?: string
          por_id?: string
          que?: string
        }
        Relationships: [
          {
            foreignKeyName: "reasignaciones_baja_a_id_fkey"
            columns: ["a_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reasignaciones_baja_baja_id_fkey"
            columns: ["baja_id"]
            isOneToOne: false
            referencedRelation: "bajas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reasignaciones_baja_por_id_fkey"
            columns: ["por_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
        ]
      }
      seiri_decisiones: {
        Row: {
          area_id: string
          decidido_el: string
          decidido_por: string | null
          decision: string
          hasta: string | null
          id: string
          objeto_id: string
          tipo: string
        }
        ComputedFields: never
        Insert: {
          area_id: string
          decidido_el?: string
          decidido_por?: string | null
          decision: string
          hasta?: string | null
          id?: string
          objeto_id: string
          tipo: string
        }
        Update: {
          area_id?: string
          decidido_el?: string
          decidido_por?: string | null
          decision?: string
          hasta?: string | null
          id?: string
          objeto_id?: string
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "seiri_decisiones_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "seiri_decisiones_decidido_por_fkey"
            columns: ["decidido_por"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
        ]
      }
      sucursales: {
        Row: {
          activa: boolean
          alcance_feriados: Database["public"]["Enums"]["alcance_feriado"]
          id: string
          nombre: string
        }
        ComputedFields: never
        Insert: {
          activa?: boolean
          alcance_feriados?: Database["public"]["Enums"]["alcance_feriado"]
          id?: string
          nombre: string
        }
        Update: {
          activa?: boolean
          alcance_feriados?: Database["public"]["Enums"]["alcance_feriado"]
          id?: string
          nombre?: string
        }
        Relationships: []
      }
      tareas: {
        Row: {
          area_id: string
          asiento_quiter: string | null
          creada_el: string
          creada_por: string | null
          detalle: string | null
          doble_firma: boolean
          empresa_id: string | null
          esperando_a: string | null
          esperando_desde: string | null
          estado: Database["public"]["Enums"]["estado_tarea"]
          estado_al_cierre: Database["public"]["Enums"]["estado_tarea"] | null
          evidencia_ruta: string | null
          id: string
          iniciada_el: string | null
          motivo_en_cero: string | null
          nombre: string
          origen: Database["public"]["Enums"]["origen_tarea"]
          periodo_id: string
          periodo_origen_id: string | null
          permite_en_cero: boolean
          peso: number
          programacion_id: string | null
          responsable_id: string
          resultado: Database["public"]["Enums"]["resultado_tarea"] | null
          revisor_id: string | null
          ruta_papel: string | null
          seguimiento_de: string | null
          sucursal_id: string | null
          tarea_origen_id: string | null
          tarea_tipo_id: string | null
          terminada_el: string | null
          terminada_por: string | null
          tipo: Database["public"]["Enums"]["tipo_tarea"]
          unidad_id: string | null
          urgente: boolean
          vence_el: string | null
        }
        ComputedFields: never
        Insert: {
          area_id: string
          asiento_quiter?: string | null
          creada_el?: string
          creada_por?: string | null
          detalle?: string | null
          doble_firma?: boolean
          empresa_id?: string | null
          esperando_a?: string | null
          esperando_desde?: string | null
          estado?: Database["public"]["Enums"]["estado_tarea"]
          estado_al_cierre?: Database["public"]["Enums"]["estado_tarea"] | null
          evidencia_ruta?: string | null
          id?: string
          iniciada_el?: string | null
          motivo_en_cero?: string | null
          nombre: string
          origen: Database["public"]["Enums"]["origen_tarea"]
          periodo_id: string
          periodo_origen_id?: string | null
          permite_en_cero?: boolean
          peso?: number
          programacion_id?: string | null
          responsable_id: string
          resultado?: Database["public"]["Enums"]["resultado_tarea"] | null
          revisor_id?: string | null
          ruta_papel?: string | null
          seguimiento_de?: string | null
          sucursal_id?: string | null
          tarea_origen_id?: string | null
          tarea_tipo_id?: string | null
          terminada_el?: string | null
          terminada_por?: string | null
          tipo?: Database["public"]["Enums"]["tipo_tarea"]
          unidad_id?: string | null
          urgente?: boolean
          vence_el?: string | null
        }
        Update: {
          area_id?: string
          asiento_quiter?: string | null
          creada_el?: string
          creada_por?: string | null
          detalle?: string | null
          doble_firma?: boolean
          empresa_id?: string | null
          esperando_a?: string | null
          esperando_desde?: string | null
          estado?: Database["public"]["Enums"]["estado_tarea"]
          estado_al_cierre?: Database["public"]["Enums"]["estado_tarea"] | null
          evidencia_ruta?: string | null
          id?: string
          iniciada_el?: string | null
          motivo_en_cero?: string | null
          nombre?: string
          origen?: Database["public"]["Enums"]["origen_tarea"]
          periodo_id?: string
          periodo_origen_id?: string | null
          permite_en_cero?: boolean
          peso?: number
          programacion_id?: string | null
          responsable_id?: string
          resultado?: Database["public"]["Enums"]["resultado_tarea"] | null
          revisor_id?: string | null
          ruta_papel?: string | null
          seguimiento_de?: string | null
          sucursal_id?: string | null
          tarea_origen_id?: string | null
          tarea_tipo_id?: string | null
          terminada_el?: string | null
          terminada_por?: string | null
          tipo?: Database["public"]["Enums"]["tipo_tarea"]
          unidad_id?: string | null
          urgente?: boolean
          vence_el?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tareas_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tareas_creada_por_fkey"
            columns: ["creada_por"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tareas_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tareas_periodo_id_fkey"
            columns: ["periodo_id"]
            isOneToOne: false
            referencedRelation: "periodos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tareas_periodo_origen_id_fkey"
            columns: ["periodo_origen_id"]
            isOneToOne: false
            referencedRelation: "periodos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tareas_programacion_id_fkey"
            columns: ["programacion_id"]
            isOneToOne: false
            referencedRelation: "programaciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tareas_responsable_id_fkey"
            columns: ["responsable_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tareas_revisor_id_fkey"
            columns: ["revisor_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tareas_seguimiento_de_fkey"
            columns: ["seguimiento_de"]
            isOneToOne: false
            referencedRelation: "tareas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tareas_seguimiento_de_fkey"
            columns: ["seguimiento_de"]
            isOneToOne: false
            referencedRelation: "tareas_con_mes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tareas_seguimiento_de_fkey"
            columns: ["seguimiento_de"]
            isOneToOne: false
            referencedRelation: "tareas_origen_vencimiento"
            referencedColumns: ["tarea_id"]
          },
          {
            foreignKeyName: "tareas_sucursal_id_fkey"
            columns: ["sucursal_id"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tareas_tarea_origen_id_fkey"
            columns: ["tarea_origen_id"]
            isOneToOne: false
            referencedRelation: "tareas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tareas_tarea_origen_id_fkey"
            columns: ["tarea_origen_id"]
            isOneToOne: false
            referencedRelation: "tareas_con_mes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tareas_tarea_origen_id_fkey"
            columns: ["tarea_origen_id"]
            isOneToOne: false
            referencedRelation: "tareas_origen_vencimiento"
            referencedColumns: ["tarea_id"]
          },
          {
            foreignKeyName: "tareas_tarea_tipo_id_fkey"
            columns: ["tarea_tipo_id"]
            isOneToOne: false
            referencedRelation: "tareas_tipo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tareas_terminada_por_fkey"
            columns: ["terminada_por"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tareas_unidad_id_fkey"
            columns: ["unidad_id"]
            isOneToOne: false
            referencedRelation: "unidades"
            referencedColumns: ["id"]
          },
        ]
      }
      tareas_pasos: {
        Row: {
          es_cobro: boolean | null
          es_control: boolean
          hecho: boolean
          hecho_el: string | null
          hecho_por: string | null
          id: string
          orden: number
          pide_respaldo: boolean
          ruta_respaldo: string | null
          tarea_id: string
          texto: string
          vence_el: string | null
        }
        ComputedFields: never
        Insert: {
          es_cobro?: never
          es_control?: boolean
          hecho?: boolean
          hecho_el?: string | null
          hecho_por?: string | null
          id?: string
          orden: number
          pide_respaldo?: boolean
          ruta_respaldo?: string | null
          tarea_id: string
          texto: string
          vence_el?: string | null
        }
        Update: {
          es_cobro?: never
          es_control?: boolean
          hecho?: boolean
          hecho_el?: string | null
          hecho_por?: string | null
          id?: string
          orden?: number
          pide_respaldo?: boolean
          ruta_respaldo?: string | null
          tarea_id?: string
          texto?: string
          vence_el?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tareas_pasos_hecho_por_fkey"
            columns: ["hecho_por"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tareas_pasos_tarea_id_fkey"
            columns: ["tarea_id"]
            isOneToOne: false
            referencedRelation: "tareas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tareas_pasos_tarea_id_fkey"
            columns: ["tarea_id"]
            isOneToOne: false
            referencedRelation: "tareas_con_mes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tareas_pasos_tarea_id_fkey"
            columns: ["tarea_id"]
            isOneToOne: false
            referencedRelation: "tareas_origen_vencimiento"
            referencedColumns: ["tarea_id"]
          },
        ]
      }
      tareas_tipo: {
        Row: {
          activa: boolean
          area_id: string
          creada_el: string
          doble_firma: boolean
          id: string
          instructivo: string | null
          instructivo_avisado_el: string | null
          instructivo_dueno_id: string | null
          instructivo_para_revisar: string | null
          instructivo_revisado_hasta: string | null
          minutos_estandar: number | null
          nombre: string
          permite_en_cero: boolean
          peso: number
          pide_asiento: boolean
          pide_ruta_papel: boolean
          riesgo: Database["public"]["Enums"]["riesgo_tarea"]
          ruta_papel: string | null
          seguimiento_cobro_dias: number | null
          tipo: Database["public"]["Enums"]["tipo_tarea"]
          tolerancia: number | null
          vence_con_impuesto: string | null
          vence_con_organismo: string | null
          version: number
        }
        ComputedFields: never
        Insert: {
          activa?: boolean
          area_id: string
          creada_el?: string
          doble_firma?: boolean
          id?: string
          instructivo?: string | null
          instructivo_avisado_el?: string | null
          instructivo_dueno_id?: string | null
          instructivo_para_revisar?: string | null
          instructivo_revisado_hasta?: string | null
          minutos_estandar?: number | null
          nombre: string
          permite_en_cero?: boolean
          peso?: number
          pide_asiento?: boolean
          pide_ruta_papel?: boolean
          riesgo?: Database["public"]["Enums"]["riesgo_tarea"]
          ruta_papel?: string | null
          seguimiento_cobro_dias?: number | null
          tipo?: Database["public"]["Enums"]["tipo_tarea"]
          tolerancia?: number | null
          vence_con_impuesto?: string | null
          vence_con_organismo?: string | null
          version?: number
        }
        Update: {
          activa?: boolean
          area_id?: string
          creada_el?: string
          doble_firma?: boolean
          id?: string
          instructivo?: string | null
          instructivo_avisado_el?: string | null
          instructivo_dueno_id?: string | null
          instructivo_para_revisar?: string | null
          instructivo_revisado_hasta?: string | null
          minutos_estandar?: number | null
          nombre?: string
          permite_en_cero?: boolean
          peso?: number
          pide_asiento?: boolean
          pide_ruta_papel?: boolean
          riesgo?: Database["public"]["Enums"]["riesgo_tarea"]
          ruta_papel?: string | null
          seguimiento_cobro_dias?: number | null
          tipo?: Database["public"]["Enums"]["tipo_tarea"]
          tolerancia?: number | null
          vence_con_impuesto?: string | null
          vence_con_organismo?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "tareas_tipo_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tareas_tipo_instructivo_dueno_id_fkey"
            columns: ["instructivo_dueno_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
        ]
      }
      tareas_tipo_pasos: {
        Row: {
          es_control: boolean
          id: string
          orden: number
          pide_respaldo: boolean
          tarea_tipo_id: string
          texto: string
        }
        ComputedFields: never
        Insert: {
          es_control?: boolean
          id?: string
          orden: number
          pide_respaldo?: boolean
          tarea_tipo_id: string
          texto: string
        }
        Update: {
          es_control?: boolean
          id?: string
          orden?: number
          pide_respaldo?: boolean
          tarea_tipo_id?: string
          texto?: string
        }
        Relationships: [
          {
            foreignKeyName: "tareas_tipo_pasos_tarea_tipo_id_fkey"
            columns: ["tarea_tipo_id"]
            isOneToOne: false
            referencedRelation: "tareas_tipo"
            referencedColumns: ["id"]
          },
        ]
      }
      tiempos: {
        Row: {
          fin: string | null
          id: string
          inicio: string
          persona_id: string
          tarea_id: string
        }
        ComputedFields: never
        Insert: {
          fin?: string | null
          id?: string
          inicio?: string
          persona_id: string
          tarea_id: string
        }
        Update: {
          fin?: string | null
          id?: string
          inicio?: string
          persona_id?: string
          tarea_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tiempos_persona_id_fkey"
            columns: ["persona_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tiempos_tarea_id_fkey"
            columns: ["tarea_id"]
            isOneToOne: false
            referencedRelation: "tareas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tiempos_tarea_id_fkey"
            columns: ["tarea_id"]
            isOneToOne: false
            referencedRelation: "tareas_con_mes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tiempos_tarea_id_fkey"
            columns: ["tarea_id"]
            isOneToOne: false
            referencedRelation: "tareas_origen_vencimiento"
            referencedColumns: ["tarea_id"]
          },
        ]
      }
      tipos_pedido: {
        Row: {
          activo: boolean
          area_id: string
          creado_el: string
          id: string
          nombre: string
          plazo_habiles: number
        }
        ComputedFields: never
        Insert: {
          activo?: boolean
          area_id: string
          creado_el?: string
          id?: string
          nombre: string
          plazo_habiles: number
        }
        Update: {
          activo?: boolean
          area_id?: string
          creado_el?: string
          id?: string
          nombre?: string
          plazo_habiles?: number
        }
        Relationships: [
          {
            foreignKeyName: "tipos_pedido_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
        ]
      }
      traspasos: {
        Row: {
          a_id: string
          creado_el: string
          creado_por: string | null
          de_id: string
          desde: string
          hasta: string | null
          id: string
          programacion_id: string | null
        }
        ComputedFields: never
        Insert: {
          a_id: string
          creado_el?: string
          creado_por?: string | null
          de_id: string
          desde?: string
          hasta?: string | null
          id?: string
          programacion_id?: string | null
        }
        Update: {
          a_id?: string
          creado_el?: string
          creado_por?: string | null
          de_id?: string
          desde?: string
          hasta?: string | null
          id?: string
          programacion_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "traspasos_a_id_fkey"
            columns: ["a_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "traspasos_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "traspasos_de_id_fkey"
            columns: ["de_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "traspasos_programacion_fk"
            columns: ["programacion_id"]
            isOneToOne: false
            referencedRelation: "programaciones"
            referencedColumns: ["id"]
          },
        ]
      }
      turno_pedidos: {
        Row: {
          area_id: string
          orden: number
          persona_id: string
          ultimo_asignado_el: string | null
        }
        ComputedFields: never
        Insert: {
          area_id: string
          orden: number
          persona_id: string
          ultimo_asignado_el?: string | null
        }
        Update: {
          area_id?: string
          orden?: number
          persona_id?: string
          ultimo_asignado_el?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "turno_pedidos_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "turno_pedidos_persona_id_fkey"
            columns: ["persona_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
        ]
      }
      unidades: {
        Row: {
          activa: boolean
          id: string
          nombre: string
        }
        ComputedFields: never
        Insert: {
          activa?: boolean
          id?: string
          nombre: string
        }
        Update: {
          activa?: boolean
          id?: string
          nombre?: string
        }
        Relationships: []
      }
      vencimientos: {
        Row: {
          confirmado_el: string | null
          confirmado_por: string | null
          fecha: string
          fuente: string | null
          id: string
          obligacion_id: string
          periodo_fiscal: string
        }
        ComputedFields: never
        Insert: {
          confirmado_el?: string | null
          confirmado_por?: string | null
          fecha: string
          fuente?: string | null
          id?: string
          obligacion_id: string
          periodo_fiscal: string
        }
        Update: {
          confirmado_el?: string | null
          confirmado_por?: string | null
          fecha?: string
          fuente?: string | null
          id?: string
          obligacion_id?: string
          periodo_fiscal?: string
        }
        Relationships: [
          {
            foreignKeyName: "vencimientos_confirmado_por_fkey"
            columns: ["confirmado_por"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vencimientos_obligacion_id_fkey"
            columns: ["obligacion_id"]
            isOneToOne: false
            referencedRelation: "obligaciones"
            referencedColumns: ["id"]
          },
        ]
      }
      vistas_guardadas: {
        Row: {
          filtros: NonNullable<Json>
          id: string
          nombre: string
          persona_id: string
        }
        ComputedFields: never
        Insert: {
          filtros?: NonNullable<Json>
          id?: string
          nombre: string
          persona_id: string
        }
        Update: {
          filtros?: NonNullable<Json>
          id?: string
          nombre?: string
          persona_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vistas_guardadas_persona_id_fkey"
            columns: ["persona_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      tareas_con_mes: {
        Row: {
          anio: number | null
          area_id: string | null
          creada_el: string | null
          creada_por: string | null
          de_otro_mes: boolean | null
          detalle: string | null
          doble_firma: boolean | null
          empresa_id: string | null
          esperando_a: string | null
          esperando_desde: string | null
          estado: Database["public"]["Enums"]["estado_tarea"] | null
          estado_al_cierre: Database["public"]["Enums"]["estado_tarea"] | null
          id: string | null
          iniciada_el: string | null
          mes: number | null
          mes_nombre: string | null
          mes_origen_nombre: string | null
          mes_trabajo_id: string | null
          mes_trabajo_nombre: string | null
          minutos: number | null
          motivo_en_cero: string | null
          nombre: string | null
          origen: Database["public"]["Enums"]["origen_tarea"] | null
          pasos_hechos: number | null
          pasos_total: number | null
          periodo_id: string | null
          periodo_origen_id: string | null
          permite_en_cero: boolean | null
          peso: number | null
          programacion_id: string | null
          responsable_id: string | null
          resultado: Database["public"]["Enums"]["resultado_tarea"] | null
          revisor_id: string | null
          ruta_papel: string | null
          sucursal_id: string | null
          tarea_origen_id: string | null
          tarea_tipo_id: string | null
          terminada_el: string | null
          terminada_por: string | null
          tipo: Database["public"]["Enums"]["tipo_tarea"] | null
          unidad_id: string | null
          urgente: boolean | null
          vence_el: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "tareas_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tareas_creada_por_fkey"
            columns: ["creada_por"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tareas_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "empresas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tareas_periodo_id_fkey"
            columns: ["periodo_id"]
            isOneToOne: false
            referencedRelation: "periodos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tareas_periodo_origen_id_fkey"
            columns: ["periodo_origen_id"]
            isOneToOne: false
            referencedRelation: "periodos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tareas_programacion_id_fkey"
            columns: ["programacion_id"]
            isOneToOne: false
            referencedRelation: "programaciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tareas_responsable_id_fkey"
            columns: ["responsable_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tareas_revisor_id_fkey"
            columns: ["revisor_id"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tareas_sucursal_id_fkey"
            columns: ["sucursal_id"]
            isOneToOne: false
            referencedRelation: "sucursales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tareas_tarea_origen_id_fkey"
            columns: ["tarea_origen_id"]
            isOneToOne: false
            referencedRelation: "tareas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tareas_tarea_origen_id_fkey"
            columns: ["tarea_origen_id"]
            isOneToOne: false
            referencedRelation: "tareas_con_mes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tareas_tarea_origen_id_fkey"
            columns: ["tarea_origen_id"]
            isOneToOne: false
            referencedRelation: "tareas_origen_vencimiento"
            referencedColumns: ["tarea_id"]
          },
          {
            foreignKeyName: "tareas_tarea_tipo_id_fkey"
            columns: ["tarea_tipo_id"]
            isOneToOne: false
            referencedRelation: "tareas_tipo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tareas_terminada_por_fkey"
            columns: ["terminada_por"]
            isOneToOne: false
            referencedRelation: "personas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tareas_unidad_id_fkey"
            columns: ["unidad_id"]
            isOneToOne: false
            referencedRelation: "unidades"
            referencedColumns: ["id"]
          },
        ]
      }
      tareas_origen_vencimiento: {
        Row: {
          fuente: string | null
          impuesto: string | null
          organismo: string | null
          periodo_fiscal: string | null
          tarea_id: string | null
          vencimiento_oficial: string | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      abrir_meses_automatico: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      agregar_partida: {
        Args: {
          p_comprobante: string
          p_descripcion: string
          p_fecha: string
          p_importe: number
          p_tarea: string
          p_tipo: Database["public"]["Enums"]["tipo_partida"]
        }
        Returns: string
      }
      anular_tarea: {
        Args: { p_motivo: string; p_tarea: string }
        Returns: undefined
      }
      asignar_pedido: {
        Args: { p_pedido: string; p_persona: string }
        Returns: undefined
      }
      atar_mejora: {
        Args: { p_mejora: string; p_tareas_tipo: string[] }
        Returns: number
      }
      auditoria_del_historial: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      avance_del_mes: {
        Args: { p_periodo: string }
        Returns: {
          anuladas: number
          empresa_id: string
          en_cero: number
          sin_terminar: number
          terminadas_despues: number
          terminadas_en_el_mes: number
          total: number
        }[]
      }
      avance_objetivos: {
        Args: { p_anio: number; p_area: string; p_trimestre: number }
        Returns: {
          actual: number
          anterior: number
          cumple: boolean
          descripcion: string
          empresa_id: string
          id: string
          indicador: Database["public"]["Enums"]["indicador_objetivo"]
          meta: number
        }[]
      }
      avisar_instructivos_vencidos: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      avisar_partidas_viejas: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      avisar_pedidos_por_vencer: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      bajas_del_area: {
        Args: { p_area: string }
        Returns: {
          dada_el: string
          dada_por_nombre: string
          efectiva_el: string
          id: string
          pendientes: number
          persona_id: string
          persona_nombre: string
          repartida_el: string
          rol: Database["public"]["Enums"]["rol_area"]
          volvio: boolean
        }[]
      }
      buscar_en_el_area: {
        Args: { p_area: string; p_limite?: number; p_texto: string }
        Returns: {
          donde: string
          empresa_id: string
          estado: string
          fragmento: string
          id: string
          mes_nombre: string
          nombre: string
          periodo_id: string
          puntaje: number
        }[]
      }
      calendario: {
        Args: { p_desde: string; p_hasta: string }
        Returns: {
          detalle: string
          empresa_id: string
          fecha: string
          hasta: string
          persona_id: string
          ref: string
          tipo: string
          titulo: string
        }[]
      }
      cambiar_en_lote: {
        Args: { p_accion: string; p_tareas: string[]; p_valor?: string }
        Returns: number
      }
      cambiar_interruptor: {
        Args: {
          p_area: string
          p_clave: string
          p_encendido: boolean
          p_persona: string
        }
        Returns: undefined
      }
      cambiar_membresia: {
        Args: {
          p_area: string
          p_jefe_directo: string
          p_persona: string
          p_rol: Database["public"]["Enums"]["rol_area"]
        }
        Returns: undefined
      }
      capacidad_contra_carga: {
        Args: { p_area: string; p_desde?: string; p_hasta?: string }
        Returns: {
          dias_ausente: number
          dias_habiles: number
          horas_carga: number
          horas_disponibles: number
          horas_semana: number
          persona_id: string
          porcentaje: number
          se_pasa: boolean
          sin_estandar: number
          tareas: number
        }[]
      }
      cargar_fecha_oficial: {
        Args: {
          p_fecha: string
          p_fuente: string
          p_impuesto: string
          p_organismo: string
          p_periodo: string
          p_terminaciones: number[]
        }
        Returns: number
      }
      cargar_hallazgo: {
        Args: {
          p_detalle: string
          p_tarea: string
          p_tipo: Database["public"]["Enums"]["tipo_hallazgo"]
        }
        Returns: string
      }
      cerrar_meses_vencidos: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      cerrar_partida: {
        Args: { p_fecha: string; p_partida: string; p_tarea: string }
        Returns: undefined
      }
      cerrar_periodo: { Args: { p_periodo: string }; Returns: number }
      clasificar_pedido: {
        Args: {
          p_accion: string
          p_duplicado_de?: string
          p_hasta?: string
          p_motivo?: string
          p_pedido: string
        }
        Returns: undefined
      }
      cobros_por_seguir: {
        Args: Record<PropertyKey, never>
        Returns: {
          empresa_id: string
          mes_nombre: string
          nombre: string
          responsable_id: string
          tarea_id: string
          terminada_el: string
          vence_el: string
        }[]
      }
      completar_analisis: {
        Args: {
          p_analisis: string
          p_causa: string
          p_mejora: string
          p_porques: string[]
        }
        Returns: string
      }
      copia_de_respaldo: { Args: Record<PropertyKey, never>; Returns: Json }
      corregir_hallazgo: { Args: { p_hallazgo: string }; Returns: undefined }
      correos_por_enviar: {
        Args: { p_limite?: number }
        Returns: {
          asunto: string
          aviso_id: string
          nombre: string
          para: string
          texto: string
        }[]
      }
      crear_acceso: {
        Args: {
          p_area: string
          p_direccion: string
          p_empresa: string
          p_sitio: string
          p_titulares?: string[]
          p_usuario: string
        }
        Returns: string
      }
      crear_tarea: {
        Args: {
          p_area: string
          p_detalle?: string
          p_dia?: number
          p_empresa?: string
          p_nombre: string
          p_origen?: Database["public"]["Enums"]["origen_tarea"]
          p_pasos?: string[]
          p_peso: number
          p_referencia?: string
          p_repite?: boolean
          p_responsable?: string
          p_vence_el?: string
        }
        Returns: string
      }
      crear_tarea_anexa: {
        Args: { p_detalle?: string; p_nombre: string; p_tarea_original: string }
        Returns: string
      }
      crear_tarea_suelta: {
        Args: {
          p_area: string
          p_detalle?: string
          p_empresa?: string
          p_nombre: string
          p_origen?: Database["public"]["Enums"]["origen_tarea"]
          p_peso?: number
          p_responsable?: string
          p_sucursal?: string
          p_unidad?: string
          p_vence_el?: string
        }
        Returns: string
      }
      dar_de_alta: {
        Args: {
          p_area: string
          p_correo: string
          p_jefe_directo?: string
          p_nombre: string
          p_rol: Database["public"]["Enums"]["rol_area"]
        }
        Returns: string
      }
      dar_de_baja: {
        Args: { p_area: string; p_persona: string }
        Returns: string
      }
      decidir_seiri: {
        Args: {
          p_area: string
          p_decision: string
          p_objeto: string
          p_tipo: string
        }
        Returns: undefined
      }
      detener_cronometro: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      duracion_cierres: {
        Args: { p_area: string; p_meses?: number }
        Returns: {
          abiertas: number
          anio: number
          dia_habil_cierre: number
          dias_contra_estimada: number
          empresa_id: string
          estado: string
          fecha_estimada: string
          mes: number
          tareas: number
          ultima_terminada: string
        }[]
      }
      elegir_muestras_automatico: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      estado_sistema: { Args: Record<PropertyKey, never>; Returns: Json }
      estandar_contra_real: {
        Args: { p_area: string; p_meses?: number }
        Returns: {
          desvio_pct: number
          empresa_id: string
          fuera: boolean
          minutos_estandar: number
          nombre: string
          programacion_id: string
          promedio_real: number
          tarea_tipo_id: string
          tareas: number
        }[]
      }
      exportar_tareas: {
        Args: { p_periodos: string[]; p_tareas?: string[] }
        Returns: {
          empresa: string
          estado: string
          mes: string
          minutos: number
          origen: string
          pasos_hechos: number
          pasos_total: number
          peso: number
          responsable: string
          tarea: string
          terminada: string
          urgente: boolean
          vence: string
        }[]
      }
      fijar_habilidad: {
        Args: {
          p_nivel: Database["public"]["Enums"]["nivel_habilidad"]
          p_persona: string
          p_tarea_tipo: string
        }
        Returns: undefined
      }
      fijar_horas_semana: {
        Args: { p_area: string; p_horas: number; p_persona: string }
        Returns: undefined
      }
      fijar_peso: {
        Args: { p_minutos?: number; p_peso: number; p_programacion: string }
        Returns: undefined
      }
      fijar_pesos: { Args: { p_cambios: Json }; Returns: undefined }
      generar_avisos_calendario: { Args: { p_hoy?: string }; Returns: number }
      generar_periodo: {
        Args: { p_anio: number; p_area: string; p_mes: number }
        Returns: number
      }
      guardar_ajustes_area: {
        Args: { p_area: string; p_muestreo: number; p_tolerancia: number }
        Returns: undefined
      }
      guardar_ajustes_equipo: {
        Args: {
          p_area: string
          p_horas_semana: number
          p_plazo_pedidos: number
        }
        Returns: undefined
      }
      guardar_checklist: {
        Args: { p_pasos: string[]; p_tarea_tipo: string }
        Returns: number
      }
      guardar_conciliacion: {
        Args: {
          p_explicacion?: string
          p_leida_el?: string
          p_saldo_libros: number
          p_saldo_otra_fuente: number
          p_tarea: string
        }
        Returns: number
      }
      guardar_evidencia: {
        Args: { p_asiento: string; p_ruta: string; p_tarea: string }
        Returns: undefined
      }
      guardar_objetivo: {
        Args: {
          p_anio: number
          p_area: string
          p_descripcion?: string
          p_empresa: string
          p_indicador: Database["public"]["Enums"]["indicador_objetivo"]
          p_meta: number
          p_trimestre: number
        }
        Returns: string
      }
      guardar_tarea_tipo: {
        Args: {
          p_doble_firma: boolean
          p_instructivo: string
          p_minutos: number
          p_pasos: string[]
          p_permite_en_cero: boolean
          p_peso: number
          p_pide_asiento?: boolean
          p_pide_ruta_papel?: boolean
          p_riesgo?: Database["public"]["Enums"]["riesgo_tarea"]
          p_ruta: string
          p_tarea_tipo: string
          p_tolerancia?: number
          p_version?: number
        }
        Returns: number
      }
      guardar_tipo_pedido: {
        Args: {
          p_activo?: boolean
          p_area: string
          p_nombre: string
          p_plazo: number
          p_tipo: string
        }
        Returns: string
      }
      guardar_turno_pedidos: {
        Args: { p_area: string; p_personas: string[] }
        Returns: number
      }
      hallazgos_repetidos: {
        Args: { p_area: string }
        Returns: {
          definicion: string
          desde_anio: number
          desde_mes: number
          empresa_id: string
          hasta_anio: number
          hasta_mes: number
          meses_seguidos: number
          tarea_tipo_id: string
          tipo: Database["public"]["Enums"]["tipo_hallazgo"]
        }[]
      }
      historial_de_cambios: {
        Args: {
          p_antes_de?: number
          p_desde?: string
          p_hasta?: string
          p_limite?: number
          p_persona?: string
          p_tarea?: string
          p_tipo?: string
        }
        Returns: {
          accion: string
          area: string
          automatico: boolean
          cuando: string
          detalle: string
          id: number
          nombre: string
          objeto: string
          quien: string
          tarea_id: string
          tipo: string
        }[]
      }
      impacto_mejora: {
        Args: { p_mejora: string }
        Returns: {
          antes_hallazgos: number
          antes_minutos: number
          antes_tareas: number
          despues_hallazgos: number
          despues_minutos: number
          despues_tareas: number
          nombre: string
          tarea_tipo_id: string
        }[]
      }
      iniciar_cronometro: { Args: { p_tarea: string }; Returns: string }
      iniciar_tarea: { Args: { p_tarea: string }; Returns: undefined }
      leer_instructivo: { Args: { p_tarea_tipo: string }; Returns: undefined }
      marcar_cobro: {
        Args: { p_cobrado: boolean; p_tarea: string }
        Returns: undefined
      }
      marcar_correo_enviado: { Args: { p_aviso: string }; Returns: undefined }
      marcar_paso: {
        Args: { p_hecho: boolean; p_paso: string; p_ruta_respaldo?: string }
        Returns: undefined
      }
      marcar_urgente: {
        Args: { p_tarea: string; p_urgente: boolean }
        Returns: undefined
      }
      matriz_polivalencia: {
        Args: { p_area: string }
        Returns: {
          nivel: Database["public"]["Enums"]["nivel_habilidad"]
          nombre: string
          persona_id: string
          sabe: boolean
          tarea_tipo_id: string
          terminadas: number
        }[]
      }
      mis_interruptores: { Args: { p_area: string }; Returns: Json }
      ordenar_la_semana: {
        Args: { p_area: string }
        Returns: {
          detalle: string
          empresa_id: string
          nombre: string
          objeto_id: string
          tipo: string
        }[]
      }
      panel_baja: { Args: { p_baja: string }; Returns: Json }
      partidas_de_conciliacion: {
        Args: { p_tarea: string }
        Returns: {
          asiento_sugerido: string
          cerrada_aca: boolean
          cerrada_el: string
          comprobante: string
          de_este_mes: boolean
          descripcion: string
          dias: number
          explica: boolean
          fecha: string
          id: string
          importe: number
          tipo: Database["public"]["Enums"]["tipo_partida"]
        }[]
      }
      pedir_revision: {
        Args: { p_revisor?: string; p_tarea: string }
        Returns: Database["public"]["Enums"]["estado_tarea"]
      }
      plazo: {
        Args: {
          p: Omit<
            Database["public"]["Tables"]["pedidos"]["Row"],
            Database["public"]["Tables"]["pedidos"]["ComputedFields"]
          >
        }
        Returns: string
      }
      poner_esperando: {
        Args: { p_a_quien: string; p_tarea: string }
        Returns: undefined
      }
      posponer_aviso: {
        Args: { p_aviso: string; p_hasta?: string; p_por_novedad?: boolean }
        Returns: undefined
      }
      quitar_objetivo: { Args: { p_objetivo: string }; Returns: undefined }
      quitar_partida: { Args: { p_partida: string }; Returns: undefined }
      reabrir_tarea: {
        Args: { p_a_pendiente?: boolean; p_motivo: string; p_tarea: string }
        Returns: undefined
      }
      reasignar_tarea: {
        Args: { p_responsable: string; p_tarea: string }
        Returns: undefined
      }
      registrar_error: {
        Args: {
          p_detalle?: string
          p_mensaje: string
          p_navegador?: string
          p_pantalla?: string
          p_tipo: string
          p_version?: string
        }
        Returns: undefined
      }
      registrar_muestreo: {
        Args: { p_muestreo: string; p_nota?: string; p_resultado: string }
        Returns: undefined
      }
      registrar_velocidad: { Args: { p_metricas: Json }; Returns: number }
      repartir_baja: {
        Args: { p_baja: string; p_cambios: Json }
        Returns: number
      }
      reporte_de_gestion: {
        Args: { p_area: string; p_desde: string; p_hasta: string }
        Returns: Json
      }
      revisar_tarea: {
        Args: { p_aprobada: boolean; p_comentario?: string; p_tarea: string }
        Returns: Database["public"]["Enums"]["estado_tarea"]
      }
      revision_de_accesos: { Args: Record<PropertyKey, never>; Returns: Json }
      riesgos_polivalencia: {
        Args: { p_area: string; p_dias?: number }
        Returns: {
          ausente_desde: string
          ausente_hasta: string
          nombre: string
          saben: number
          tarea_tipo_id: string
          unica_persona_id: string
        }[]
      }
      sugerencias_de_indices: {
        Args: Record<PropertyKey, never>
        Returns: {
          consulta: string
          indices: string[]
          llamadas: number
          mejora_pct: number
          ms_total: number
          revisada_el: string
        }[]
      }
      tareas_de_ausencia: {
        Args: { p_ausencia: string }
        Returns: {
          empresa_id: string
          estado: string
          fecha: string
          nombre: string
          origen: string
          peso: number
          tarea_id: string
        }[]
      }
      tendencia_hallazgos: {
        Args: { p_area: string; p_meses?: number }
        Returns: {
          anio: number
          cantidad: number
          definicion: string
          empresa_id: string
          mes: number
          sin_corregir: number
          tarea_tipo_id: string
          tipo: Database["public"]["Enums"]["tipo_hallazgo"]
        }[]
      }
      terminar_en_cero: {
        Args: { p_motivo: string; p_tarea: string }
        Returns: Database["public"]["Enums"]["estado_tarea"]
      }
      terminar_tarea: {
        Args: { p_tarea: string }
        Returns: Database["public"]["Enums"]["estado_tarea"]
      }
      velocidad_real: {
        Args: { p_dias?: number }
        Returns: {
          buenas_pct: number
          equipo: string
          medidas: number
          metrica: string
          p75: number
        }[]
      }
      verificar_instructivo: {
        Args: { p_dueno: string; p_meses?: number; p_tarea_tipo: string }
        Returns: string
      }
      version_base: { Args: Record<PropertyKey, never>; Returns: string }
      volver_a_pendiente: { Args: { p_tarea: string }; Returns: undefined }
    }
    Enums: {
      alcance_feriado: "nacional" | "san_luis" | "san_juan"
      canal_pedido:
        | "formulario"
        | "mail"
        | "whatsapp"
        | "llamada"
        | "en_persona"
      estado_mejora: "propuesta" | "en_prueba" | "adoptada" | "descartada"
      estado_pedido: "recibido" | "en_curso" | "resuelto" | "rechazado"
      estado_periodo: "abierto" | "cerrado"
      estado_tarea:
        | "pendiente"
        | "en_curso"
        | "esperando"
        | "en_revision"
        | "terminada"
        | "anulada"
      indicador_objetivo:
        | "dia_habil_cierre"
        | "hallazgos"
        | "hallazgos_periodo"
        | "vencidas_pct"
        | "muestras_con_observaciones_pct"
      nivel_habilidad: "aprendiendo" | "sabe" | "ensena"
      origen_tarea:
        | "programada"
        | "suelta"
        | "pedido"
        | "anotador"
        | "pasada_mes_anterior"
        | "anexa"
      regla_fecha:
        | "dia_fijo"
        | "dia_habil"
        | "vencimiento"
        | "cierre_empresa"
        | "sin_fecha"
      resultado_tarea: "con_movimiento" | "en_cero"
      riesgo_tarea: "bajo" | "medio" | "alto"
      rol_area: "empleado" | "supervisor" | "jefe"
      tipo_firma: "preparo" | "reviso"
      tipo_hallazgo:
        | "registracion"
        | "imputacion"
        | "clasificacion"
        | "periodo"
        | "duplicacion"
        | "omision"
      tipo_partida:
        | "temporaria"
        | "registracion"
        | "imputacion"
        | "clasificacion"
        | "periodo"
        | "duplicacion"
        | "omision"
      tipo_tarea: "comun" | "conciliacion" | "vencimiento" | "cierre"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      alcance_feriado: ["nacional", "san_luis", "san_juan"],
      canal_pedido: ["formulario", "mail", "whatsapp", "llamada", "en_persona"],
      estado_mejora: ["propuesta", "en_prueba", "adoptada", "descartada"],
      estado_pedido: ["recibido", "en_curso", "resuelto", "rechazado"],
      estado_periodo: ["abierto", "cerrado"],
      estado_tarea: [
        "pendiente",
        "en_curso",
        "esperando",
        "en_revision",
        "terminada",
        "anulada",
      ],
      indicador_objetivo: [
        "dia_habil_cierre",
        "hallazgos",
        "hallazgos_periodo",
        "vencidas_pct",
        "muestras_con_observaciones_pct",
      ],
      nivel_habilidad: ["aprendiendo", "sabe", "ensena"],
      origen_tarea: [
        "programada",
        "suelta",
        "pedido",
        "anotador",
        "pasada_mes_anterior",
        "anexa",
      ],
      regla_fecha: [
        "dia_fijo",
        "dia_habil",
        "vencimiento",
        "cierre_empresa",
        "sin_fecha",
      ],
      resultado_tarea: ["con_movimiento", "en_cero"],
      riesgo_tarea: ["bajo", "medio", "alto"],
      rol_area: ["empleado", "supervisor", "jefe"],
      tipo_firma: ["preparo", "reviso"],
      tipo_hallazgo: [
        "registracion",
        "imputacion",
        "clasificacion",
        "periodo",
        "duplicacion",
        "omision",
      ],
      tipo_partida: [
        "temporaria",
        "registracion",
        "imputacion",
        "clasificacion",
        "periodo",
        "duplicacion",
        "omision",
      ],
      tipo_tarea: ["comun", "conciliacion", "vencimiento", "cierre"],
    },
  },
} as const

