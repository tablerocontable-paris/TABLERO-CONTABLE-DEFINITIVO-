// Base para crecer: buscador que lee todo y acepta errores de tipeo, elegir varias tareas y cambiarlas juntas,
// descargar a Excel e interruptores de funciones por área.
import { readFileSync } from 'node:fs'
import { test, expect } from '../../fixture'
import { correoDe, entrar, irA, leer } from '../../ayudas'

test('el buscador encuentra con errores de tipeo y dentro de los comentarios', async ({ page, area }) => {
  await entrar(page, correoDe('jefe', area))
  await page.keyboard.press('Control+k')
  const b = page.getByRole('dialog', { name: 'Buscar' })
  await b.getByPlaceholder('Buscar tareas o pantallas').fill('conciliasion bancaria')
  await expect(b.getByRole('button', { name: /Conciliación bancaria/ }).first()).toBeVisible()
  await b.getByPlaceholder('Buscar tareas o pantallas').fill('debito fiscal')
  await expect(b.getByRole('button', { name: /Asiento de IVA.*En el checklist/ }).first()).toBeVisible()
})

test('el jefe elige varias tareas y las marca urgentes juntas; las baja a Excel', async ({ page, area }) => {
  await entrar(page, correoDe('jefe', area))
  await irA(page, 'tablero')
  await page.getByRole('button', { name: 'Elegir varias' }).click()
  const pendientes = page.getByRole('region', { name: 'Pendientes' })
  const tarjetas = pendientes.locator('[data-tarjeta]')
  const ids = [await tarjetas.nth(0).getAttribute('data-tarjeta'), await tarjetas.nth(1).getAttribute('data-tarjeta')]
  await tarjetas.nth(0).click(); await tarjetas.nth(1).click()
  const barra = page.getByRole('toolbar', { name: 'Tareas elegidas' })
  await expect(barra.getByText('2 elegidas')).toBeVisible()
  const bajada = page.waitForEvent('download')
  await barra.getByRole('button', { name: 'Descargar' }).click()
  const archivo = await bajada
  expect(archivo.suggestedFilename()).toMatch(/^Tablero .*\.xlsx$/)
  const bytes = readFileSync(await archivo.path())
  expect(bytes.subarray(0, 2).toString()).toBe('PK') // es un .xlsx (zip)
  await barra.getByRole('button', { name: 'Marcar urgentes' }).click()
  await expect(barra).toHaveCount(0)
  await expect.poll(async () => (await leer<{ urgente: boolean }>(`tareas?id=in.(${ids.join(',')})&select=urgente`)).every(t => t.urgente)).toBe(true)
  // Y las vuelve a dejar como estaban (con el teclado: X sobre cada tarjeta)
  for (const id of ids) { await page.locator(`[data-tarjeta="${id}"]`).focus(); await page.keyboard.press('x') }
  await expect(barra.getByText('2 elegidas')).toBeVisible()
  await barra.getByRole('button', { name: 'Quitar urgente' }).click()
  await expect.poll(async () => (await leer<{ urgente: boolean }>(`tareas?id=in.(${ids.join(',')})&select=urgente`)).some(t => t.urgente)).toBe(false)
})

test('el jefe apaga "Elegir varias" para el área y el botón desaparece', async ({ page, area }) => {
  await entrar(page, correoDe('jefe', area))
  await irA(page, 'admin')
  await page.getByLabel('Elegir varias tareas en el área').selectOption('no')
  await expect(page.getByText('Elegir varias tareas: apagada para el área')).toBeVisible()
  await irA(page, 'tablero')
  await expect(page.getByRole('heading', { level: 1, name: 'Tablero' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Elegir varias' })).toHaveCount(0)
  await irA(page, 'admin')
  await page.getByLabel('Elegir varias tareas en el área').selectOption('siempre')
  await irA(page, 'tablero')
  await expect(page.getByRole('button', { name: 'Elegir varias' })).toBeVisible()
})
