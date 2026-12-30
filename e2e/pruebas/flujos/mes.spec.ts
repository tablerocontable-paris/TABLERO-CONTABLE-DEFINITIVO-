// Cierre de mes: lo cierra el jefe, lo sin terminar pasa al mes siguiente marcado, el mes cerrado queda congelado.
import { test, expect } from '../../fixture'
import { correoDe, entrar, irA, leer } from '../../ayudas'

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

test('un empleado no ve la acción de cerrar el mes', async ({ page, area }) => {
  await entrar(page, correoDe('uno', area))
  await irA(page, 'cierre')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Cierre')
  await expect(page.getByRole('button', { name: /^Cerrar \w+ \d{4}$/ })).toHaveCount(0)
})

test('el jefe cierra el mes anterior: pide confirmación escrita, pasa lo sin terminar y el mes queda congelado', async ({ page, area }) => {
  const hoy = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Argentina/Buenos_Aires' }))
  const ant = new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1)
  const nombre = `${MESES[ant.getMonth()]} ${ant.getFullYear()}`
  const [area_] = await leer<{ id: string }>(`areas?nombre=eq.Contabilidad%20${area}&select=id`)
  const [per] = await leer<{ id: string }>(`periodos?area_id=eq.${area_.id}&anio=eq.${ant.getFullYear()}&mes=eq.${ant.getMonth() + 1}&select=id`)
  const abiertasAntes = (await leer(`tareas?periodo_id=eq.${per.id}&estado=not.in.(terminada,anulada)&select=id`)).length
  expect(abiertasAntes).toBeGreaterThan(0)

  await entrar(page, correoDe('jefe', area))
  await irA(page, 'cierre')
  await expect(page.getByRole('heading', { name: `Cierre de ${nombre}` })).toBeVisible()
  await page.getByRole('button', { name: `Cerrar ${nombre}` }).click()
  const v = page.getByRole('dialog', { name: `¿Cerrar ${nombre}?` })
  await expect(v).toContainText(`${abiertasAntes} tareas pasan`)
  const confirmar = v.getByRole('button', { name: `Cerrar ${nombre}` })
  await expect(confirmar).toBeDisabled()
  await v.getByLabel(/Para confirmar, escribí/).fill('otra cosa')
  await expect(confirmar).toBeDisabled()
  await v.getByLabel(/Para confirmar, escribí/).fill(MESES[ant.getMonth()].toUpperCase())
  await confirmar.click()
  await expect(v).toHaveCount(0)

  // En la base: el mes quedó cerrado y lo sin terminar pasó al mes actual marcado como del anterior.
  await expect.poll(async () => (await leer<{ estado: string }>(`periodos?id=eq.${per.id}&select=estado`))[0].estado).toBe('cerrado')
  const pasadas = await leer(`tareas?area_id=eq.${area_.id}&origen=eq.pasada_mes_anterior&select=id`)
  expect(pasadas.length).toBe(abiertasAntes)
  // En el tablero se ven con su marca "De <mes>"
  await irA(page, 'tablero')
  await expect(page.getByText(new RegExp(`De ${nombre}`, 'i')).first()).toBeVisible()

  // Congelado: ni el jefe puede cambiar una tarea del mes cerrado (con su propio acceso, por la API).
  const token = await page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k => k.endsWith('-auth-token'))!)!).access_token)
  const [vieja] = await leer<{ id: string }>(`tareas?periodo_id=eq.${per.id}&select=id&limit=1`)
  const r = await page.request.post('/rest/v1/rpc/iniciar_tarea', { headers: { apikey: 'sb_publishable_e2e', Authorization: `Bearer ${token}` }, data: { p_tarea: vieja.id } })
  expect(r.ok(), 'una tarea de un mes cerrado no se puede cambiar').toBe(false)
  // Y el mes no se puede volver a abrir
  const re = await page.request.patch(`/rest/v1/periodos?id=eq.${per.id}`, { headers: { apikey: 'sb_publishable_e2e', Authorization: `Bearer ${token}`, Prefer: 'return=representation' }, data: { estado: 'abierto' } })
  expect(re.ok() ? await re.json() : []).toEqual([])
  expect((await leer<{ estado: string }>(`periodos?id=eq.${per.id}&select=estado`))[0].estado).toBe('cerrado')
})

test('el mes en curso no se puede cerrar antes de que termine', async ({ page, area }) => {
  await entrar(page, correoDe('jefe', area))
  const token = await page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k => k.endsWith('-auth-token'))!)!).access_token)
  const hoy = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Argentina/Buenos_Aires' }))
  const [area_] = await leer<{ id: string }>(`areas?nombre=eq.Contabilidad%20${area}&select=id`)
  const [per] = await leer<{ id: string }>(`periodos?area_id=eq.${area_.id}&anio=eq.${hoy.getFullYear()}&mes=eq.${hoy.getMonth() + 1}&select=id`)
  const r = await page.request.post('/rest/v1/rpc/cerrar_periodo', { headers: { apikey: 'sb_publishable_e2e', Authorization: `Bearer ${token}` }, data: { p_periodo: per.id } })
  expect(r.ok()).toBe(false)
  expect((await r.json()).message).toMatch(/termin|antes|todavía/i)
})

test('una tarea del mes cerrado se encuentra con el buscador y se corrige con una tarea anexa en el mes abierto', async ({ page, area }) => {
  const [area_] = await leer<{ id: string }>(`areas?nombre=eq.Contabilidad%20${area}&select=id`)
  await entrar(page, correoDe('uno', area))
  await page.keyboard.press('Control+k')
  await page.keyboard.type('Asiento de IVA')
  const cerrada = page.getByRole('dialog').last().getByText(/mes cerrado/).first()
  await expect(cerrada).toBeVisible()
  await cerrada.click()
  const ficha = page.getByRole('dialog', { name: 'Tarea' })
  await expect(ficha.getByText(/El mes de esta tarea está cerrado/)).toBeVisible()
  await ficha.getByRole('button', { name: 'Crear tarea anexa' }).click()
  const v = page.getByRole('dialog', { name: 'Crear tarea anexa' })
  await v.getByRole('textbox').fill('Faltó registrar una percepción')
  await v.getByRole('button', { name: 'Crear tarea anexa' }).click()
  await expect(v).toHaveCount(0)
  await expect.poll(async () => (await leer<{ nombre: string; detalle: string }>(`tareas?area_id=eq.${area_.id}&origen=eq.anexa&select=nombre,detalle`)))
    .toEqual([expect.objectContaining({ nombre: 'Corrección: Asiento de IVA', detalle: 'Faltó registrar una percepción' })])
})
