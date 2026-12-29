// Antes de publicar en producción (comando de publicación del Worker de producción en Cloudflare):
// la página armada tiene que ser la de producción, no la de prueba.
// Cloudflare usa las mismas variables para armar y para publicar, así que alcanza con mirarlas acá.
import { existsSync, readdirSync, readFileSync } from 'node:fs'

const PRUEBA = 'twzklwjsrlkujjrexgyw'
const { VITE_ENTORNO, VITE_SUPABASE_URL = '' } = process.env

function frenar(motivo) {
  console.error(`✘ No se publica en producción: ${motivo}`)
  process.exit(1)
}

if (VITE_ENTORNO !== 'produccion') frenar('VITE_ENTORNO no es "produccion" en este Worker.')
if (!VITE_SUPABASE_URL || VITE_SUPABASE_URL.includes(PRUEBA)) frenar('VITE_SUPABASE_URL falta o es la de prueba.')
if (!existsSync('dist/index.html')) frenar('no hay página armada (dist/index.html).')

// La página armada tiene que llevar adentro la dirección de producción, no solo la de prueba.
const codigo = readdirSync('dist/assets')
  .filter((f) => f.endsWith('.js'))
  .map((f) => readFileSync(`dist/assets/${f}`, 'utf8'))
  .join('\n')
if (!codigo.includes(VITE_SUPABASE_URL)) frenar('la página armada no apunta a la base de producción.')
console.log('✓ Página de producción, apuntando a', VITE_SUPABASE_URL)
