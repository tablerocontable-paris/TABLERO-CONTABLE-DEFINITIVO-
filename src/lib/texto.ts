/** Utilidades de texto y números que usan varias pantallas. Sin dependencias de React: se prueban solas. */

/** Orden alfabético en castellano. Un solo comparador para todo el tablero: `a.localeCompare(b, 'es')` arma uno en cada
 *  comparación y, al ordenar miles de tareas, se nota (3 veces más lento). */
export const ordenEs = new Intl.Collator('es').compare

/** Minúsculas y sin tildes, para buscar: "Conciliación" y "conciliacion" son lo mismo. */
export function normalizar(s: string): string {
  return s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim()
}

/** ¿El texto contiene lo buscado, sin importar mayúsculas ni tildes? Búsqueda vacía = todo. */
export function coincide(texto: string, busca: string): boolean {
  const b = normalizar(busca)
  return !b || normalizar(texto).includes(b)
}

/** Misma clave que usa la base (`privado.clave_nombre`) para saber si dos nombres del catálogo son la misma tarea:
 *  minúsculas, sin tildes en las vocales y con un solo espacio. "Conciliación  bancaria" = "CONCILIACION BANCARIA".
 *  La ñ se respeta (la base no la cambia). */
export function claveNombre(s: string): string {
  return s.trim().replace(/\s+/g, ' ').toLowerCase()
    .replace(/[áàâ]/g, 'a').replace(/[éèê]/g, 'e').replace(/[íìî]/g, 'i').replace(/[óòô]/g, 'o').replace(/[úùûü]/g, 'u')
}

const VOCALES: Record<string, string> = { a: '[aáàä]', e: '[eéèë]', i: '[iíìï]', o: '[oóòö]', u: '[uúùü]', n: '[nñ]' }
/** Expresión regular (para el filtro `imatch` de la base) que encuentra lo buscado con o sin tildes.
 *  Escapa todo lo que no sea letra o número: lo que escribe la persona nunca se interpreta como regla. */
export function patronSinTildes(busca: string): string {
  return [...normalizar(busca)].map(c => VOCALES[c] ?? (/[\p{L}\p{N}]/u.test(c) ? c : c === ' ' ? '\\s+' : `\\${c}`)).join('').replace(/(\\s\+)+/g, '\\s+')
}

/** Importe escrito a mano: "1.234,56", "1234,56", "1234.56", "$ -500", "(1.000,00)".
 *  Devuelve null si está vacío y NaN si no es un número. Con coma, los puntos son de miles;
 *  sin coma, un único punto seguido de 1 o 2 cifras es el decimal (como lo escribe una calculadora). */
export function aImporte(s: string): number | null {
  let x = s.trim().replace(/\$/g, '').replace(/\s/g, '')
  if (!x) return null
  let negativo = false
  if (/^\(.*\)$/.test(x)) { negativo = true; x = x.slice(1, -1) }
  if (x.startsWith('-')) { negativo = !negativo; x = x.slice(1) }
  if (!/^[\d.,]+$/.test(x)) return NaN
  if (x.includes(',')) {
    if ((x.match(/,/g) ?? []).length > 1) return NaN
    const [entero, dec] = x.split(',') as [string, string]
    if (entero.includes('.') && !/^\d{1,3}(\.\d{3})+$/.test(entero)) return NaN
    x = `${entero.replace(/\./g, '')}.${dec}`
  } else if (/^\d+\.\d{1,2}$/.test(x)) {
    // 1234.56 → decimal
  } else if (x.includes('.')) {
    if (!/^\d{1,3}(\.\d{3})+$/.test(x)) return NaN
    x = x.replace(/\./g, '')
  }
  const n = Number(x)
  if (!Number.isFinite(n)) return NaN
  return negativo ? -n : n
}

/** Un campo de fecha manda valores a medio escribir (año 0002, 0020…). Solo se guarda una fecha entera y razonable, o vacío. */
export function fechaParaGuardar(v: string): string | null | undefined {
  if (v === '') return null
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v)
  if (!m) return undefined
  const anio = Number(m[1])
  return anio >= 2000 && anio <= 2100 ? v : undefined
}

/** Desde > hasta: devuelve el texto de error, o null si está bien. */
export function errorRango(desde: string, hasta: string | null | undefined): string | null {
  if (!desde) return 'Poné desde cuándo.'
  if (hasta && hasta < desde) return 'La fecha "hasta" no puede ser anterior a "desde".'
  return null
}

/** Copia al portapapeles. En las PC del trabajo puede estar bloqueado: entonces avisa en vez de mentir. */
export async function copiar(texto: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(texto); return true }
  } catch { /* sigue con el plan B */ }
  try {
    const t = document.createElement('textarea')
    t.value = texto; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.opacity = '0'
    document.body.appendChild(t); t.select()
    const ok = document.execCommand('copy'); t.remove(); return ok
  } catch { return false }
}
