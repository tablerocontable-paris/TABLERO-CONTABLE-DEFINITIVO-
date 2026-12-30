// Ayudas de las pruebas E2E: cuentas, ingreso, correo y lecturas de control.
import { expect, type Page } from '@playwright/test'
import { createHmac } from 'node:crypto'

export const INGRESO = process.env.E2E_INGRESO ?? 'http://localhost:9999'
export const DATOS = process.env.E2E_DATOS ?? 'http://localhost:3000'
export const CORREO = process.env.E2E_CORREO ?? 'http://localhost:8025'
const SECRETO = process.env.E2E_JWT_SECRETO ?? 'e2e-secreto-solo-para-pruebas-locales-0123456789'
/** Contraseña de las cuentas de prueba (solo existe en la base descartable de E2E). */
export const CLAVE = 'Clave-de-prueba-2027'
export const CLAVE_PUBLICABLE = 'sb_publishable_e2e'

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url')
export function firmarJwt(datos: Record<string, unknown>): string {
  const cuerpo = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(datos)}`
  return `${cuerpo}.${createHmac('sha256', SECRETO).update(cuerpo).digest('base64url')}`
}
export const SERVICIO = firmarJwt({ role: 'service_role', iss: 'supabase', iat: 1700000000, exp: 4100000000 })

/** Correo de una persona sembrada: rol ('jefe', 'supervisor', 'uno', 'dos', 'nuevo', 'baja', 'externo') y área. */
export const correoDe = (rol: string, area: string) => `${rol}.${area.toLowerCase()}@prueba.invalid`

/** Lectura de control con permisos totales (solo para verificar lo que hizo la pantalla). */
export async function leer<T = Record<string, unknown>>(consulta: string): Promise<T[]> {
  const r = await fetch(`${DATOS}/${consulta}`, { headers: { Authorization: `Bearer ${SERVICIO}` } })
  if (!r.ok) throw new Error(`${consulta}: ${r.status} ${await r.text()}`)
  return r.json() as Promise<T[]>
}
export async function rpcServicio(fn: string, args: Record<string, unknown>): Promise<unknown> {
  const r = await fetch(`${DATOS}/rpc/${fn}`, { method: 'POST', headers: { Authorization: `Bearer ${SERVICIO}`, 'Content-Type': 'application/json' }, body: JSON.stringify(args) })
  if (!r.ok) throw new Error(`${fn}: ${r.status} ${await r.text()}`)
  return r.json()
}

/** Crea la cuenta de ingreso de una persona ya dada de alta, con contraseña y el primer ingreso hecho
 *  (como alguien que ya usa el tablero). Pasa por el servicio de ingreso real, con las reglas de la base. */
export async function crearCuenta(correo: string, opciones: { listo?: boolean } = {}): Promise<string> {
  const h = { Authorization: `Bearer ${SERVICIO}`, apikey: SERVICIO, 'Content-Type': 'application/json' }
  // Como en el tablero real: la cuenta nace con el código al correo (sin contraseña). El alta con contraseña
  // por la API está bloqueada por la base, también para el administrador.
  let r = await fetch(`${INGRESO}/otp`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: correo, create_user: true }) })
  if (!r.ok) throw new Error(`alta de ${correo}: ${r.status} ${await r.text()}`)
  const [u] = await leer<{ auth_user_id: string }>(`personas?correo=eq.${encodeURIComponent(correo)}&select=auth_user_id`)
  const id = u?.auth_user_id
  if (!id) throw new Error(`${correo} no quedó vinculado a su persona`)
  r = await fetch(`${INGRESO}/admin/users/${id}`, { method: 'PUT', headers: h, body: JSON.stringify({ email_confirm: true }) })
  if (!r.ok) throw new Error(`confirmar ${correo}: ${r.status} ${await r.text()}`)
  const listo = opciones.listo ?? true
  r = await fetch(`${INGRESO}/admin/users/${id}`, { method: 'PUT', headers: h,
    body: JSON.stringify({ password: CLAVE, user_metadata: listo ? { tiene_clave: true, primer_ingreso_listo: true } : {} }) })
  if (!r.ok) throw new Error(`clave de ${correo}: ${r.status} ${await r.text()}`)
  return id
}

/** Último código de ingreso que le llegó a un correo (Mailpit). */
export async function codigoDelCorreo(correo: string, despuesDe = 0): Promise<string> {
  for (let i = 0; i < 40; i++) {
    const r = await fetch(`${CORREO}/api/v1/search?query=${encodeURIComponent(`to:"${correo}"`)}`)
    const { messages } = await r.json() as { messages: { ID: string; Created: string }[] }
    const nuevo = messages.find(m => Date.parse(m.Created) >= despuesDe)
    if (nuevo) {
      const m = await (await fetch(`${CORREO}/api/v1/message/${nuevo.ID}`)).json() as { HTML: string }
      const codigo = /id="codigo">(\d{6})</.exec(m.HTML)?.[1]
      if (codigo) return codigo
    }
    await new Promise(ok => setTimeout(ok, 250))
  }
  throw new Error(`No llegó el código a ${correo}`)
}
export async function correosRecibidos(correo: string): Promise<number> {
  const r = await fetch(`${CORREO}/api/v1/search?query=${encodeURIComponent(`to:"${correo}"`)}`)
  return ((await r.json()) as { messages: unknown[] }).messages.length
}

/** Abre el tablero sin la presentación del logo (se ve una vez por sesión del navegador). */
export async function abrir(page: Page, ruta = '/', opciones: { tutorial?: boolean } = {}) {
  await page.addInitScript((tutorial) => {
    sessionStorage.setItem('tablero.introVista', '1')
    if (!tutorial) localStorage.setItem('tablero.tutorialVisto', '1')
  }, opciones.tutorial ?? false)
  await page.goto(ruta)
}

/** Ingreso con correo y contraseña, como todos los días. */
export async function entrar(page: Page, correo: string, clave = CLAVE) {
  await abrir(page)
  await page.getByLabel('Correo').fill(correo)
  await page.locator('input[autocomplete="current-password"]').fill(clave)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Nueva tarea' })).toBeVisible({ timeout: 20000 })
}

/** Va a una pantalla por su ruta (#/tablero, #/cierre...). */
export async function irA(page: Page, pantalla: string) {
  await page.evaluate(p => { location.hash = `#/${p}` }, pantalla)
}
