import { useEffect, useRef } from 'react'
import { Ventana } from './Ventana'

/** Atajos de teclado (como GitHub y Linear): "?" muestra la lista; "g" y una letra van a una pantalla. */
export const IR_A: { tecla: string; pantalla: string; texto: string }[] = [
  { tecla: 'h', pantalla: 'hoy', texto: 'Hoy' },
  { tecla: 't', pantalla: 'tablero', texto: 'Tablero' },
  { tecla: 'b', pantalla: 'bandeja', texto: 'Bandeja' },
  { tecla: 'p', pantalla: 'pedidos', texto: 'Pedidos' },
  { tecla: 'a', pantalla: 'anotador', texto: 'Anotador' },
  { tecla: 'c', pantalla: 'calendario', texto: 'Calendario' },
  { tecla: 'm', pantalla: 'mapa', texto: 'Mapa del mes' },
]
export const ATAJOS: { teclas: string[]; texto: string }[] = [
  { teclas: ['?'], texto: 'Ver esta lista' },
  { teclas: ['Ctrl', 'K'], texto: 'Buscar una tarea o una pantalla' },
  { teclas: ['N'], texto: 'Nueva tarea' },
  ...IR_A.map(i => ({ teclas: ['G', i.tecla.toUpperCase()], texto: `Ir a ${i.texto}` })),
  { teclas: ['Alt', '→'], texto: 'Tablero: mover la tarjeta elegida a la columna de la derecha' },
  { teclas: ['Alt', '←'], texto: 'Tablero: mover la tarjeta elegida a la columna de la izquierda' },
  { teclas: ['X'], texto: 'Tablero: elegir la tarjeta para cambiar varias juntas' },
  { teclas: ['Ctrl', 'Enter'], texto: 'Guardar un comentario o un formulario' },
  { teclas: ['Esc'], texto: 'Cerrar la ficha o la ventana abierta' },
]

/** ¿La tecla la está usando un campo de texto o una ventana abierta? Entonces el atajo no corre. */
export function escribiendo(e: KeyboardEvent): boolean {
  const el = e.target as HTMLElement | null
  if (!el) return false
  if (el.isContentEditable) return true
  const tag = el.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  return !!document.querySelector('[aria-modal="true"]')
}

/** Escucha los atajos de una letra (?, n, g + letra). Los de Ctrl o Alt los maneja cada pantalla. */
export function useAtajos({ ayuda, nueva, ir }: { ayuda: () => void; nueva: () => void; ir: (pantalla: string) => void }) {
  const g = useRef(0)
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented || escribiendo(e)) return
      if (e.key === '?') { e.preventDefault(); ayuda(); return }
      const k = e.key.toLowerCase()
      if (Date.now() - g.current < 1200) {
        g.current = 0
        const destino = IR_A.find(i => i.tecla === k)
        if (destino) { e.preventDefault(); ir(destino.pantalla) }
        return
      }
      if (k === 'g') { g.current = Date.now(); return }
      if (k === 'n') { e.preventDefault(); nueva() }
    }
    addEventListener('keydown', f); return () => removeEventListener('keydown', f)
  }, [ayuda, nueva, ir])
}

export function VentanaAtajos({ cerrar }: { cerrar: () => void }) {
  return (
    <Ventana titulo="Atajos de teclado" cerrar={cerrar}>
      <dl className="lista-atajos">
        {ATAJOS.map(a => (
          <div key={a.texto} className="atajo">
            <dt>{a.teclas.map((t, i) => <span key={i}>{i > 0 && <span className="atajo-luego" aria-hidden="true">{a.teclas[0] === 'G' ? ' luego ' : ' + '}</span>}<kbd>{t}</kbd></span>)}</dt>
            <dd>{a.texto}</dd>
          </div>
        ))}
      </dl>
      <p className="texto-3">No corren mientras escribís en un campo. En el celular no hacen falta.</p>
      <div className="fila-botones"><button className="btn btn-primario" onClick={cerrar}>Listo</button></div>
    </Ventana>
  )
}
