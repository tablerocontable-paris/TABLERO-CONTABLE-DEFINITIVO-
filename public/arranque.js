// Se carga antes que la aplicación (ver index.html). Sin dependencias.
// Tema antes de pintar (evita el destello blanco en modo oscuro).
(function () {
  var t = localStorage.getItem('tablero.tema') || 'sistema';
  var oscuro = t === 'oscuro' || (t === 'sistema' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.tema = oscuro ? 'oscuro' : 'claro';
})();

// Red de seguridad: si el navegador guardó una versión vieja de la página y sus archivos ya no existen,
// recarga una vez (en vez de quedar en blanco).
addEventListener('error', function (e) {
  var t = e.target;
  if (t && (t.tagName === 'SCRIPT' || t.tagName === 'LINK') && !sessionStorage.getItem('tablero.recargaArchivos')) {
    sessionStorage.setItem('tablero.recargaArchivos', '1');
    location.reload();
  }
}, true);
addEventListener('load', function () { setTimeout(function () { sessionStorage.removeItem('tablero.recargaArchivos'); }, 10000); });
