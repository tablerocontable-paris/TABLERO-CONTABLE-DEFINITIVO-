// Accesibilidad con axe (las reglas WCAG 2.1 A y AA que usan Microsoft, Google y GitHub en sus pruebas).
// Cada pantalla, la ficha de una tarea y el ingreso, en modo claro y oscuro. Frena con fallas graves o críticas
// (contraste, botones sin nombre, campos sin etiqueta, orden de títulos roto, foco atrapado).
import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { test, expect } from '../../fixture'
import { abrir, correoDe, entrar } from '../../ayudas'

const PANTALLAS = ['hoy', 'tablero', 'bandeja', 'pedidos', 'anotador', 'equipo', 'mapa', 'calendario', 'ausencias', 'resumen', 'reportes', 'carga', 'bajas', 'cierre', 'control', 'mejora', 'catalogo', 'accesos', 'mejoras', 'admin', 'historial', 'estado']

async function fallas(page: Page, donde: string): Promise<string[]> {
  // Se mide con todo quieto: a mitad de una animación de entrada los colores todavía no son los finales.
  await page.evaluate(() => Promise.race([
    Promise.all(document.getAnimations().filter(a => a.effect?.getTiming().iterations !== Infinity).map(a => a.finished.catch(() => {}))),
    new Promise(r => setTimeout(r, 3000)),
  ]))
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  return r.violations
    .filter(v => v.impact === 'serious' || v.impact === 'critical')
    .map(v => `${donde}: ${v.id} (${v.impact}) en ${v.nodes.slice(0, 3).map(n => n.target.join(' ')).join(' | ')}: ${v.help}`)
}

for (const tema of ['claro', 'oscuro'] as const) {
  test(`accesibilidad de todas las pantallas (${tema})`, async ({ page, area }) => {
    test.setTimeout(240_000)
    await page.addInitScript(t => localStorage.setItem('tablero.tema', t), tema)
    const hallazgos: string[] = []
    await abrir(page)
    hallazgos.push(...await fallas(page, 'ingreso'))
    await entrar(page, correoDe('jefe', area))
    for (const pantalla of PANTALLAS) {
      await page.evaluate(x => { location.hash = `#/${x}` }, pantalla)
      await expect(page.locator('.pantalla-carga')).toHaveCount(0)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await page.waitForTimeout(500)
      hallazgos.push(...await fallas(page, pantalla))
    }
    await page.evaluate(() => { location.hash = '#/tablero' })
    await page.locator('.tarjeta-tarea').first().click()
    await expect(page.getByRole('dialog', { name: 'Tarea' })).toBeVisible()
    await page.waitForTimeout(500)
    hallazgos.push(...await fallas(page, 'ficha'))
    expect(hallazgos, hallazgos.join('\n')).toEqual([])
  })
}
