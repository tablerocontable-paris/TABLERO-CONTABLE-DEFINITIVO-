const ZONA = 'America/Argentina/Buenos_Aires'

/** Fecha de hoy en Argentina, como AAAA-MM-DD. */
export function hoyISO(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: ZONA, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
}
function aFecha(iso: string): Date { const [a, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(a!, m! - 1, d!)) }
export function diasEntre(desde: string, hasta: string): number {
  return Math.round((aFecha(hasta).getTime() - aFecha(desde).getTime()) / 86400000)
}
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
export const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
export function fechaLarga(iso: string): string {
  const f = aFecha(iso); return `${DIAS[f.getUTCDay()]} ${f.getUTCDate()} de ${MESES[f.getUTCMonth()]}`
}
export function fechaCorta(iso: string): string {
  const f = aFecha(iso); return `${f.getUTCDate()}/${f.getUTCMonth() + 1}`
}
/** "hoy", "mañana", "vence en 3 días", "venció hace 2 días". */
export function cuandoVence(iso: string, hoy = hoyISO()): string {
  const d = diasEntre(hoy, iso)
  if (d === 0) return 'Vence hoy'
  if (d === 1) return 'Vence mañana'
  if (d === -1) return 'Venció ayer'
  if (d < 0) return `Venció hace ${-d} días`
  if (d <= 6) return `Vence el ${DIAS[aFecha(iso).getUTCDay()]}`
  return `Vence el ${fechaCorta(iso)}`
}
export function fechaHora(ts: string): string {
  return new Intl.DateTimeFormat('es-AR', { timeZone: ZONA, day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(ts))
}
export function duracion(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000)); const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const ss = s % 60
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}` : `${m}:${String(ss).padStart(2, '0')}`
}
export function saludo(): string {
  const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: ZONA, hour: 'numeric', hour12: false }).format(new Date()))
  return h < 13 ? 'Buen día' : h < 20 ? 'Buenas tardes' : 'Buenas noches'
}
/** "diciembre 2026" (mes 1 a 12). */
export function nombreMes(anio: number, mes: number): string { return `${MESES[mes - 1]} ${anio}` }
/** El mes siguiente, con el mismo formato: "enero 2027" después de diciembre 2026. */
export function nombreMesSiguiente(anio: number, mes: number): string { return mes === 12 ? nombreMes(anio + 1, 1) : nombreMes(anio, mes + 1) }
/** Primera letra en mayúscula: "Diciembre 2026". */
export function mayuscula(s: string): string { return s.charAt(0).toUpperCase() + s.slice(1) }
/** "18/1/2027" */
export function fechaConAnio(iso: string): string {
  const f = aFecha(iso); return `${f.getUTCDate()}/${f.getUTCMonth() + 1}/${f.getUTCFullYear()}`
}
