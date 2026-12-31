import { useCallback, useEffect, useState } from 'react'
import { supabase, textoError } from '../lib/supabase'
import { useAvisos } from '../ui/avisos'
import { useEnvio } from '../lib/envio'
import { aImporte } from '../lib/texto'
import { Icono } from '../ui/Icono'

const pesos = new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** Ajustes de control del área que fija el jefe (Administración): tolerancia de las conciliaciones y revisión por muestreo. */
export function AjustesArea({ areaId }: { areaId: string }) {
  const { avisar } = useAvisos()
  const [tol, setTol] = useState(''); const [muestreo, setMuestreo] = useState('10'); const [leido, setLeido] = useState(false)
  const [enviando, enviar] = useEnvio()
  const cargar = useCallback(async () => {
    const { data, error } = await supabase.from('ajustes_area').select('tolerancia_conciliacion, muestreo_porcentaje').eq('area_id', areaId).maybeSingle()
    if (error) { avisar(textoError(error), 'error'); return }
    const d = data as { tolerancia_conciliacion: number; muestreo_porcentaje: number } | null
    setTol(pesos.format(Number(d?.tolerancia_conciliacion ?? 0))); setMuestreo(String(d?.muestreo_porcentaje ?? 10)); setLeido(true)
  }, [areaId, avisar])
  useEffect(() => { cargar() }, [cargar])
  async function guardar() {
    const t = tol.trim() ? aImporte(tol) : 0
    const m = Number(muestreo)
    if (t === null || Number.isNaN(t) || t < 0) { avisar('La tolerancia va en pesos, desde 0 (por ejemplo 1.000,00).', 'error'); return }
    if (!Number.isInteger(m) || m < 0 || m > 100) { avisar('El porcentaje de la revisión por muestreo va de 0 a 100.', 'error'); return }
    const { error } = await supabase.rpc('guardar_ajustes_area', { p_area: areaId, p_tolerancia: t, p_muestreo: m })
    if (error) { avisar(textoError(error), 'error'); return }
    avisar('Ajustes del área guardados'); cargar()
  }
  if (!leido) return null
  return (
    <section className="bloque" aria-labelledby="ajustes-area">
      <div className="bloque-titulo" id="ajustes-area"><Icono n="ayuda" t={16} />Ajustes de control del área</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
        <label className="campo"><span className="campo-etiqueta">Tolerancia de las conciliaciones (pesos)</span>
          <input className="input" inputMode="decimal" value={tol} onChange={e => setTol(e.target.value)} />
          <span className="texto-3">Lo que las partidas no explican, hasta este monto, termina sin explicación. Cada definición puede tener la suya; las de riesgo alto, cero.</span></label>
        <label className="campo"><span className="campo-etiqueta">Revisión por muestreo (% de las tareas terminadas)</span>
          <input className="input" inputMode="numeric" value={muestreo} onChange={e => setMuestreo(e.target.value.replace(/\D/g, '').slice(0, 3))} />
          <span className="texto-3">Todas las noches el tablero elige al azar ese porcentaje de lo terminado en el día (riesgo alto, el doble) y le avisa a quien revisa. 0 lo apaga.</span></label>
      </div>
      <div className="fila-botones" style={{ justifyContent: 'flex-end' }}><button className="btn btn-primario btn-chico" disabled={enviando} onClick={() => void enviar(guardar)}>Guardar ajustes</button></div>
    </section>
  )
}
