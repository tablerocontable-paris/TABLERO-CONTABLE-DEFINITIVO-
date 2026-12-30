// Prueba de carga del ingreso: 50 personas entrando con correo y contraseña al mismo tiempo durante 30 segundos
// (el arranque de la mañana), contra el servicio de ingreso de Supabase del entorno local.
import http from 'k6/http'
import { check } from 'k6'
const INGRESO = __ENV.INGRESO ?? 'http://ingreso:9999'
const CORREOS = ['jefe', 'supervisor', 'uno', 'dos', 'externo'].flatMap(r => ['chromium', 'firefox', 'webkit', 'pantallas'].map(a => `${r}.${a}@prueba.invalid`))
export const options = {
  scenarios: { manana: { executor: 'constant-vus', vus: 50, duration: '30s' } },
  thresholds: { http_req_failed: ['rate<0.01'], http_req_duration: ['p(95)<3000'] },
  summaryTrendStats: ['avg', 'med', 'p(95)', 'max'],
}
export default function () {
  const correo = CORREOS[(__VU + __ITER) % CORREOS.length]
  const r = http.post(`${INGRESO}/token?grant_type=password`, JSON.stringify({ email: correo, password: 'Clave-de-prueba-2027' }), { headers: { 'Content-Type': 'application/json' } })
  check(r, { 'entra': (x) => x.status === 200 })
}
