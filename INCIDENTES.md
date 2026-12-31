# Plan ante incidentes

Qué hacer si el tablero no anda. Pensado para seguirlo sin saber programar.
Las alertas llegan a la **Bandeja** del administrador, por **correo de Better Stack** (la página no responde, se revisa cada 3 minutos) y por **correo de GitHub** ("Caído: tablero de ...").

## Antes que nada (5 minutos)

1. **Confirmar.** Abrir el tablero desde el celular con datos móviles (fuera de la red del trabajo). Si ahí anda, el problema es de la red de la oficina: hablar con sistemas.
2. **Medir el alcance.** ¿Le pasa a todos o a una persona? ¿Todo el tablero o una pantalla?
3. **Avisar al equipo** por Outlook, corto: *"El tablero no está funcionando. Anoten lo que hagan en el papel de trabajo y lo cargamos cuando vuelva. Aviso cuando esté resuelto."*
4. **Anotar** la hora en que empezó. Si llegó el aviso de GitHub, las notas van en ese mismo aviso.

**Qué tan urgente es:**
- **Grave:** nadie puede trabajar, o faltan o están mal datos de varias tareas. Atender ya.
- **Media:** una pantalla o una persona no puede trabajar. En el día.
- **Baja:** algo se ve mal pero se puede trabajar. En la semana.

## Qué hacer según lo que pasa

### 1. La página no abre o queda en blanco (a todos)

Casi siempre es una publicación nueva que salió mal. Se vuelve a la anterior:

1. Entrar a dash.cloudflare.com con la cuenta del tablero.
2. Workers & Pages → `tablero-contable-definitivo` (prueba) o `tablero-contable-definitivo-produccion`.
3. Pestaña **Deployments** → en la versión anterior a la última, los tres puntos → **Rollback**. Es inmediato.
4. Recargar el tablero (Ctrl + F5). Avisar en el aviso de GitHub qué versión se volvió atrás, para corregirla antes de publicar de nuevo.

Si el problema está en la base (una función o una regla) y no en la página, o para volver a una versión estable con nombre: [VERSIONES.md](VERSIONES.md#volver-a-una-versión-estable).

Si no hubo publicaciones nuevas: mirar cloudflarestatus.com por si Cloudflare tiene una caída general. Solo queda esperar.

### 2. La página abre pero no carga datos, o dice "No hay conexión"

Es la base (Supabase).

1. Entrar a supabase.com/dashboard con la cuenta del tablero.
2. Si el proyecto dice **Paused**: botón **Restore project** (tarda unos minutos). Pasa si el proyecto estuvo 7 días con poca actividad.
3. Si dice que está activo: mirar status.supabase.com por una caída general (región São Paulo, `sa-east-1`). Solo queda esperar.
4. Si después de restaurar sigue igual: menú Logs → API, y anotar los errores en el aviso para la ayuda técnica.

### 3. Una alerta llegó a la Bandeja

Abrir **Estado del sistema** (menú Área) para ver el detalle.

| Alerta | Qué hacer |
|---|---|
| El respaldo nocturno no corrió | Entrar a script.google.com con la cuenta del tablero → proyecto del respaldo → **Ejecuciones**: ver el error. Si dice que falta la clave o que Supabase respondió 401, la clave secreta cambió: cargar la nueva en Propiedades de la secuencia de comandos. Correr `hacerRespaldo` a mano para confirmar. |
| Hay un mes vencido sin cerrar | El jefe del área entra a **Cierre** y lo cierra a mano. Si da error, anotar el mensaje en el aviso. |
| Falló una tarea automática | Ver en Estado del sistema cuál y el mensaje. Si es abrir o cerrar meses, hacerlo a mano desde **Cierre** y pasar el mensaje a la ayuda técnica. |
| La página pide funciones que la base no tiene | Se publicó la página sin su migración. Volver atrás la página (punto 1) hasta que se aplique la migración que falta. |
| Muchas fallas en la pantalla | Ver en Estado del sistema qué pantalla y desde cuándo. Si empezó con una publicación, volverla atrás (punto 1). |
| El historial de cambios tiene un problema | Es grave: alguien con acceso total a la base cambió o borró historial (o apagó lo que lo protege), o una tabla nueva quedó sin registro. **No tocar nada.** Anotar el detalle de la alerta y pasarlo a la ayuda técnica. Revisar en Supabase → Settings → Team quién tiene acceso y cambiar las claves (punto 6). La ayuda técnica compara con la copia de Drive de antes de la fecha del sello que falla (en la copia están el historial y sus sellos) para saber qué se tocó. Si dice "tablas sin historial", falta un disparador en una migración nueva: se corrige con otra migración. |
| La base se está quedando sin espacio | Pasar el aviso a la ayuda técnica: hay que borrar datos viejos o pasar a un plan pago. No borrar nada a mano. |

Cuando se resuelve, la misma Bandeja avisa "Se resolvió la alerta".

### 4. No llega el correo para ingresar

1. Revisar correo no deseado y la cuarentena de Outlook.
2. El correo de ingreso de Supabase sin correo propio manda muy pocos por hora: esperar una hora y pedirlo de nuevo, una sola vez.
3. Si le pasa a todos: es el filtro del grupo o el límite de envíos. La solución de fondo es el correo propio (SMTP) habilitado por sistemas.

### 5. Hay datos mal o se borró algo

1. **No tocar nada más** de esa tarea hasta entender qué pasó.
2. La base guarda un **historial** imborrable de quién cambió qué y cuándo. Lo ve el jefe o el administrador en menú Área → **Historial de cambios**: filtrar por fecha, persona o tipo, y tocar "Ver tarea" para ir a la tarea. Si fue un error de una persona, se corrige desde la pantalla como cualquier cambio (y la corrección también queda en el historial).
3. Si son muchas tareas o datos que no aparecen: se restaura el respaldo de Drive de la noche anterior. **Ojo:** lo cargado después del respaldo se pierde y hay que volver a cargarlo. Lo hace la ayuda técnica con [supabase/RESPALDO.md](supabase/RESPALDO.md), primero en una base aparte para comparar.

### 6. Una clave o una cuenta pudo quedar expuesta

1. Cambiar la contraseña de la cuenta afectada (Google, GitHub, Cloudflare o Supabase) y revisar que tenga verificación en dos pasos.
2. Si fue la **clave secreta** de Supabase: Supabase → Project Settings → API Keys → crear una nueva y borrar la vieja. Cargar la nueva en el script de respaldo (punto 3). La clave publicable no es secreta: no hace falta cambiarla.
3. Si fue la cuenta de una persona del tablero: darla de baja desde **Bajas** o Administración; deja de poder ingresar.

### 7. Hay que cambiar algo y nada de lo anterior sirve

Pedir ayuda técnica con: qué pasa, desde qué hora, a quiénes, capturas, y lo que muestra Estado del sistema. El historial de cambios del código está en GitHub (Actions y Pull requests).

## Después

- Escribir en el aviso de GitHub (o en una nota): qué pasó, la causa, cuánto duró y qué se hizo. Cerrar el aviso.
- Avisar al equipo que volvió y cargar lo que se anotó en papel.
- Si fue algo que se puede evitar, cargarlo en **Mejoras** del tablero para que no vuelva a pasar.
- Si duró más de 15 minutos, tocó datos o gastó más de la mitad del presupuesto de errores del mes: escribir el **análisis sin culpables** ([docs/ANALISIS_DE_CAIDAS.md](docs/ANALISIS_DE_CAIDAS.md)) con la plantilla de GitHub "Análisis de una caída".

## Dónde está cada cosa

| Pieza | Dónde | Cuenta |
|---|---|---|
| Página | Cloudflare (dash.cloudflare.com) | La del tablero |
| Base y usuarios | Supabase (supabase.com/dashboard), región São Paulo | La del tablero |
| Respaldos | Google Drive, carpeta «Respaldos tablero (privado)» y script.google.com | La del tablero |
| Código, pruebas, monitoreo y avisos | GitHub, organización tablerocontable-paris | La del tablero |
| Monitor externo | Better Stack (betterstack.com) | La del tablero |
| Alertas internas | Tablero → Bandeja y Estado del sistema | Administradores |
