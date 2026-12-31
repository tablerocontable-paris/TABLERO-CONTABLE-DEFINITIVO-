// Uso de todos los días: atajos de teclado, mover tarjetas sin mouse, "Deshacer" en vez de "¿Seguro?" y pantallas
// vacías que dicen qué hacer.
import { test, expect } from '../../fixture'
import { correoDe, entrar, irA, leer } from '../../ayudas'

const estadoDe = async (nombre: string) =>
  (await leer<{ estado: string }>(`tareas?nombre=eq.${encodeURIComponent(nombre)}&select=estado`))[0]?.estado

test('atajos de teclado: "?" muestra la lista, N abre tarea nueva y G + letra cambia de pantalla', async ({ page, area }) => {
  await entrar(page, correoDe('uno', area))
  await page.keyboard.press('?')
  const lista = page.getByRole('dialog', { name: 'Atajos de teclado' })
  await expect(lista).toBeVisible()
  await expect(lista.getByText('Ir a Tablero')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(lista).toHaveCount(0)
  await page.keyboard.press('g'); await page.keyboard.press('t')
  await expect(page.getByRole('heading', { level: 1, name: 'Tablero' })).toBeVisible()
  await page.keyboard.press('g'); await page.keyboard.press('b')
  await expect(page.getByRole('heading', { level: 1, name: 'Bandeja' })).toBeVisible()
  await page.keyboard.press('n')
  await expect(page.getByRole('dialog', { name: 'Nueva tarea' })).toBeVisible()
  // Escribiendo en un campo, las letras son letras: no disparan atajos.
  await page.getByRole('dialog', { name: 'Nueva tarea' }).getByRole('button', { name: /Solamente una vez/ }).click()
  await page.getByLabel('Qué hay que hacer').fill('g t ? n')
  await expect(page.getByRole('dialog', { name: 'Atajos de teclado' })).toHaveCount(0)
  await expect(page.getByLabel('Qué hay que hacer')).toHaveValue('g t ? n')
})

test('mover una tarjeta con el teclado o con el botón ⋯, y deshacer desde el aviso', async ({ page, area }) => {
  const nombre = `Mover sin mouse ${area}`
  await entrar(page, correoDe('uno', area))
  await page.keyboard.press('n')
  const v = page.getByRole('dialog', { name: 'Nueva tarea' })
  await v.getByRole('button', { name: /Solamente una vez/ }).click()
  await v.getByLabel('Qué hay que hacer').fill(nombre)
  await v.getByRole('radio', { name: /^1/ }).click()
  await v.getByRole('button', { name: 'Crear tarea' }).click()
  await expect(v).toHaveCount(0)
  await irA(page, 'tablero')
  const pendientes = page.getByRole('region', { name: 'Pendientes' })
  const enCurso = page.getByRole('region', { name: 'En curso' })
  // Alt + flecha derecha: de Pendientes a En curso
  await pendientes.getByRole('button', { name: new RegExp(nombre) }).first().focus()
  await page.keyboard.press('Alt+ArrowRight')
  await expect(enCurso.getByText(nombre)).toBeVisible()
  await expect.poll(() => estadoDe(nombre)).toBe('en_curso')
  // El aviso trae Deshacer: vuelve a Pendientes
  await page.getByRole('button', { name: 'Deshacer' }).click()
  await expect(pendientes.getByText(nombre)).toBeVisible()
  await expect.poll(() => estadoDe(nombre)).toBe('pendiente')
  // Con el botón ⋯ y la lista de columnas
  await page.getByRole('button', { name: `Mover «${nombre}»` }).click()
  await page.getByRole('menu', { name: `Mover «${nombre}» a` }).getByRole('menuitem', { name: 'En curso' }).click()
  await expect(enCurso.getByText(nombre)).toBeVisible()
  await expect.poll(() => estadoDe(nombre)).toBe('en_curso')
})

test('con filtros que esconden todo, el tablero lo dice y deja limpiarlos', async ({ page, area }) => {
  await entrar(page, correoDe('uno', area))
  await irA(page, 'tablero')
  await page.getByLabel('Buscar en el tablero').fill('zzzz-nada-coincide')
  await expect(page.getByText('Ninguna tarea coincide con los filtros.')).toBeVisible()
  await page.locator('.vacio-filtros').getByRole('button', { name: 'Limpiar filtros' }).click()
  await expect(page.getByLabel('Buscar en el tablero')).toHaveValue('')
  await expect(page.getByText('Ninguna tarea coincide con los filtros.')).toHaveCount(0)
})
