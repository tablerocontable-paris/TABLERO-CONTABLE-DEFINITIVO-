// Antes de las pruebas: crea las cuentas de ingreso de las personas sembradas (menos la "nueva", que entra por primera vez).
import { correoDe, crearCuenta } from './ayudas'

export const AREAS = ['Chromium', 'Firefox', 'Webkit', 'Pantallas']
export default async function preparar() {
  for (const area of AREAS) {
    for (const rol of ['jefe', 'supervisor', 'uno', 'dos', 'baja', 'externo']) {
      try { await crearCuenta(correoDe(rol, area)) } catch (e) {
        if (!String(e).includes('already') && !String(e).includes('422')) throw e
      }
    }
  }
}
