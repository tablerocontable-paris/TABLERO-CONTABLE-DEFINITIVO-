// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { clienteFalso, crearFalso, type Falso } from '../pruebas/supabaseFalso'
import type { Rol } from '../lib/tipos'

let falso: Falso
let rol: Rol = 'empleado'
const YO = 'yo'
vi.mock('../lib/supabase', () => ({ supabase: new Proxy({}, { get: (_t, k) => (clienteFalso(falso) as Record<string, unknown>)[k as string] }), textoError: (e: unknown) => String(e) }))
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

  it('conciliación: 1234.56 se toma como 1.234,56 (no como 123.456)', async () => {
    falso = crearFalso({ tareas_con_mes: [tarea({ tipo: 'conciliacion' })], conciliaciones: [] })
    abrir()
    fireEvent.change(await screen.findByLabelText('Saldo según libros'), { target: { value: '1234.56' } })
    fireEvent.change(screen.getByLabelText('Saldo según la otra fuente'), { target: { value: '1.234,56' } })
    expect(screen.getByText('$ 0,00')).toBeTruthy()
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
