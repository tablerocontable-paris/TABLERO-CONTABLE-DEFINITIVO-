// Prueba de carga (k6): 300 personas usando el tablero a la vez contra la API de datos (PostgREST) y la base,
// con la base limitada a lo que da el plan gratis de Supabase (1 CPU compartida, 0,5 GB de memoria).
// Cada persona: arranque (5 lecturas juntas), Hoy, abre 3 fichas con su checklist y comentarios, marca pasos,
// y espera entre 5 y 15 segundos entre acción y acción (como alguien trabajando). Jefe y supervisores leen el área.
import http from 'k6/http'
import { check, sleep, group } from 'k6'
import crypto from 'k6/crypto'
import encoding from 'k6/encoding'
import { SharedArray } from 'k6/data'

const API = __ENV.API ?? 'http://datos:3000'
const SECRETO = __ENV.SECRETO ?? 'e2e-secreto-solo-para-pruebas-locales-0123456789'
const PERSONAS = new SharedArray('personas', () => JSON.parse(open('./usuarios.json')))
const PERIODOS = JSON.parse(open('./periodos.json'))
const VUS = Number(__ENV.VUS ?? 300)
const PAUSA = Number(__ENV.PAUSA ?? 1) // 0 = sin pausas entre acciones (prueba de pico)

export const options = {
  scenarios: {
    dia_de_cierre: { executor: 'ramping-vus', startVUs: 0, gracefulRampDown: '20s',
      stages: [{ duration: '1m', target: VUS }, { duration: Number(__ENV.MINUTOS ?? 3) + 'm', target: VUS }, { duration: '20s', target: 0 }] },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    'http_req_duration{tipo:lectura}': ['p(95)<800'],
    'http_req_duration{tipo:accion}': ['p(95)<800'],
  },
  summaryTrendStats: ['avg', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
}

const b64 = (o) => encoding.b64encode(JSON.stringify(o), 'rawurl')
function jwt(uid) {
  const cuerpo = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: uid, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}`
  return `${cuerpo}.${crypto.hmac('sha256', SECRETO, cuerpo, 'base64rawurl')}`
}
const CAMPOS = 'id,periodo_id,area_id,tarea_tipo_id,programacion_id,nombre,detalle,tipo,empresa_id,responsable_id,revisor_id,peso,urgente,doble_firma,permite_en_cero,ruta_papel,estado,resultado,motivo_en_cero,vence_el,origen,esperando_a,esperando_desde,iniciada_el,terminada_el,creada_el,mes_nombre,de_otro_mes,mes_origen_nombre,mes_trabajo_id,mes_trabajo_nombre,pasos_total,pasos_hechos,minutos'

export default function () {
  const yo = PERSONAS[(__VU - 1) % PERSONAS.length]
  const h = { headers: { Authorization: `Bearer ${jwt(yo.uid)}`, Accept: 'application/json' }, tags: { tipo: 'lectura' } }
  const hoy = new Date().toISOString().slice(0, 10)
  const periodos = PERIODOS.join(',')
  let mias = []
  group('arranque', () => {
    const r = http.batch([
      ['GET', `${API}/personas?select=id,nombre,correo,es_admin,ve_todas_las_areas,membresias!membresias_persona_id_fkey(area_id,rol,jefe_directo_id,areas(id,nombre))&auth_user_id=eq.${yo.uid}&membresias.hasta=is.null`, null, h],
      ['GET', `${API}/empresas?select=id,nombre,color,reporta_a_fabrica&activa=eq.true&order=nombre.asc`, null, h],
      ['GET', `${API}/periodos?select=id,area_id,anio,mes,estado&estado=eq.abierto&order=anio.desc,mes.desc`, null, h],
      ['GET', `${API}/ausencias?select=persona_id,r:personas!ausencias_reemplazo_id_fkey!inner(auth_user_id)&r.auth_user_id=eq.${yo.uid}&desde=lte.${hoy}&hasta=gte.${hoy}`, null, h],
      ['GET', `${API}/traspasos?select=de_id,programacion_id,hasta,r:personas!traspasos_a_id_fkey!inner(auth_user_id)&r.auth_user_id=eq.${yo.uid}&desde=lte.${hoy}`, null, h],
    ])
    check(r, { 'arranque sin errores': (rs) => rs.every(x => x.status === 200) })
  })
  group('hoy', () => {
    const filtro = yo.rol === 'empleado' ? `&or=(responsable_id.in.(${yo.persona}))` : ''
    const r = http.batch([
      ['GET', `${API}/membresias?select=persona_id,rol,jefe_directo_id,personas!membresias_persona_id_fkey(nombre,correo)&area_id=eq.${yo.area}&hasta=is.null`, null, h],
      ['GET', `${API}/tareas_con_mes?select=${CAMPOS}&periodo_id=in.(${periodos})&estado=neq.anulada${filtro}&order=id.asc&limit=1000`, null, h],
      ['GET', `${API}/tiempos?select=id,tarea_id,persona_id,inicio,fin,tareas(nombre)&persona_id=eq.${yo.persona}&fin=is.null`, null, h],
    ])
    check(r, { 'hoy sin errores': (rs) => rs.every(x => x.status === 200) })
    if (r[1].status === 200) mias = JSON.parse(r[1].body).filter(t => t.responsable_id === yo.persona && t.estado !== 'terminada')
  })
  sleep(PAUSA * (3 + Math.random() * 5))
  for (let i = 0; i < 3 && mias.length; i++) {
    const t = mias[Math.floor(Math.random() * mias.length)]
    group('ficha', () => {
      const r = http.batch([
        ['GET', `${API}/tareas_con_mes?select=${CAMPOS}&id=eq.${t.id}`, null, { ...h, tags: { tipo: 'lectura', name: 'ficha' } }],
        ['GET', `${API}/tareas_pasos?select=id,tarea_id,orden,texto,es_control,pide_respaldo,hecho,hecho_el,ruta_respaldo&tarea_id=eq.${t.id}&order=orden.asc`, null, h],
        ['GET', `${API}/comentarios?select=id,tarea_id,autor_id,texto,creado_el,personas(nombre)&tarea_id=eq.${t.id}&order=creado_el.asc`, null, h],
        ['GET', `${API}/hallazgos?select=id,tipo,detalle,cargado_el,corregido&tarea_id=eq.${t.id}&order=cargado_el.asc`, null, h],
      ])
      check(r, { 'ficha sin errores': (rs) => rs.every(x => x.status === 200) })
      const pasos = r[1].status === 200 ? JSON.parse(r[1].body).filter(p => !p.hecho) : []
      if (pasos.length && Math.random() < 0.6) {
        if (t.estado === 'pendiente') http.post(`${API}/rpc/iniciar_tarea`, JSON.stringify({ p_tarea: t.id }), { headers: { ...h.headers, 'Content-Type': 'application/json' }, tags: { tipo: 'accion' } })
        const m = http.post(`${API}/rpc/marcar_paso`, JSON.stringify({ p_paso: pasos[0].id, p_hecho: true }), { headers: { ...h.headers, 'Content-Type': 'application/json' }, tags: { tipo: 'accion' } })
        check(m, { 'marcar paso ok': (x) => x.status === 200 || x.status === 204 })
        t.estado = 'en_curso'
      }
    })
    sleep(PAUSA * (5 + Math.random() * 10))
  }
}
