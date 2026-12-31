const P: Record<string, string> = {
  hoy: 'M12 4v1.5M12 18.5V20M4 12h1.5M18.5 12H20M6.3 6.3l1.1 1.1M16.6 16.6l1.1 1.1M6.3 17.7l1.1-1.1M16.6 7.4l1.1-1.1M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0Z',
  tablero: 'M4 5h4v14H4zM10 5h4v9h-4zM16 5h4v6h-4z',
  reporte: 'M4 19.5h16M6.5 16v-4M10.5 16V8M14.5 16v-6M18.5 16V5',
  bajar: 'M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14',
  bandeja: 'M4 13l2-7h12l2 7M4 13v5h16v-5M4 13h4.5l1 2h5l1-2H20',
  pedidos: 'M5 7h14M5 12h9M5 17h6M17 15l2 2 3-4',
  equipo: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM3.5 19c.6-3 2.8-5 5.5-5s4.9 2 5.5 5M16 5.5a3 3 0 0 1 0 5.5M17.5 14c1.6.6 2.6 2.4 3 5',
  mapa: 'M4 6h16v13H4zM4 10h16M9 6v13M14 6v13M8 3v3M16 3v3',
  calendario: 'M4 6h16v14H4zM4 10.5h16M8 3.5v4M16 3.5v4M8 14h2M14 14h2M8 17h2',
  cierre: 'M7 11V8a5 5 0 0 1 10 0v3M5.5 11h13v9h-13zM12 15v2',
  anotador: 'M5 19h4L19 9l-4-4L5 15v4ZM13 7l4 4',
  buscar: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM15.5 15.5 20 20',
  mas: 'M12 5v14M5 12h14',
  play: 'M8 5.5v13l10-6.5-10-6.5Z',
  pausa: 'M8 5h3v14H8zM13 5h3v14h-3z',
  tilde: 'M5 12.5l4.5 4.5L19 7.5',
  cerrar: 'M6 6l12 12M18 6 6 18',
  flecha: 'M9 6l6 6-6 6',
  abajo: 'M6 9l6 6 6-6',
  reloj: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5l3 2',
  carpeta: 'M3.5 7.5V18h17V9.5H11L9 7.5H3.5Z',
  salir: 'M14 7V5H5v14h9v-2M10 12h10M17 9l3 3-3 3',
  ayuda: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM9.7 9.5a2.4 2.4 0 1 1 3.3 2.2c-.6.3-1 .8-1 1.5v.6M12 16.8v.2',
  comentario: 'M5 5h14v10H9l-4 4V5Z',
  esperando: 'M7 4h10M7 20h10M8 4c0 4 8 4 8 8s-8 4-8 8',
  cero: 'M12 20a6 8 0 1 0 0-16 6 8 0 0 0 0 16ZM7.5 17 16.5 7',
  historial: 'M4 12a8 8 0 1 0 2.3-5.6M4 5v4h4M12 8v4l3 2',
  menu: 'M4 7h16M4 12h16M4 17h16',
  alerta: 'M12 4 3 19h18L12 4ZM12 10v4M12 16.8v.2',
  copiar: 'M9 9h10v10H9zM5 15V5h10',
  ojo: 'M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12ZM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  ojoNo: 'M4 4l16 16M10.6 6.1c.5-.1.9-.1 1.4-.1 6 0 9.5 6 9.5 6a17 17 0 0 1-2.7 3.4M6.6 7.6C4 9.3 2.5 12 2.5 12s3.5 6 9.5 6c1.5 0 2.9-.4 4.1-1M9.9 9.9a3 3 0 0 0 4.2 4.2',
  luna: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z',
  sol: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4',
  pantalla: 'M3.5 5h17v11h-17zM9 20h6M12 16v4',
  ordenar: 'M7 4v16M4 7l3-3 3 3M17 20V4M14 17l3 3 3-3',
  plegar: 'M8 7l4-4 4 4M8 17l4 4 4-4',
  desplegar: 'M8 4l4 4 4-4M8 20l4-4 4 4',
  filtro: 'M4 5h16l-6 7.5V19l-4-2v-4.5L4 5Z',
  reabrir: 'M4 12a8 8 0 1 0 2.3-5.6M4 5v4h4',
  revision: 'M9 12.5l2 2 4-4.5M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z',
  persona: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4.5 20c.8-3.6 3.8-6 7.5-6s6.7 2.4 7.5 6',
  puntos: 'M6 12h.01M12 12h.01M18 12h.01',
  teclado: 'M3 7h18v10H3zM7 10.5h.01M10.5 10.5h.01M14 10.5h.01M17.5 10.5h.01M8 14h8',
}
export type NombreIcono = keyof typeof P
export function Icono({ n, t = 18, className }: { n: NombreIcono; t?: number; className?: string }) {
  return (
    <svg className={`icono ${className ?? ''}`} width={t} height={t} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={P[n]} />
    </svg>
  )
}
