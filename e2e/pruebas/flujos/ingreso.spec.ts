// Ingreso: contraseña, primera vez (enlace y código), correo no dado de alta, cuenta tomada por un intruso, salir.
import { test, expect } from '../../fixture'
import { abrir, CLAVE, CLAVE_PUBLICABLE, codigoDelCorreo, correoDe, correosRecibidos, CORREO, entrar } from '../../ayudas'

const CLAVE_NUEVA = 'MiClaveNueva2027'

async function pedirEnlace(page: import('@playwright/test').Page, correo: string) {
  await abrir(page, '/', { tutorial: true })
  await page.getByRole('button', { name: 'Es mi primera vez' }).click()
  await page.getByLabel('Correo').fill(correo)
  const desde = Date.now() - 1000
  await page.getByRole('button', { name: 'Recibir enlace' }).click()
  await expect(page.getByRole('heading', { name: 'Revisá tu correo' })).toBeVisible()
  return desde
}

test('entra con correo y contraseña; con la contraseña equivocada avisa sin decir si el correo existe', async ({ page, area }) => {
  await abrir(page)
  await page.getByLabel('Correo').fill(correoDe('uno', area))
  await page.locator('input[autocomplete="current-password"]').fill('una-que-no-es')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('no coinciden')
  await page.locator('input[autocomplete="current-password"]').fill(CLAVE)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Hoy', level: 1 })).toBeVisible()
  await expect(page.getByText(`Empleado Uno ${area}`).first()).toBeVisible()
})

test('primera vez con el enlace del correo: entra, crea su contraseña, completa la bienvenida y vuelve a entrar con ella', async ({ page, area }) => {
  const correo = correoDe('nuevo', area)
  const desde = await pedirEnlace(page, correo)
  await codigoDelCorreo(correo, desde)
  // Abre el enlace del correo en el mismo navegador (así llega Supabase en la nube: enlace, sin código).
  const r = await fetch(`${CORREO}/api/v1/search?query=${encodeURIComponent(`to:"${correo}"`)}`)
  const id = ((await r.json()) as { messages: { ID: string }[] }).messages[0].ID
  const html = ((await (await fetch(`${CORREO}/api/v1/message/${id}`)).json()) as { HTML: string }).HTML
  const enlace = /href="([^"]+)"/.exec(html)![1].replace(/&amp;/g, '&')
  await page.goto(enlace)
  await expect(page.getByRole('heading', { name: /Creá tu contraseña/ })).toBeVisible({ timeout: 20000 })
  // La contraseña tiene que cumplir las reglas
  await page.getByLabel('Contraseña nueva', { exact: true }).fill('corta1')
  await page.getByLabel('Repetila', { exact: true }).fill('corta1')
  await page.getByRole('button', { name: 'Guardar y entrar' }).click()
  await expect(page.getByRole('alert')).toContainText('tres condiciones')
  await page.getByLabel('Contraseña nueva', { exact: true }).fill(CLAVE_NUEVA)
  await page.getByLabel('Repetila', { exact: true }).fill(CLAVE_NUEVA)
  await page.getByRole('button', { name: 'Guardar y entrar' }).click()
  // Bienvenida (confirmar datos, tareas, tiempos) y después el tablero con el recorrido guiado
  await expect(page.getByRole('heading', { level: 1 })).not.toHaveText(/Creá tu contraseña/, { timeout: 15000 })
  await expect(page.getByRole('heading', { name: /^Hola, Persona/ })).toBeVisible()
  await page.getByRole('button', { name: 'Están bien' }).click()
  await expect(page.getByRole('heading', { name: 'Tus tareas de todos los meses' })).toBeVisible()
  await page.getByRole('button', { name: 'Seguir' }).click()
  await expect(page.getByRole('heading', { name: 'Listo para arrancar' })).toBeVisible()
  await page.getByRole('button', { name: 'Empezar' }).click()
  await expect(page.getByRole('button', { name: 'Nueva tarea' })).toBeVisible()
  await expect(page.getByRole('dialog', { name: 'Recorrido guiado' })).toBeVisible()
  await page.getByRole('button', { name: 'Saltar' }).click()
  // Sale y vuelve a entrar con la contraseña nueva
  await page.getByRole('button', { name: 'Cerrar sesión' }).click()
  await expect(page.getByRole('heading', { name: 'Ingresá al tablero' })).toBeVisible()
  await entrar(page, correo, CLAVE_NUEVA)
})

test('un correo que no está dado de alta ve lo mismo que uno dado de alta, y no le llega nada', async ({ page }) => {
  const correo = 'nadie.dado.de.alta@prueba.invalid'
  await pedirEnlace(page, correo)
  await expect(page.getByRole('alert')).toHaveCount(0)
  await page.waitForTimeout(1500)
  expect(await correosRecibidos(correo)).toBe(0)
})

test('un intruso que crea la cuenta de otro con su contraseña no entra, y al entrar la persona con el código esa contraseña deja de servir', async ({ page, area }) => {
  const correo = correoDe('victima', area) // dada de alta, todavía no entró nunca
  const intento = () => page.request.post('/auth/v1/token?grant_type=password', { headers: { apikey: CLAVE_PUBLICABLE }, data: { email: correo, password: 'ClaveDelIntruso123' } })
  // 1. El intruso usa el alta pública con la clave publicable y una contraseña elegida por él.
  await page.request.post('/auth/v1/signup', { headers: { apikey: CLAVE_PUBLICABLE }, data: { email: correo, password: 'ClaveDelIntruso123', data: { tiene_clave: true, primer_ingreso_listo: true } } })
  expect((await intento()).status(), 'sin confirmar el correo no entra').toBe(400)
  // 2. La persona entra con el código de su correo: tiene que crear su contraseña (la marca del intruso no vale).
  const desde = await pedirEnlace(page, correo)
  const codigo = await codigoDelCorreo(correo, desde)
  await page.getByText('Si el correo trae un código de números').click()
  await page.getByLabel('Código').fill(codigo)
  await page.getByRole('button', { name: 'Entrar con el código' }).click()
  await expect(page.getByRole('heading', { name: /Creá tu contraseña/ })).toBeVisible({ timeout: 20000 })
  // 3. La contraseña del intruso ya no sirve.
  expect((await intento()).status(), 'después de confirmar, la contraseña del intruso no entra').toBe(400)
  // 4. El alta pública de alguien que no está dado de alta se rechaza, y la de alguien que ya tiene cuenta no cambia su contraseña.
  const otra = await page.request.post('/auth/v1/signup', { headers: { apikey: CLAVE_PUBLICABLE }, data: { email: 'nadie.e2e@prueba.invalid', password: 'ClaveDelIntruso123' } })
  expect(otra.status()).not.toBe(200)
  await page.request.post('/auth/v1/signup', { headers: { apikey: CLAVE_PUBLICABLE }, data: { email: correoDe('dos', area), password: 'ClaveDelIntruso123' } })
  const r = await page.request.post('/auth/v1/token?grant_type=password', { headers: { apikey: CLAVE_PUBLICABLE }, data: { email: correoDe('dos', area), password: 'ClaveDelIntruso123' } })
  expect(r.status()).toBe(400)
})

test('cerrar sesión deja el tablero sin acceso y volver atrás no muestra datos', async ({ page, area }) => {
  await entrar(page, correoDe('uno', area))
  await page.getByRole('button', { name: 'Cerrar sesión' }).click()
  await expect(page.getByRole('heading', { name: 'Ingresá al tablero' })).toBeVisible()
  const guardado = await page.evaluate(() => Object.keys(localStorage).filter(k => k.includes('auth-token')))
  expect(guardado).toEqual([])
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Ingresá al tablero' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Nueva tarea' })).toHaveCount(0)
})
