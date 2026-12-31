import { defineConfig, devices } from '@playwright/test'

// Flujos: cada navegador en su propia área (no se pisan). Pantallas: cada navegador en PC, notebook, tablet y celular.
const navegadores = [
  { nombre: 'chromium', area: 'Chromium', uso: devices['Desktop Chrome'] },
  { nombre: 'firefox', area: 'Firefox', uso: devices['Desktop Firefox'] },
  { nombre: 'webkit', area: 'Webkit', uso: devices['Desktop Safari'] },
]
const equipos = [
  { nombre: 'pc', viewport: { width: 1920, height: 1080 }, touch: false },
  { nombre: 'notebook', viewport: { width: 1366, height: 768 }, touch: false },
  { nombre: 'tablet', viewport: { width: 820, height: 1180 }, touch: true },
  { nombre: 'celular', viewport: { width: 390, height: 844 }, touch: true },
]

import type { Opciones } from './fixture'

export default defineConfig<Opciones>({
  testDir: './pruebas',
  outputDir: '../e2e-resultados',
  globalSetup: './preparar.ts',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000, toHaveScreenshot: { maxDiffPixelRatio: 0.002, animations: 'disabled', caret: 'hide' } },
  snapshotPathTemplate: '{testDir}/{testFileDir}/imagenes/{arg}{ext}',
  reporter: process.env.CI ? [['list'], ['html', { open: 'never', outputFolder: '../e2e-informe' }]] : [['list']],
  use: {
    baseURL: 'http://localhost:8000',
    locale: 'es-AR',
    timezoneId: 'America/Argentina/Buenos_Aires',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    ...navegadores.map(n => ({
      name: `flujos-${n.nombre}`,
      testMatch: /flujos\/.*\.spec\.ts/,
      use: { ...n.uso, viewport: { width: 1366, height: 768 }, area: n.area },
    })),
    // Calidad: accesibilidad (axe) y pruebas de imagen. Las imágenes de referencia son de Chromium en Linux
    // (el contenedor de Playwright): en otro navegador o sistema cambian las letras y no se comparan.
    {
      name: 'calidad-chromium',
      testMatch: /calidad\/.*\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 768 }, area: 'Pantallas' },
    },
    ...navegadores.flatMap(n => equipos.map(e => ({
      name: `pantallas-${n.nombre}-${e.nombre}`,
      testMatch: /pantallas\.spec\.ts/,
      use: { ...n.uso, viewport: e.viewport, hasTouch: e.touch, area: 'Pantallas', equipo: e.nombre },
    }))),
  ],
})
