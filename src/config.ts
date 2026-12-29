// Proyecto de Supabase al que se conecta la pantalla.
// La clave publicable es pública por diseño: la seguridad la pone la base
// (seguridad por fila y funciones que validan quién llama). Nunca va acá una
// clave secreta ni la "service_role".
// Hoy: proyecto de PRUEBA (tablero-paris-prueba). Producción se configura al final.
export const SUPABASE_URL =
  import.meta.env.VITE_SUPABASE_URL || 'https://twzklwjsrlkujjrexgyw.supabase.co'
export const SUPABASE_PUBLISHABLE_KEY =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_4jYfzza4wtfbZRHaR2gU_Q_K0R0kJaP'
export const ENTORNO: 'prueba' | 'produccion' =
  (import.meta.env.VITE_ENTORNO as 'prueba' | 'produccion' | undefined) || 'prueba'
