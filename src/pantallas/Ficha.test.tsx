// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { clienteFalso, crearFalso, type Falso } from '../pruebas/supabaseFalso'
import type { Rol } from '../lib/tipos'

let falso: Falso
let rol: Rol = 'empleado'
const YO = 'yo'
vi.mock('../lib/supabase', () => ({ supabase: new Proxy({}, { get: (_t, k) => (clienteFalso(falso) as Record<string, unknown>)[k as string] }), textoError: (e: unknown) => String(e), esConflicto: (e: unknown) => (e as { hint?: string } | null)?.hint === 'conflicto' }))
vi.mock('../lib/sesion', () => ({
  useSesion: () => ({ persona: { id: YO, nombre: 'Yo Prueba', correo: 'yo@x', es_admin: false, ve_todas_las_areas: false }, rol, areaId: 'area',
    empresaPorId: new Map(), empresas: [], periodos: [{ id: 'dic', area_id: 'area', anio: 2026, mes: 12, estado: 'abierto' }] }),
}))
const { Ficha } = await import('./Ficha')

function tarea(extra: Record<string, unknown> = {}) {
  return { id: 't1', periodo_id: 'dic', area_id: 'area', tarea_tipo_id: null, programacion_id: null, nombre: 'Conciliación bancaria', detalle: null,
    tipo: 'comun', empresa_id: null, responsable_id: YO, revisor_id: null, peso: 2, urgente: false, doble_firma: false, permite_en_cero: false,
    ruta_papel: null, estado: 'en_curso', resultado: null, motivo_en_cero: null, vence_el: null, origen: 'suelta', esperando_a: null, esperando_desde: null,
    iniciada_el: null, terminada_el: null, creada_el: '2026-12-01', mes_nombre: 'diciembre 2026', de_otro_mes: false, mes_origen_nombre: null,
    mes_trabajo_id: 'dic', mes_trabajo_nombre: 'diciembre 2026', ...extra }
}
const abrir = () => render(<Ficha id="t1" cerrar={() => {}} alCambiar={() => {}} cronometroEn={null} />)

beforeEach(() => { rol = 'empleado' })
afterEach(cleanup)

describe('Ficha', () => {
  it('doble firma sin revisor cargado: avisa que pasa a revisión y no ofrece "Pedir revisión"', async () => {
    falso = crearFalso({ tareas_con_mes: [tarea({ doble_firma: true, revisor_id: null })] })
    abrir()
    expect(await screen.findByRole('button', { name: /Terminar y pasar a revisión/ })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Pedir revisión/ })).toBeNull()
    expect(screen.getByText(/al terminarla pasa sola a revisión/)).toBeTruthy()
  })

  it('sin doble firma: "Terminar" y "Pedir revisión"', async () => {
    falso = crearFalso({ tareas_con_mes: [tarea()] })
    abrir()
    expect(await screen.findByRole('button', { name: /^Terminar$/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Pedir revisión/ })).toBeTruthy()
  })

  it('quien reemplaza a una persona ausente puede trabajar su tarea', async () => {
    falso = crearFalso({
      tareas_con_mes: [tarea({ responsable_id: 'ana' })],
      ausencias: [{ persona_id: 'ana', reemplazo_id: YO, desde: '2000-01-01', hasta: '2100-01-01' }],
      traspasos: [],
    })
    abrir()
    expect(await screen.findByRole('button', { name: /^Terminar$/ })).toBeTruthy()
  })

  it('un empleado que no la tiene ni la cubre no ve las acciones', async () => {
    falso = crearFalso({ tareas_con_mes: [tarea({ responsable_id: 'ana' })], ausencias: [], traspasos: [] })
    abrir()
    await screen.findByText('Conciliación bancaria')
    await new Promise(r => setTimeout(r, 20))
    expect(screen.queryByRole('button', { name: /^Terminar$/ })).toBeNull()
  })

  it('un paso que pide respaldo abre una ventana (no el prompt del navegador) y manda la ruta', async () => {
    const prompt = vi.spyOn(window, 'prompt')
    falso = crearFalso({
      tareas_con_mes: [tarea()],
      tareas_pasos: [{ id: 'p1', tarea_id: 't1', orden: 1, texto: 'Guardar el extracto', es_control: false, pide_respaldo: true, hecho: false, hecho_el: null, ruta_respaldo: null }],
    })
    abrir()
    fireEvent.click(await screen.findByRole('checkbox'))
    const campo = await screen.findByLabelText('Ruta del archivo en la carpeta de red')
    fireEvent.change(campo, { target: { value: '\\\\servidor\\contable\\extracto.pdf' } })
    fireEvent.click(screen.getByRole('button', { name: 'Marcar hecho' }))
    await waitFor(() => expect(falso.llamadas.find(l => l.fn === 'marcar_paso')?.args).toEqual({ p_paso: 'p1', p_hecho: true, p_ruta_respaldo: '\\\\servidor\\contable\\extracto.pdf' }))
    expect(prompt).not.toHaveBeenCalled()
  })

  it('facturación terminada: el cobro va aparte, no cuenta en el checklist y se tilda igual', async () => {
    falso = crearFalso({
      tareas_con_mes: [tarea({ nombre: 'FACTURACION INCENTIVOS', estado: 'terminada', resultado: 'con_movimiento', terminada_el: '2026-12-31T15:00:00Z' })],
      tareas_pasos: [
        { id: 'p1', tarea_id: 't1', orden: 1, texto: 'Emitir factura', es_control: false, pide_respaldo: false, hecho: true, hecho_el: '2026-12-31T14:00:00Z', ruta_respaldo: null, es_cobro: false, vence_el: null },
        { id: 'pc', tarea_id: 't1', orden: 999, texto: 'COBRADO', es_control: false, pide_respaldo: false, hecho: false, hecho_el: null, ruta_respaldo: null, es_cobro: true, vence_el: '2027-01-15' },
      ],
    })
    abrir()
    await screen.findByText('FACTURACION INCENTIVOS')
    const casillas = await screen.findAllByRole('checkbox')
    expect(casillas).toHaveLength(2)
    expect((casillas[0] as HTMLInputElement).disabled).toBe(true) // el checklist común de una tarea terminada no se toca
    expect((casillas[1] as HTMLInputElement).disabled).toBe(false) // el cobro sí
    expect(screen.getByText(/opcional, no frena el terminar/)).toBeTruthy()
    fireEvent.click(casillas[1]!)
    await waitFor(() => expect(falso.llamadas.find(l => l.fn === 'marcar_cobro')?.args).toEqual({ p_tarea: 't1', p_cobrado: true }))
  })

  it('conciliación: 1234.56 se toma como 1.234,56 (no como 123.456)', async () => {
    falso = crearFalso({ tareas_con_mes: [tarea({ tipo: 'conciliacion' })], conciliaciones: [] })
    abrir()
    fireEvent.change(await screen.findByLabelText('Saldo según libros'), { target: { value: '1234.56' } })
    fireEvent.change(screen.getByLabelText('Saldo según la otra fuente'), { target: { value: '1.234,56' } })
    expect(screen.getByText('$ 0,00')).toBeTruthy()
  })
})

describe('Ficha: reglas de negocio', () => {
  it('conciliación con saldos escritos sin guardar: no termina con lo viejo y avisa', async () => {
    falso = crearFalso({ tareas_con_mes: [tarea({ tipo: 'conciliacion' })],
      conciliaciones: [{ tarea_id: 't1', saldo_libros: 100, saldo_otra_fuente: 100, diferencia: 0, explicacion: null }] })
    abrir()
    fireEvent.change(await screen.findByLabelText('Saldo según libros'), { target: { value: '150,00' } })
    fireEvent.click(screen.getByRole('button', { name: /^Terminar$/ }))
    await new Promise(r => setTimeout(r, 20))
    expect(falso.llamadas.some(l => l.fn === 'terminar_tarea')).toBe(false)
    // Volviendo al saldo guardado, sí termina.
    fireEvent.change(screen.getByLabelText('Saldo según libros'), { target: { value: '100,00' } })
    fireEvent.click(screen.getByRole('button', { name: /^Terminar$/ }))
    await waitFor(() => expect(falso.llamadas.some(l => l.fn === 'terminar_tarea')).toBe(true))
  })

  it('conciliación: guarda con la hora del último guardado que ve (si otro guardó después, la base avisa y no pisa)', async () => {
    falso = crearFalso({ tareas_con_mes: [tarea({ tipo: 'conciliacion' })],
      conciliaciones: [{ tarea_id: 't1', saldo_libros: 100, saldo_otra_fuente: 100, diferencia: 0, explicacion: null, actualizada_el: '2026-12-30T15:00:00.123456+00:00' }] })
    abrir()
    fireEvent.change(await screen.findByLabelText('Saldo según libros'), { target: { value: '150,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar saldos' }))
    fireEvent.click(screen.getByRole('button', { name: 'Guardar saldos' }))
    await waitFor(() => expect(falso.llamadas.find(l => l.fn === 'guardar_conciliacion')?.args)
      .toMatchObject({ p_tarea: 't1', p_saldo_libros: 150, p_leida_el: '2026-12-30T15:00:00.123456+00:00' }))
    expect(falso.llamadas.filter(l => l.fn === 'guardar_conciliacion')).toHaveLength(1) // doble clic: una sola vez
  })

  it('conciliación sin saldos todavía: avisa a la base que no había nada guardado', async () => {
    falso = crearFalso({ tareas_con_mes: [tarea({ tipo: 'conciliacion' })], conciliaciones: [] })
    abrir()
    fireEvent.change(await screen.findByLabelText('Saldo según libros'), { target: { value: '10' } })
    fireEvent.change(screen.getByLabelText('Saldo según la otra fuente'), { target: { value: '10' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar saldos' }))
    await waitFor(() => expect(falso.llamadas.find(l => l.fn === 'guardar_conciliacion')?.args).toMatchObject({ p_leida_el: '-infinity' }))
  })

  it('conciliación guardada: termina sin pedir nada más', async () => {
    falso = crearFalso({ tareas_con_mes: [tarea({ tipo: 'conciliacion' })],
      conciliaciones: [{ tarea_id: 't1', saldo_libros: 100, saldo_otra_fuente: 100, diferencia: 0, explicacion: null }] })
    abrir()
    fireEvent.click(await screen.findByRole('button', { name: /^Terminar$/ }))
    await waitFor(() => expect(falso.llamadas.some(l => l.fn === 'terminar_tarea')).toBe(true))
  })

  it('tarea de un mes cerrado: no ofrece acciones y dice que la corrección va como anexa', async () => {
    falso = crearFalso({ tareas_con_mes: [tarea({ periodo_id: 'nov', mes_trabajo_id: 'nov', mes_nombre: 'noviembre 2026' })] })
    abrir()
    expect(await screen.findByText(/El mes de esta tarea está cerrado/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^Terminar$/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Empezar/ })).toBeNull()
  })

  it('terminada de un mes cerrado: no ofrece reabrir', async () => {
    falso = crearFalso({ tareas_con_mes: [tarea({ periodo_id: 'nov', mes_trabajo_id: 'nov', estado: 'terminada', resultado: 'con_movimiento' })] })
    abrir()
    expect(await screen.findByText(/El mes de esta tarea está cerrado/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Reabrir/ })).toBeNull()
  })
})

describe('Ficha sin conexión', () => {
  it('un corte de red no dice "no existe": avisa y deja reintentar', async () => {
    falso = crearFalso({ tareas_con_mes: [tarea()] })
    falso.errores = { tareas_con_mes: { message: 'TypeError: Failed to fetch' } }
    abrir()
    expect(await screen.findByText('No pudimos abrir la tarea.')).toBeTruthy()
    expect(screen.queryByText('No encontramos esta tarea.')).toBeNull()
    falso.errores = {}
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByRole('button', { name: /^Terminar$/ })).toBeTruthy()
  })
})

describe('Ficha: control (brainstorming 31/12)', () => {
  const partida = (extra: Record<string, unknown>) => ({ id: 'p', fecha: '2026-12-30', comprobante: null, descripcion: 'Depósito en tránsito', importe: 80000, tipo: 'temporaria',
    dias: 1, de_este_mes: true, explica: true, cerrada_el: null, cerrada_aca: false, asiento_sugerido: null, ...extra })

  it('conciliación: las partidas explican la diferencia y queda cuadrada; la vieja va en rojo', async () => {
    falso = crearFalso({
      tareas_con_mes: [tarea({ tipo: 'conciliacion', tarea_tipo_id: 'tt' })],
      conciliaciones: [{ tarea_id: 't1', saldo_libros: 1250000, saldo_otra_fuente: 1180000, diferencia: 70000, explicacion: null, actualizada_el: '2026-12-30T10:00:00Z' }],
      tareas_tipo: [{ id: 'tt', instructivo: null, riesgo: 'medio', pide_ruta_papel: false, pide_asiento: false, tolerancia: null }],
    }, { partidas_de_conciliacion: [
      partida({ id: 'a' }),
      partida({ id: 'b', descripcion: 'Cheque no cobrado', importe: -30000, dias: 52 }),
      partida({ id: 'c', descripcion: 'Comisión sin registrar', importe: 20000, tipo: 'registracion', dias: 77, de_este_mes: false, asiento_sugerido: 'Asiento sugerido: Debe la contrapartida / Haber la cuenta conciliada por $ 20.000,00' }),
    ] })
    abrir()
    expect(await screen.findByText(/Cuadrada/)).toBeTruthy()
    expect(screen.getByText(/Explicado por partidas: \$ 70\.000,00/)).toBeTruthy()
    expect(screen.getByText('77 días').className).toContain('partida-vieja')
    expect(screen.getByText('52 días').className).not.toContain('partida-vieja')
    expect(screen.getByText(/Asiento sugerido/)).toBeTruthy()
    // La de un mes anterior se cierra; las de este mes se quitan.
    expect(screen.getByRole('button', { name: 'Cerrar con fecha' })).toBeTruthy()
    expect(screen.getAllByRole('button', { name: 'Quitar' })).toHaveLength(2)
    // Cuadrada: no pide explicación.
    expect(screen.queryByText('Explicación de la diferencia')).toBeNull()
  })

  it('dentro de la tolerancia del área no pide explicación', async () => {
    falso = crearFalso({
      tareas_con_mes: [tarea({ tipo: 'conciliacion', tarea_tipo_id: 'tt' })],
      conciliaciones: [{ tarea_id: 't1', saldo_libros: 1000, saldo_otra_fuente: 950, diferencia: 50, explicacion: null, actualizada_el: '2026-12-30T10:00:00Z' }],
      tareas_tipo: [{ id: 'tt', instructivo: null, riesgo: 'medio', pide_ruta_papel: false, pide_asiento: false, tolerancia: null }],
      ajustes_area: [{ area_id: 'area', tolerancia_conciliacion: 100 }],
    })
    abrir()
    expect(await screen.findByText(/Dentro de la tolerancia de \$ 100,00/)).toBeTruthy()
    expect(screen.queryByText('Explicación de la diferencia')).toBeNull()
  })

  it('riesgo alto: insignia y evidencia pedida', async () => {
    falso = crearFalso({
      tareas_con_mes: [tarea({ tarea_tipo_id: 'tt' })],
      tareas_tipo: [{ id: 'tt', instructivo: null, riesgo: 'alto', pide_ruta_papel: false, pide_asiento: true, tolerancia: null }],
      tareas: [{ id: 't1', evidencia_ruta: null, asiento_quiter: null }],
    })
    abrir()
    expect(await screen.findByText('Riesgo alto')).toBeTruthy()
    expect(screen.getByText(/Pide el asiento de Quiter/)).toBeTruthy()
    fireEvent.change(screen.getByPlaceholderText('Número de asiento'), { target: { value: 'AS-1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar evidencia' }))
    await waitFor(() => expect(falso.llamadas.some(l => l.fn === 'guardar_evidencia' && (l.args as { p_asiento: string }).p_asiento === 'AS-1')).toBe(true))
  })
})
