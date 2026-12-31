// Validación en navegadores y equipos: cada pantalla en Chromium, Firefox y WebKit, en PC, notebook, tablet y celular.
// Sin desbordes horizontales, sin textos cortados en las tarjetas, sin errores en la consola y con el menú que corresponde.
import { test, expect } from '../fixture'
import { correoDe, entrar } from '../ayudas'
import type { Page } from '@playwright/test'

const PANTALLAS = ['hoy', 'tablero', 'bandeja', 'pedidos', 'anotador', 'equipo', 'mapa', 'calendario', 'ausencias', 'resumen', 'reportes', 'carga', 'bajas', 'cierre', 'catalogo', 'accesos', 'mejoras', 'admin', 'historial', 'estado']

async function problemasDeDiseno(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const p: string[] = []
    const doc = document.documentElement
    if (doc.scrollWidth > doc.clientWidth + 1) p.push(`la página se corre de costado (${doc.scrollWidth} > ${doc.clientWidth})`)
    // Contenido que se sale de su tarjeta o fila (queda cortado)
    for (const caja of Array.from(document.querySelectorAll<HTMLElement>('.tarjeta-tarea, .fila, .tarjeta, .aviso-caja, [role="dialog"]'))) {
      const r = caja.getBoundingClientRect()
      if (!r.width || getComputedStyle(caja).display === 'none') continue
      for (const h of Array.from(caja.querySelectorAll<HTMLElement>('*'))) {
        const q = h.getBoundingClientRect()
        if (!q.width || !q.height || getComputedStyle(h).visibility === 'hidden') continue
        if (h.closest('.franja, [aria-hidden="true"]')) continue
        // Un texto largo que termina en "…" a propósito no es un corte
        let recortado = false
        for (let x: HTMLElement | null = h; x && x !== caja; x = x.parentElement) if (getComputedStyle(x).textOverflow === 'ellipsis') { recortado = true; break }
        if (recortado) continue
        if (q.right > r.right + 2 || q.left < r.left - 2) {
          const texto = (h.textContent ?? '').trim().slice(0, 40) || h.tagName
          p.push(`se corta "${texto}" en ${caja.className.split(' ')[0] || caja.getAttribute('role')}`)
          break
        }
      }
    }
    return [...new Set(p)].slice(0, 8)
  })
}

test('todas las pantallas se ven bien y sin errores', async ({ page, area, equipo }) => {
  test.setTimeout(180_000)
  const errores: string[] = []
  page.on('pageerror', e => errores.push(`error: ${e.message}`))
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource.*(401|400)/.test(m.text())) errores.push(`consola: ${m.text()}`) })
  await entrar(page, correoDe('jefe', area))
  const celular = equipo === 'celular'
  if (celular) await expect(page.getByRole('navigation', { name: 'Menú del celular' })).toBeVisible()
  else await expect(page.getByRole('complementary', { name: 'Menú' })).toBeVisible()

  const hallazgos: string[] = []
  for (const pantalla of PANTALLAS) {
    await page.evaluate(x => { location.hash = `#/${x}` }, pantalla)
    await expect(page.locator('.pantalla-carga')).toHaveCount(0)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await page.waitForTimeout(700)
    for (const p of await problemasDeDiseno(page)) hallazgos.push(`${pantalla}: ${p}`)
    await test.info().attach(`${pantalla}-${equipo}`, { body: await page.screenshot({ fullPage: false, path: test.info().outputPath(`${pantalla}.png`) }), contentType: 'image/png' })
  }
  // La ficha de una tarea y la ventana de tarea nueva entran en la pantalla
  await page.evaluate(() => { location.hash = '#/tablero' })
  await page.locator('.tarjeta-tarea').first().click()
  const ficha = page.getByRole('dialog', { name: 'Tarea' })
  await expect(ficha).toBeVisible()
  await page.waitForTimeout(600)
  const caja = await ficha.boundingBox()
  const vp = page.viewportSize()!
  expect(caja!.x).toBeGreaterThanOrEqual(-1)
  expect(caja!.x + caja!.width).toBeLessThanOrEqual(vp.width + 1)
  for (const p of await problemasDeDiseno(page)) hallazgos.push(`ficha: ${p}`)
  await test.info().attach(`ficha-${equipo}`, { body: await page.screenshot({ path: test.info().outputPath('ficha.png') }), contentType: 'image/png' })
  await page.keyboard.press('Escape')

  expect(hallazgos, hallazgos.join('\n')).toEqual([])
  expect(errores, errores.join('\n')).toEqual([])
})
