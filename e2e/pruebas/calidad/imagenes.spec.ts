// Pruebas de imagen (como las de GitHub Primer y Atlassian): se saca una foto de partes que no dependen de la fecha
// y se compara contra la de referencia guardada en ./imagenes. Si un cambio mueve algo sin querer (un borde, un
// color, un texto que se corta), la prueba falla y el informe muestra las dos fotos y la diferencia.
// Un cambio de diseño a propósito: se actualizan las fotos con
//   bash e2e/correr.sh --project=calidad-chromium --update-snapshots
// y se revisan en el PR antes de unir. Lo que cambia solo (números, fechas, contadores) se tapa con `mask`.
import { test, expect } from '../../fixture'
import { abrir, correoDe, entrar } from '../../ayudas'

const VARIABLE = ['time', '.contador', '.insignia', '.num', '.fecha', '.texto-3', '.avatar']

for (const tema of ['claro', 'oscuro'] as const) {
  test.describe(`imagen (${tema})`, () => {
    test.beforeEach(async ({ page }) => { await page.addInitScript(t => localStorage.setItem('tablero.tema', t), tema) })

    test('ingreso', async ({ page }) => {
      await abrir(page)
      await expect(page.getByLabel('Correo')).toBeVisible()
      await page.evaluate(() => document.fonts.ready)
      await expect(page).toHaveScreenshot(`ingreso-${tema}.png`)
    })

    test('menú y pantallas fijas del jefe', async ({ page, area }) => {
      await entrar(page, correoDe('jefe', area))
      await page.evaluate(() => document.fonts.ready)
      const menu = page.getByRole('complementary', { name: 'Menú' })
      await expect(menu).toHaveScreenshot(`menu-${tema}.png`, { mask: VARIABLE.map(s => menu.locator(s)) })
      for (const pantalla of ['accesos', 'catalogo']) {
        await page.evaluate(x => { location.hash = `#/${x}` }, pantalla)
        await expect(page.locator('.pantalla-carga')).toHaveCount(0)
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        await page.waitForTimeout(500)
        const contenido = page.locator('main')
        await expect(contenido).toHaveScreenshot(`${pantalla}-${tema}.png`, { mask: VARIABLE.map(s => contenido.locator(s)) })
      }
      await page.keyboard.press('?')
      const atajos = page.getByRole('dialog', { name: 'Atajos de teclado' })
      await expect(atajos).toBeVisible()
      await page.waitForTimeout(400)
      await expect(atajos).toHaveScreenshot(`atajos-${tema}.png`)
    })
  })
}
