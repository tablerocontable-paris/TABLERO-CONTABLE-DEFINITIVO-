// Pruebas unitarias de las piezas chicas que usan todas las pantallas: fechas en hora argentina,
// estado que se muestra de una tarea, marca "De <mes>", rutas con # y tema.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cuandoVence, diasEntre, duracion, fechaConAnio, fechaCorta, fechaLarga, hoyISO, saludo } from './fechas'
import { estadoVisible, mesAnterior, periodoEnCurso } from './estados'
import { ir, irBaja } from './ruta'
import { temaGuardado } from './tema'

afterEach(() => { vi.useRealTimers(); localStorage.clear(); location.hash = '' })

describe('fechas en hora de Argentina', () => {
  it('hoy es el día de Argentina aunque en UTC ya sea mañana (23:30 del 31/12)', () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2027-01-01T02:30:00Z'))
    expect(hoyISO()).toBe('2026-12-31')
  })
  it('cuenta días entre fechas, también cruzando el año', () => {
    expect(diasEntre('2026-12-30', '2027-01-02')).toBe(3)
    expect(diasEntre('2027-03-01', '2027-02-28')).toBe(-1)
  })
  it('dice cuándo vence en palabras', () => {
    const hoy = '2026-12-29' // martes
    expect(cuandoVence('2026-12-29', hoy)).toBe('Vence hoy')
    expect(cuandoVence('2026-12-30', hoy)).toBe('Vence mañana')
    expect(cuandoVence('2026-12-28', hoy)).toBe('Venció ayer')
    expect(cuandoVence('2026-12-20', hoy)).toBe('Venció hace 9 días')
    expect(cuandoVence('2027-01-01', hoy)).toBe('Vence el viernes')
    expect(cuandoVence('2027-01-20', hoy)).toBe('Vence el 20/1')
  })
  it('formatea fechas y duraciones', () => {
    expect(fechaLarga('2027-02-20')).toBe('sábado 20 de febrero')
    expect(fechaCorta('2027-02-05')).toBe('5/2')
    expect(fechaConAnio('2027-01-18')).toBe('18/1/2027')
    expect(duracion(59_000)).toBe('0:59')
    expect(duracion(3_725_000)).toBe('1:02:05')
    expect(duracion(-5)).toBe('0:00')
  })
  it('saluda según la hora de Argentina', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-29T12:00:00Z')); expect(saludo()).toBe('Buen día') // 9 h
    vi.setSystemTime(new Date('2026-12-29T19:00:00Z')); expect(saludo()).toBe('Buenas tardes') // 16 h
    vi.setSystemTime(new Date('2026-12-30T00:30:00Z')); expect(saludo()).toBe('Buenas noches') // 21:30 h
  })
})

describe('estado que se muestra de una tarea', () => {
  const hoy = '2026-12-29'
  it('una abierta con fecha pasada se ve vencida, también en curso o esperando', () => {
    for (const estado of ['pendiente', 'en_curso', 'esperando'] as const)
      expect(estadoVisible({ estado, vence_el: '2026-12-28' }, hoy)).toBe('vencida')
  })
  it('una pendiente que vence en 2 días o menos se ve por vencer; en curso no', () => {
    expect(estadoVisible({ estado: 'pendiente', vence_el: '2026-12-31' }, hoy)).toBe('por_vencer')
    expect(estadoVisible({ estado: 'en_curso', vence_el: '2026-12-31' }, hoy)).toBe('en_curso')
    expect(estadoVisible({ estado: 'pendiente', vence_el: '2027-01-01' }, hoy)).toBe('pendiente')
  })
  it('terminada, en revisión o sin fecha muestran su estado', () => {
    expect(estadoVisible({ estado: 'terminada', vence_el: '2026-01-01' }, hoy)).toBe('terminada')
    expect(estadoVisible({ estado: 'en_revision', vence_el: '2026-01-01' }, hoy)).toBe('en_revision')
    expect(estadoVisible({ estado: 'pendiente', vence_el: null }, hoy)).toBe('pendiente')
  })
  it('marca "De <mes>" solo si la tarea es de un mes que no es el actual', () => {
    const periodos = [{ id: 'dic' }, { id: 'nov' }]
    expect(mesAnterior({ mes_trabajo_id: 'nov', mes_trabajo_nombre: 'noviembre 2026' }, periodos)).toBe('noviembre 2026')
    expect(mesAnterior({ mes_trabajo_id: 'dic', mes_trabajo_nombre: 'diciembre 2026' }, periodos)).toBeNull()
    expect(mesAnterior({ mes_trabajo_id: null as unknown as string, mes_trabajo_nombre: null as unknown as string }, periodos)).toBeNull()
    expect(mesAnterior({ mes_trabajo_id: 'nov', mes_trabajo_nombre: 'noviembre 2026' }, [])).toBeNull()
  })
})

describe('mes en curso (igual que la base)', () => {
  const dic = { id: 'dic', anio: 2026, mes: 12 }, ene = { id: 'ene', anio: 2027, mes: 1 }, nov = { id: 'nov', anio: 2026, mes: 11 }
  it('con enero abierto por adelantado, el mes en curso sigue siendo diciembre', () => {
    expect(periodoEnCurso([ene, dic], '2026-12-28')?.id).toBe('dic')
    // y las de diciembre no se marcan "De diciembre" ni las de enero "De enero"
    expect(mesAnterior({ mes_trabajo_id: 'dic', mes_trabajo_nombre: 'diciembre 2026' }, [ene, dic], '2026-12-28')).toBeNull()
    expect(mesAnterior({ mes_trabajo_id: 'ene', mes_trabajo_nombre: 'enero 2027' }, [ene, dic], '2026-12-28')).toBeNull()
  })
  it('el 1/1 con diciembre todavía abierto: enero en curso y lo de diciembre marcado', () => {
    expect(periodoEnCurso([ene, dic], '2027-01-01')?.id).toBe('ene')
    expect(mesAnterior({ mes_trabajo_id: 'dic', mes_trabajo_nombre: 'diciembre 2026' }, [ene, dic], '2027-01-01')).toBe('diciembre 2026')
  })
  it('una tarea que viene de un mes ya cerrado (no está en la lista) se marca', () => {
    expect(mesAnterior({ mes_trabajo_id: 'nov', mes_trabajo_nombre: 'noviembre 2026' }, [dic], '2026-12-10')).toBe('noviembre 2026')
    void nov
  })
  it('sin el mes de hoy abierto, el más reciente (como periodo_actual)', () => {
    expect(periodoEnCurso([dic, nov], '2027-01-03')?.id).toBe('dic')
    expect(periodoEnCurso([], '2027-01-03')).toBeUndefined()
  })
})

describe('rutas con #', () => {
  it('va a una pantalla, a una tarea y a una baja', () => {
    ir('tablero'); expect(location.hash).toBe('#/tablero')
    ir('hoy', 'abc'); expect(location.hash).toBe('#/hoy/t/abc')
    irBaja('b1'); expect(location.hash).toBe('#/bajas/b/b1')
    irBaja(null); expect(location.hash).toBe('#/bajas')
  })
})

describe('tema guardado', () => {
  it('solo acepta claro u oscuro; cualquier otro valor es el del sistema', () => {
    expect(temaGuardado()).toBe('sistema')
    localStorage.setItem('tablero.tema', 'oscuro'); expect(temaGuardado()).toBe('oscuro')
    localStorage.setItem('tablero.tema', '<script>'); expect(temaGuardado()).toBe('sistema')
  })
})
