// Carga y trabajo de tareas: checklist, terminar, terminar en cero, comentarios, tarea nueva y doble firma.
import { test, expect } from '../../fixture'
import { correoDe, entrar, irA, leer } from '../../ayudas'
import type { Page } from '@playwright/test'

/** Abre una tarea de Hoy por nombre y empresa (la del mes actual, sin "De ..."). */
async function abrirTarea(page: Page, nombre: string, empresa = 'PARIS AUTOS (E2E)', delMesAnterior = false) {
  const tarjetas = page.locator('main').getByRole('button').filter({ hasText: nombre }).filter({ hasText: empresa })
  const t = delMesAnterior ? tarjetas.filter({ hasText: /De \w+ \d{4}/ }) : tarjetas.filter({ hasNotText: /De \w+ \d{4}/ })
  await t.first().click()
  const ficha = page.getByRole('dialog', { name: 'Tarea' })
  await expect(ficha.getByRole('heading', { name: nombre })).toBeVisible()
  return ficha
}

test('el empleado trabaja una tarea: empieza, completa el checklist y la termina', async ({ page, area }) => {
  await entrar(page, correoDe('uno', area))
  const ficha = await abrirTarea(page, 'Asiento de IVA')
  // Con el checklist incompleto no se puede terminar
  await ficha.getByRole('button', { name: 'Empezar' }).click()
  await expect(ficha.getByRole('button', { name: 'Empezar' })).toHaveCount(0)
  for (const paso of ['Bajar el libro de IVA', 'Controlar el débito fiscal', 'Registrar el asiento']) {
    await ficha.getByText(paso, { exact: true }).click()
    await expect(ficha.getByRole('checkbox', { name: paso })).toBeChecked()
  }
  await expect(ficha.getByText('Checklist 3/3')).toBeVisible()
  await ficha.getByRole('button', { name: 'Terminar', exact: true }).click()
  await expect(ficha.getByText('Terminada').first()).toBeVisible()
  // Quedó así en la base (no solo en la pantalla)
  const yo = await idPersona(correoDe('uno', area))
  await expect.poll(async () => (await leer<{ estado: string; tareas_pasos: { hecho: boolean }[] }>(
    `tareas?nombre=eq.Asiento%20de%20IVA&responsable_id=eq.${yo}&estado=eq.terminada&select=estado,tareas_pasos(hecho)`))
    .map(t => t.tareas_pasos.filter(p => p.hecho).length)).toEqual([3])
})

test('terminar en cero exige el motivo y lo deja como comentario', async ({ page, area }) => {
  await entrar(page, correoDe('uno', area))
  const ficha = await abrirTarea(page, 'Facturación por objetivo')
  await ficha.getByRole('button', { name: 'Terminar en cero' }).click()
  const v = page.getByRole('dialog', { name: 'Terminar en cero' })
  await v.getByLabel('Por qué no hubo movimiento').fill('No')
  await expect(v.getByRole('button', { name: 'Terminar en cero' })).toBeDisabled()
  await v.getByLabel('Por qué no hubo movimiento').fill('No se cumplió el objetivo del mes, no se factura')
  await v.getByRole('button', { name: 'Terminar en cero' }).click()
  await expect(ficha.getByText('Terminada en cero.')).toBeVisible()
  await expect(ficha.getByText('No se cumplió el objetivo del mes', { exact: false }).first()).toBeVisible()
})

test('un comentario con código se muestra como texto (no se ejecuta) y no se puede borrar', async ({ page, area }) => {
  let alerta = false
  page.on('dialog', d => { alerta = true; d.dismiss() })
  await entrar(page, correoDe('uno', area))
  const ficha = await abrirTarea(page, 'Conciliación bancaria')
  const malicioso = '<img src=x onerror="alert(1)"> <script>alert(2)</script> **negrita**'
  await ficha.getByLabel('Comentario').fill(malicioso)
  await ficha.getByRole('button', { name: 'Comentar' }).click()
  await expect(ficha.getByText(malicioso)).toBeVisible()
  await page.waitForTimeout(500)
  expect(alerta).toBe(false)
  expect(await page.locator('img[src="x"]').count()).toBe(0)
  // Ni siquiera con su propio acceso se puede borrar o editar un comentario
  const token = await page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k => k.endsWith('-auth-token'))!)!).access_token)
  const h = { apikey: 'sb_publishable_e2e', Authorization: `Bearer ${token}`, Prefer: 'return=representation' }
  const borrar = await page.request.delete(`/rest/v1/comentarios?texto=eq.${encodeURIComponent(malicioso)}`, { headers: h })
  expect(borrar.ok() ? await borrar.json() : [], 'borrar comentario').toEqual([])
  const editar = await page.request.patch(`/rest/v1/comentarios?texto=eq.${encodeURIComponent(malicioso)}`, { headers: h, data: { texto: 'cambiado' } })
  expect(editar.ok() ? await editar.json() : [], 'editar comentario').toEqual([])
  const yo = await idPersona(correoDe('uno', area))
  expect(await leer(`comentarios?texto=eq.${encodeURIComponent(malicioso)}&autor_id=eq.${yo}&select=id`)).toHaveLength(1)
})

test('crea una tarea de una sola vez con checklist y aparece en el tablero', async ({ page, area }) => {
  await entrar(page, correoDe('uno', area))
  await page.getByRole('button', { name: 'Nueva tarea' }).click()
  const v = page.getByRole('dialog', { name: 'Nueva tarea' })
  await v.getByRole('button', { name: /Solamente una vez/ }).click()
  await v.getByLabel('Qué hay que hacer').fill('Revisar retenciones de IIBB E2E')
  await v.getByRole('radio', { name: /^2/ }).click()
  await v.getByRole('button', { name: 'Agregar paso' }).click()
  await v.getByPlaceholder('Qué hay que hacer en este paso').last().fill('Bajar el padrón')
  await v.getByRole('button', { name: 'Crear tarea' }).click()
  await expect(v).toHaveCount(0)
  await irA(page, 'tablero')
  await expect(page.getByRole('region', { name: 'Pendientes' }).getByText('Revisar retenciones de IIBB E2E')).toBeVisible()
  const [t] = await leer<{ origen: string; peso: number; tareas_pasos: unknown[] }>(`tareas?nombre=eq.Revisar%20retenciones%20de%20IIBB%20E2E&select=origen,peso,tareas_pasos(id)`)
  expect(t).toMatchObject({ origen: 'suelta', peso: 2 })
  expect(t.tareas_pasos).toHaveLength(1)
})

test('doble firma: quien prepara pide revisión y el revisor la aprueba; quien preparó no se revisa a sí mismo', async ({ page, browser, area }) => {
  await entrar(page, correoDe('dos', area))
  const ficha = await abrirTarea(page, 'Liquidación con revisión')
  await ficha.getByText('Preparar la liquidación', { exact: true }).click()
  await expect(ficha.getByRole('checkbox', { name: 'Preparar la liquidación' })).toBeChecked()
  await ficha.getByRole('button', { name: 'Terminar y pasar a revisión' }).click()
  await expect(ficha.getByText('En revisión').first()).toBeVisible()
  await expect(ficha.getByRole('button', { name: /^Aprobar/ })).toHaveCount(0)
  // El supervisor (revisor asignado) la aprueba
  const ctx = await browser.newContext()
  const p2 = await ctx.newPage()
  await entrar(p2, correoDe('supervisor', area))
  await irA(p2, 'tablero')
  await p2.getByRole('group', { name: 'Qué tareas ver' }).getByRole('button', { name: 'Mi equipo' }).click()
  await p2.getByRole('region', { name: 'En revisión' }).getByRole('button').filter({ hasText: 'Liquidación con revisión' }).first().click()
  const f2 = p2.getByRole('dialog', { name: 'Tarea' })
  await expect(f2.getByText('Te toca revisarla.')).toBeVisible()
  await f2.getByRole('button', { name: 'Aprobar' }).click()
  const dos = await idPersona(correoDe('dos', area))
  await expect.poll(async () => (await leer<{ estado: string; firmas: { tipo: string }[] }>(
    `tareas?nombre=eq.Liquidaci%C3%B3n%20con%20revisi%C3%B3n&responsable_id=eq.${dos}&estado=eq.terminada&select=estado,firmas(tipo)`))
    .flatMap(t => t.firmas.map(f => f.tipo)).sort()).toEqual(['preparo', 'reviso'])
  await ctx.close()
})

async function idPersona(correo: string): Promise<string> {
  const [p] = await leer<{ id: string }>(`personas?correo=eq.${encodeURIComponent(correo)}&select=id`)
  return p.id
}
