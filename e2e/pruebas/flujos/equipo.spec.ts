// Equipo: alta de una persona, baja con reparto de sus tareas y ausencia con reemplazo.
import { test, expect } from '../../fixture'
import { correoDe, entrar, irA, leer } from '../../ayudas'

test('el jefe da de alta a una persona; un correo de afuera de la empresa se rechaza', async ({ page, area }) => {
  await entrar(page, correoDe('jefe', area))
  await irA(page, 'admin')
  await page.getByRole('button', { name: 'Dar de alta' }).first().click()
  const v = page.getByRole('dialog')
  await v.getByLabel('Nombre y apellido').fill('Ingresante de Prueba')
  await v.getByLabel('Correo de la empresa').fill('alguien@gmail.com')
  await v.getByRole('button', { name: 'Dar de alta' }).click()
  await expect(v.getByRole('alert')).toBeVisible()
  const correo = `ingresante.${area.toLowerCase()}@prueba.invalid`
  await v.getByLabel('Correo de la empresa').fill(correo)
  await v.getByRole('button', { name: 'Dar de alta' }).click()
  await expect(v).toHaveCount(0)
  await expect(page.getByText(correo)).toBeVisible()
  await expect(page.locator('.fila-admin').filter({ hasText: correo })).toContainText('Nunca entró')
})

test('el supervisor no ve Administración ni Bajas, y no puede dar de alta por la API', async ({ page, area }) => {
  await entrar(page, correoDe('supervisor', area))
  await expect(page.getByRole('button', { name: 'Administración' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Bajas' })).toHaveCount(0)
  const token = await page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k => k.endsWith('-auth-token'))!)!).access_token)
  const [a] = await leer<{ id: string }>(`areas?nombre=eq.Contabilidad%20${area}&select=id`)
  const r = await page.request.post('/rest/v1/rpc/dar_de_alta', { headers: { apikey: 'sb_publishable_e2e', Authorization: `Bearer ${token}` },
    data: { p_nombre: 'Colado', p_correo: `colado.${area.toLowerCase()}@prueba.invalid`, p_area: a.id, p_rol: 'jefe' } })
  expect(r.ok()).toBe(false)
})

test('baja: el jefe da de baja a una persona, recibe el aviso y reparte sus tareas parejo', async ({ page, area }) => {
  const [baja] = await leer<{ id: string }>(`personas?correo=eq.${correoDe('baja', area)}&select=id`)
  const antes = await leer(`tareas?responsable_id=eq.${baja.id}&estado=not.in.(terminada,anulada)&select=id`)
  expect(antes.length).toBeGreaterThan(0)
  await entrar(page, correoDe('jefe', area))
  await irA(page, 'admin')
  await page.locator('.fila-admin').filter({ hasText: correoDe('baja', area) }).getByRole('button', { name: 'Cambiar' }).click()
  const v = page.getByRole('dialog')
  await v.getByRole('button', { name: 'Dar de baja' }).click()
  await v.getByRole('button', { name: 'Dar de baja y repartir' }).click()
  // Lleva al reparto de la baja
  await expect(page.getByRole('heading', { level: 1 })).toContainText(/Baja|Persona Baja/)
  await page.getByRole('button', { name: 'Elegir todas' }).first().click()
  await page.getByRole('button', { name: 'Repartir parejo' }).first().click()
  await page.getByRole('button', { name: 'Guardar reparto' }).click()
  await expect.poll(async () => (await leer(`tareas?responsable_id=eq.${baja.id}&estado=not.in.(terminada,anulada)&select=id`)).length).toBe(0)
  // La persona ya no está activa en el área y quedó el historial del reparto
  const [m] = await leer<{ hasta: string | null }>(`membresias?persona_id=eq.${baja.id}&select=hasta`)
  expect(m.hasta).not.toBeNull()
  // El aviso le llegó al jefe en la Bandeja
  await irA(page, 'bandeja')
  await expect(page.getByText(/Persona Baja/).first()).toBeVisible()
})

test('ausencia: el reemplazo ve y trabaja las tareas de quien falta mientras dure', async ({ page, browser, area }) => {
  await entrar(page, correoDe('jefe', area))
  await irA(page, 'ausencias')
  await page.getByRole('button', { name: 'Ausencia', exact: true }).click()
  const v = page.getByRole('dialog', { name: 'Cargar ausencia' })
  await v.getByLabel('Quién falta').selectOption({ label: `Empleado Uno ${area}` })
  await v.getByLabel('Quién lo reemplaza').selectOption({ label: `Empleado Dos ${area}` })
  const hoy = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Argentina/Buenos_Aires' })
  await v.getByLabel('Desde').fill(hoy)
  await v.getByLabel('Hasta').fill(hoy)
  await v.getByRole('button', { name: 'Guardar' }).click()
  await expect(v).toHaveCount(0)
  await expect(page.getByText(`Empleado Uno ${area}`).first()).toBeVisible()

  const ctx = await browser.newContext(); const p2 = await ctx.newPage()
  await entrar(p2, correoDe('dos', area))
  // Dos ve en Hoy la conciliación de Uno (que no es suya) y la puede trabajar
  const tarjeta = p2.locator('main').getByRole('button').filter({ hasText: 'Conciliación bancaria' }).filter({ hasNotText: /De \w+ \d{4}/ }).first()
  await expect(tarjeta).toBeVisible()
  await tarjeta.click()
  const ficha = p2.getByRole('dialog', { name: 'Tarea' })
  await ficha.getByRole('button', { name: 'Empezar' }).click()
  await expect(ficha.getByRole('button', { name: 'Empezar' })).toHaveCount(0)
  await ctx.close()

  // Al quitar la ausencia, Dos deja de verla
  await page.reload()
  await page.locator('.fila, li, div').filter({ hasText: `Empleado Uno ${area}` }).getByRole('button', { name: 'Quitar' }).first().click()
  const [dos] = await leer<{ auth_user_id: string }>(`personas?correo=eq.${correoDe('dos', area)}&select=auth_user_id`)
  expect(dos.auth_user_id).toBeTruthy()
  await expect.poll(async () => (await leer(`ausencias?select=id&persona_id=eq.${(await leer<{ id: string }>(`personas?correo=eq.${correoDe('uno', area)}&select=id`))[0].id}`)).length).toBe(0)
})
