// Gestión de una tarea (jefe o supervisor): urgente, reasignar, anular y reabrir una anulada; y los casos del catálogo
// (a quién le toca cada tarea mensual, cómo vence y quitar un caso), que cambia solo el jefe.
import { test, expect } from '../../fixture'
import { correoDe, entrar, irA, leer } from '../../ayudas'
import type { Page } from '@playwright/test'

async function idArea(area: string) { return (await leer<{ id: string }>(`areas?nombre=eq.Contabilidad%20${area}&select=id`))[0].id }
async function idPersona(correo: string) { return (await leer<{ id: string }>(`personas?correo=eq.${encodeURIComponent(correo)}&select=id`))[0].id }
async function abrirEnTablero(page: Page, nombre: string, empresa = 'PARIS AUTOS (E2E)') {
  await irA(page, 'tablero')
  await page.locator('.tarjeta-tarea').filter({ hasText: nombre }).filter({ hasText: empresa }).filter({ hasNotText: /De \w+ \d{4}/ }).first().click()
  const ficha = page.getByRole('dialog', { name: 'Tarea' })
  await expect(ficha.getByRole('heading', { name: nombre })).toBeVisible()
  return ficha
}

test('el jefe marca urgente, reasigna, anula y reabre una tarea anulada', async ({ page, area }) => {
  const a = await idArea(area)
  const dos = await idPersona(correoDe('dos', area))
  await entrar(page, correoDe('jefe', area))
  // Urgente: aparece la marca y el filtro "Urgentes" la encuentra
  let ficha = await abrirEnTablero(page, 'Asiento de IVA', 'PARIS CARS (E2E)')
  await ficha.getByRole('button', { name: 'Marcar urgente' }).click()
  await expect(ficha.getByText('Urgente', { exact: true })).toBeVisible()
  await expect(ficha.getByRole('button', { name: 'Quitar urgente' })).toBeVisible()
  await ficha.getByRole('button', { name: 'Cerrar' }).first().click()
  await page.getByRole('button', { name: 'Urgentes' }).click()
  await expect(page.locator('.tarjeta-tarea').filter({ hasText: 'Asiento de IVA' })).toHaveCount(1)
  await page.getByRole('button', { name: 'Urgentes' }).click()
  expect((await leer<{ urgente: boolean }>(`tareas?area_id=eq.${a}&urgente=eq.true&select=urgente`)).length).toBe(1)

  // Reasignar: la arqueo de caja de PARIS AUTOS pasa a Empleado Dos
  ficha = await abrirEnTablero(page, 'Arqueo de caja')
  const id = await ficha.evaluate(() => new URLSearchParams(location.hash.split('?')[1] ?? '').get('tarea'))
  await ficha.getByRole('button', { name: 'Reasignar' }).click()
  const v = page.getByRole('dialog', { name: 'Reasignar la tarea' })
  await v.getByLabel('Pasársela a').selectOption({ label: `Empleado Dos ${area}` })
  await v.getByRole('button', { name: 'Reasignar' }).click()
  await expect(v).toHaveCount(0)
  const reasignada = (await leer<{ id: string; responsable_id: string }>(`tareas?area_id=eq.${a}&nombre=eq.Arqueo%20de%20caja&responsable_id=eq.${dos}&select=id,responsable_id`))
  expect(reasignada.length).toBe(1)
  if (id) expect(reasignada[0].id).toBe(id)

  // Anular con motivo: deja el tablero y queda en los comentarios
  await page.getByRole('dialog', { name: 'Tarea' }).getByRole('button', { name: 'Anular' }).click()
  const va = page.getByRole('dialog', { name: 'Anular la tarea' })
  await va.getByRole('textbox').fill('Se cargó dos veces')
  await va.getByRole('button', { name: 'Anular' }).click()
  await expect.poll(async () => (await leer<{ estado: string }>(`tareas?id=eq.${reasignada[0].id}&select=estado`))[0].estado).toBe('anulada')
  await expect(page.getByRole('dialog', { name: 'Tarea' })).toHaveCount(0)
  const com = await leer<{ texto: string }>(`comentarios?tarea_id=eq.${reasignada[0].id}&select=texto`)
  expect(com.map(c => c.texto)).toContain('Anulada: Se cargó dos veces')

  // Una anulada se encuentra con el buscador y se reabre
  await page.keyboard.press('Control+k')
  await page.keyboard.type('Arqueo de caja')
  await page.getByRole('dialog').last().getByText(/anulada/).first().click()
  ficha = page.getByRole('dialog', { name: 'Tarea' })
  await expect(ficha.getByText(/Anulada: no cuenta/)).toBeVisible()
  await ficha.getByRole('button', { name: 'Reabrir' }).click()
  const vr = page.getByRole('dialog', { name: 'Reabrir la tarea' })
  await expect(vr).toContainText('Le avisamos a quien la tiene a cargo')
  await vr.getByRole('textbox').fill('No estaba repetida')
  await vr.getByRole('button', { name: 'Reabrir' }).click()
  await expect.poll(async () => (await leer<{ estado: string }>(`tareas?id=eq.${reasignada[0].id}&select=estado`))[0].estado).toBe('en_curso')
})

test('un empleado no ve los botones de gestión', async ({ page, area }) => {
  await entrar(page, correoDe('uno', area))
  const ficha = await abrirEnTablero(page, 'Conciliación bancaria')
  await expect(ficha.getByRole('button', { name: /Marcar urgente|Reasignar|Anular/ })).toHaveCount(0)
})

test('el jefe cambia a quién le toca un caso del catálogo, su vencimiento y lo quita', async ({ page, area }) => {
  const a = await idArea(area)
  const dos = await idPersona(correoDe('dos', area))
  await entrar(page, correoDe('jefe', area))
  await irA(page, 'catalogo')
  await page.getByRole('button', { name: /Facturación por objetivo/ }).click()
  await expect(page.getByText(`Empleado Uno ${area}`).first()).toBeVisible()
  await page.getByRole('button', { name: 'Cambiar' }).first().click()
  await page.getByLabel('Le toca a').selectOption({ label: `Empleado Dos ${area}` })
  await page.getByLabel('Vence').selectOption('dia_fijo')
  await page.getByRole('textbox', { name: 'Día' }).fill('15')
  await page.getByRole('button', { name: 'Guardar caso' }).click()
  await expect.poll(async () => (await leer<{ responsable_id: string; regla: string; dia: number }>(
    `programaciones?select=responsable_id,regla,dia,tareas_tipo!inner(area_id,nombre)&tareas_tipo.area_id=eq.${a}&tareas_tipo.nombre=eq.Facturaci%C3%B3n%20por%20objetivo`))[0])
    .toEqual(expect.objectContaining({ responsable_id: dos, regla: 'dia_fijo', dia: 15 }))
  // La tarea del mes abierto no cambió de dueño (para eso está Reasignar)
  const uno = await idPersona(correoDe('uno', area))
  expect((await leer(`tareas?area_id=eq.${a}&nombre=eq.Facturaci%C3%B3n%20por%20objetivo&responsable_id=eq.${uno}&select=id`)).length).toBeGreaterThan(0)

  // Quitar el caso: sin "¿Seguro?", se quita al momento y el aviso trae Deshacer
  const activa = async () => (await leer<{ activa: boolean }>(
    `programaciones?select=activa,tareas_tipo!inner(area_id,nombre)&tareas_tipo.area_id=eq.${a}&tareas_tipo.nombre=eq.Facturaci%C3%B3n%20por%20objetivo`))[0]!.activa
  let alerta = false
  page.on('dialog', d => { alerta = true; void d.dismiss() })
  await page.getByRole('button', { name: 'Cambiar' }).first().click()
  await page.getByRole('button', { name: 'Quitar este caso' }).click()
  await expect.poll(activa).toBe(false)
  await page.getByRole('button', { name: 'Deshacer' }).click()
  await expect.poll(activa).toBe(true)
  // Y quitado de nuevo, queda quitado: no se abre más
  await page.getByRole('button', { name: 'Cambiar' }).first().click()
  await page.getByRole('button', { name: 'Quitar este caso' }).click()
  await expect.poll(activa).toBe(false)
  expect(alerta).toBe(false)
})

test('un supervisor no ve "Cambiar" en los casos del catálogo', async ({ page, area }) => {
  await entrar(page, correoDe('supervisor', area))
  await irA(page, 'catalogo')
  await page.getByRole('button', { name: /Asiento de IVA/ }).click()
  await expect(page.getByText(/Casos \(/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Cambiar' })).toHaveCount(0)
})
