/**
 * Respaldo nocturno del tablero en Google Drive (Google Apps Script).
 *
 * Corre en la cuenta de Google del tablero, todas las noches a las 03:00 de Argentina:
 * pide la copia a la base (función copia_de_respaldo, solo para la clave secreta), la guarda
 * comprimida en una carpeta PRIVADA de Drive y manda a la papelera las de más de 30 días.
 * La copia va directo de Supabase a Drive: nunca pasa por GitHub.
 *
 * Instalación (una sola vez, con la sesión de la cuenta del tablero abierta):
 *  1. script.google.com > Nuevo proyecto > pegar este archivo.
 *  2. Configuración del proyecto > Propiedades de la secuencia de comandos > agregar:
 *       SUPABASE_URL           https://<proyecto>.supabase.co
 *       SUPABASE_CLAVE_SECRETA la clave secreta (Supabase > Project Settings > API Keys).
 *     La clave se carga SOLO ahí: nunca en el código, en un mensaje ni en el repositorio.
 *  3. Elegir la función instalar y tocar Ejecutar. Google pide permiso para Drive y para
 *     conectarse a Supabase: aceptar. Eso programa la copia diaria y hace la primera.
 * Para pasar de prueba a producción alcanza con cambiar las dos propiedades.
 */

const CARPETA = 'Respaldos tablero (privado)';
const DIAS_QUE_SE_GUARDAN = 30;
const ZONA = 'America/Argentina/Buenos_Aires';

function instalar() {
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'hacerRespaldo')
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('hacerRespaldo').timeBased().everyDays(1).atHour(3).inTimezone(ZONA).create();
  hacerRespaldo();
}

function hacerRespaldo() {
  const props = PropertiesService.getScriptProperties();
  const url = (props.getProperty('SUPABASE_URL') || '').replace(/\/+$/, '');
  const clave = props.getProperty('SUPABASE_CLAVE_SECRETA') || '';
  if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url) || !clave) {
    throw new Error('Faltan SUPABASE_URL o SUPABASE_CLAVE_SECRETA en las propiedades del proyecto.');
  }
  const encabezados = { apikey: clave };
  if (!clave.startsWith('sb_')) encabezados.Authorization = 'Bearer ' + clave; // clave service_role vieja (JWT)

  const respuesta = UrlFetchApp.fetch(url + '/rest/v1/rpc/copia_de_respaldo', {
    method: 'post', contentType: 'application/json', payload: '{}', headers: encabezados, muteHttpExceptions: true,
  });
  if (respuesta.getResponseCode() !== 200) {
    throw new Error('Supabase respondió ' + respuesta.getResponseCode() + ': ' + respuesta.getContentText().slice(0, 300));
  }
  const texto = respuesta.getContentText();
  const copia = JSON.parse(texto);
  const tablas = Object.keys(copia.copia || {});
  if (tablas.length < 10 || !copia.copia.tareas || !copia.copia.historial) {
    throw new Error('La copia vino incompleta: ' + tablas.length + ' tablas.');
  }

  const carpeta = carpetaPrivada();
  const fecha = Utilities.formatDate(new Date(), ZONA, 'yyyy-MM-dd');
  const nombre = 'respaldo-tablero-' + fecha + '.json.gz';
  const anteriores = carpeta.getFilesByName(nombre);
  while (anteriores.hasNext()) anteriores.next().setTrashed(true); // si se corre dos veces el mismo día
  const archivo = carpeta.createFile(Utilities.gzip(Utilities.newBlob(texto, 'application/json', nombre.replace(/\.gz$/, '')), nombre));
  archivo.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);

  const limite = new Date(Date.now() - DIAS_QUE_SE_GUARDAN * 24 * 3600 * 1000);
  const todos = carpeta.getFiles();
  while (todos.hasNext()) {
    const f = todos.next();
    if (f.getName().startsWith('respaldo-tablero-') && f.getDateCreated() < limite) f.setTrashed(true);
  }
  const filas = tablas.reduce((n, t) => n + copia.copia[t].length, 0);
  console.log('Copia guardada: ' + nombre + ' · ' + tablas.length + ' tablas · ' + filas + ' filas · ' + archivo.getSize() + ' bytes');
}

function carpetaPrivada() {
  const existentes = DriveApp.getFoldersByName(CARPETA);
  const carpeta = existentes.hasNext() ? existentes.next() : DriveApp.createFolder(CARPETA);
  carpeta.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
  return carpeta;
}
