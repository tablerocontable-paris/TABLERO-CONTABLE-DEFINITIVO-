# Registro de decisiones

Las decisiones de fondo del tablero: qué se decidió, cuándo, por qué y quién. Sirve para no volver a discutir lo ya resuelto y para que quien llegue después entienda el porqué antes de cambiar algo.

- Lo más viejo arriba. Cada decisión tiene número y no se borra: si se cambia, se agrega una nueva que dice "reemplaza a D-xx" y la vieja queda marcada **Reemplazada**.
- Entre comillas van las palabras de vale tal como las escribió (en el canal del tablero o en el chat principal). Sin comillas, lo que se resumió del plan o del trabajo.
- Fuentes: el [plan del tablero](https://claude.ai/artifact/1zcycfQvHWkwkBBd8cthzS) (16 y 17/12/2026, diseño aprobado el 24/12), las conversaciones con vale y los PR de GitHub. Lo que cambió en cada versión está en [CAMBIOS.md](../CAMBIOS.md).

**Cómo agregar una:** copiar el modelo del final, con el número siguiente, en el mismo PR que la pone en práctica.

## Producto y alcance

### D-01 · 16/12/2026 · Hacer el tablero de cero, no arreglar el viejo
- **Decisión:** proyecto nuevo, base nueva y limpia. Del tablero viejo solo se pasan datos (personas y definiciones de tareas); sus casi 60 migraciones no se copian.
- **Por qué:** el viejo se armó a parches, con migraciones que se contradecían, y la misma tarjeta se "reiniciaba" cada mes (de ahí el retrabajo de 509% y los meses en blanco).
- **vale:** "quiero de cero, teniendo en cuenta todos los errores previos, y siendo el modelo definitivo sin errores, para que puedan usarlo en el resto de areas si asi se quiere el día de mañana."

### D-02 · 17/12/2026 · Pensado para toda la empresa desde el primer día
- **Decisión:** las áreas son un dato, no parte del programa. Cada área tiene jefe, supervisores y empleados; una persona puede estar en varias áreas con un rol distinto en cada una. Hoy solo Contabilidad.
- **vale:** "si fuese para toda la empresa, eso tendría que quedar armado desde el día uno".
- **Dónde se ve:** tablas `areas` y `membresias`; [ARQUITECTURA.md](../ARQUITECTURA.md#crecer).

### D-03 · 17/12/2026 · Funciones de equipo de la primera versión
- **Decisión:** comentarios y Bandeja, respaldo en el checklist, instructivo por tarea, ausencias y reemplazos, dependencias, reglas automáticas, vistas guardadas; además pedidos de otras áreas, **historial de cambios imborrable** y tareas desde un mail.
- **vale:** sobre pedidos de otras áreas, historial y tareas desde un mail: "metelo".
- **Nota:** las tareas desde un mail necesitan dominio propio (con costo): quedan diseñadas y apagadas mientras se use la dirección gratis.

### D-04 · 17/12/2026 · Control, traspasos y resumen para el jefe
- **Decisión:** doble firma opcional por tarea (quien preparó no revisa), registro de hallazgos con su tipo, traspaso de cartera (definitivo o temporal), buscador universal, instalable sin permisos de administrador y resumen para el jefe por empresa y global. El jefe da las altas y arma quién depende de quién; cada persona entra con su correo real.
- **Origen:** respuestas de vale del 17/12 a las ideas propuestas (las seis sumadas).

### D-05 · 17/12/2026 · Lo que se descartó
- **Decisión:** no van el papel de trabajo que pasa de mes, el acta de cierre en PDF, la lista de cuentas que deben quedar en cero ni la ruta del ingresante.
- **vale:** respondió "no" a cada una ("5. era no tambien").

### D-06 · 17/12/2026 · Los papeles de trabajo siguen en la carpeta de la red
- **Decisión:** el tablero guarda la **ruta** del papel de trabajo, no copia el archivo.
- **vale:** "tenemos una carpeta compartida en la red, solo se accede desde el trabajo no se puede desde otro lugar si no tenes vpn."

### D-07 · 17/12/2026 · Las claves no se guardan en el tablero
- **Decisión:** el apartado Accesos guarda sitio, usuario, quién lo tiene y quién cambió la clave y cuándo (avisa a los demás), pero nunca la clave. Para las claves, un gestor aparte (Bitwarden gratis, cada uno con su bóveda), si quieren usarlo.
- **vale:** "ok armemoslo, si deciden usarlo (hablando del gestor de contraseñas), lo usan" y "ok asi como decis".

### D-08 · 17/12/2026 · Avisos solo por Outlook
- **Decisión:** los avisos salen por correo (Outlook); no se usa Teams. Hasta que haya un correo propio del tablero (SMTP), quedan en la Bandeja y marcados para correo (`ajustes_correo.activo` apagado).
- **vale:** "solo outlook".

### D-09 · 17/12/2026 · Celular: lo justo para el jefe
- **Decisión:** en celular van primero el anotador rápido y el resumen del jefe; el trabajo diario es en la compu.
- **vale:** "nadie por lo general usa el celular para ver las tareas, mi jefe seguramente si lo haría, porque es algo que te permite anotar o añadir algo cuando estas inspirado pero sin la pc".

### D-10 · 17/12/2026 · Tutorial guiado la primera vez
- **Decisión:** la primera vez, recuadros que resaltan cada botón y oscurecen el resto.
- **vale:** "a todos la primera vez quiero que nos haga como esos recuadros tipo tutorial en cada boton para saber que hace".

### D-11 · 17/12/2026 · 5S y Kaizen como funciones, no como carteles
- **Decisión:** cada S y el Kaizen son algo que el tablero hace (proponer qué sobra, "Ordenar la semana", estándar con versión, mejoras con su antes y después). Lo que no sirva en la práctica, se saca.
- **Origen:** pedido de vale del 17/12 de que las 5S y el Kaizen "aporten" (en el tablero viejo "fue hasta peor").

### D-12 · 24/12/2026 · Diseño aprobado
- **Decisión:** 23 pantallas de compu y 7 de celular aprobadas en Penpot. Blanco y negro; color solo para los estados (con ícono) y un ambiente por empresa (Paris Motor rojo, Paris Autos azul, Paris Cars amarillo, Paris Trac gris, Doral verde, Fideicomiso naranja). Movimiento con resorte de 440 ms al entrar a una pantalla y 260 ms en piezas chicas.
- **Regla desde entonces:** ninguna revisión cambia lo visual aprobado sin pedido de vale.

## Reglas de trabajo

### D-13 · 15/12/2026 · Un mes cerrado no se reabre
- **Decisión:** los períodos cerrados quedan congelados, también para el jefe. Lo que haya que corregir de un mes cerrado va en una tarea anexa del mes abierto (`crear_tarea_anexa`).
- **Origen:** regla de trabajo que dio vale el 15/12 (los ajustes van al siguiente período abierto).

### D-14 · 15 y 17/12/2026 · Vencimientos y fecha de cierre
- **Decisión:** el vencimiento es antes del cierre del período o el día de la declaración jurada, según la terminación del CUIT de cada empresa (calendario oficial). La fecha de cierre de cada empresa la pone el jefe y es estimativa. Un día fijo que cae en fin de semana a fin de mes vence el hábil anterior, nunca en el mes siguiente.
- **vale:** "la fecha de cierre es estimativa, si el reporte a fabrica vence el 25, se cierran el 20/21 por decirte algo".

### D-15 · 28/12/2026 · Lo sin terminar pasa al mes nuevo marcado
- **Decisión:** al cerrar el mes, las tareas sin terminar pasan al mes siguiente con la marca de su mes de origen ("De diciembre"); el mes nuevo arranca limpio (sin comentarios ni checklist del anterior). El cierre automático corre el día 1 a las 00:20.
- **Origen:** el plan dejó las dos opciones dibujadas en la pantalla Cierre; quedó así con el cierre de mes seguro del 28/12 y el cierre automático del día 1, decisión de vale del 29/12 (migración `cierre_automatico_dia_1`).

### D-15b · 28-29/12/2026 · Un solo instructivo por tarea en el catálogo
- **Decisión:** una definición por tipo de tarea; lo que distingue cada caso (empresa, banco, marca) va en la programación. Los nombres se comparan sin mayúsculas, tildes ni espacios de más. El checklist guardado en el catálogo llega también a las tareas abiertas que no tenían.
- **vale:** "una conciliacion es un solo instructivo".

### D-15c · 29/12/2026 · Baja de una persona con aviso y reparto
- **Decisión:** dar de baja avisa al jefe directo y a los jefes del área, y abre un panel para repartir todo lo que tenía a cargo. El historial no se borra.
- **vale:** "si se va una persona, se debe marcar una notificación, que llegue un mail y que mi jefe tenga el panel de una forma intuitiva con las tareas para poder asignarlas entre el resto".

### D-15d · 29/12/2026 · Feriados: solo los nacionales de 2027 por ahora
- **Decisión:** se cargaron los feriados nacionales 2027 (Ley 27.399); los de San Luis y los días turísticos se suman cuando se publiquen o se pidan.
- **vale:** "solo feriados nacionales del 2027".

### D-16 · 24/12/2026 · Peso de las tareas
- **Decisión:** el peso (1, 2, 3 o 5) va en la definición de la tarea y lo fijan el jefe o el supervisor. La prioridad sale del vencimiento y el jefe puede marcar urgente. Carga de trabajo solo para el jefe.

### D-17 · 30/12/2026 · El peso que propone un empleado lo confirma el jefe
- **Decisión:** si un empleado crea una tarea mensual, su peso queda como propuesta hasta que el jefe o su supervisor lo confirman. Reemplaza en parte a D-16 para ese caso.
- **vale:** "Que lo apruebe el jefe".

### D-18 · 30/12/2026 · Administrador y jefe son la misma persona
- **Decisión:** el jefe del área es también administrador: parametriza todo y tiene todos los permisos. "Estado del sistema" queda solo para administradores.
- **vale:** "el administrador y el jefe es lo mismo, va a ser mi jefe el que parametrice todo y tenga todos los permisos".

### D-18b · 31/12/2026 · Cada facturación terminada abre su seguimiento del cobro (**Reemplazada** por D-18c)
- **Decisión:** al terminar con factura una tarea de facturación (definiciones "FACTURACION..." del catálogo), se crea sola la tarea "SEGUIMIENTO COBRO - ..." para la misma persona y empresa, que vence a los 15 días corridos de terminada la factura, o el hábil anterior. En cero (sin factura) no se crea. Con doble firma, nace cuando el revisor aprueba. Un solo seguimiento por factura, aunque se reabra.
- **Por qué:** seguir y rastrear el cobro de todas las facturaciones, no solo la del Fideicomiso.
- **vale:** el 15/12, "empezar a ponerle un vencimiento para que me recuerdes de seguir y rastrear su pago, en todas las facturaciones"; el 31/12, "quiero que automaticamente cuando termino una tarea de facturacion me asigné un vencimiento de 15/20 días como mucho para seguir el pago".
- **Dónde se ve:** `tareas_tipo.seguimiento_cobro_dias`, `tareas.seguimiento_de`, migración `seguimiento_de_cobro_completo`, pruebas en `supabase/tests/18_pruebas_seguimiento_cobro.sql`.

### D-18c · 31/12/2026 · El cobro es un paso opcional del checklist de la facturación (reemplaza a D-18b)
- **Decisión:** no hay tarea aparte. Cada facturación (definiciones "FACTURACION...") lleva al final de su checklist el paso "COBRADO": no frena el terminar ni cuenta en el avance. Al terminarla con factura, ese paso vence a los 15 días corridos (o el hábil anterior). Se tilda aunque la tarea esté terminada y aunque su mes ya esté cerrado: es lo único que se puede cambiar de un mes cerrado (D-13), y queda en el historial. En cero no hay cobro. Los cobros sin tildar se ven en Hoy, en "Cobros por seguir".
- **vale:** "debería ser algo estandar la fecha de 15 días, con un checklist con parametro diferente al checklist comun [...] en facturacion debería ser un check opcional que deja cerrar la tarea pero marcarla cuando se cobra por mas cerrada que esté la tarea."
- **Dónde se ve:** `tareas_pasos.es_cobro` y `vence_el`, `marcar_cobro()`, `cobros_por_seguir()`, migración `cobro_en_el_checklist`, la ficha y Hoy; pruebas en `supabase/tests/18_pruebas_seguimiento_cobro.sql` y `src/pantallas/Ficha.test.tsx`.

## Tecnología y arquitectura

### D-19 · 16-17/12/2026 · Supabase + Cloudflare + GitHub, todo gratis y en cuentas nuevas
- **Decisión:** base y usuarios en Supabase (São Paulo), página estática en Cloudflare, código y pruebas en GitHub; cuentas nuevas del proyecto (correo del tablero, organización `tablerocontable-paris`), traspasables. Nada para instalar en las PC del trabajo. Se descartaron la base propia de Cloudflare (D1: sin usuarios ni permisos por fila) y un servidor propio (necesita mantenimiento).
- **vale:** "tiene que ser todo en cuentas nuevas" y, sobre el dominio, "Gratis por ahora".

### D-20 · 16/12/2026 · La definición de la tarea separada de cada vez que se hace
- **Decisión:** catálogo (`tareas_tipo`, `programaciones`) por un lado y una fila por cada vez que toca hacerla (`tareas`) por el otro. Una tarea nunca se reinicia; un mes pasado se lee tal cual quedó.
- **Por qué:** es la raíz de las fallas del viejo (D-01).

### D-21 · 16/12/2026 · Los permisos viven en la base
- **Decisión:** seguridad por fila de Postgres y funciones de la base para todo cambio. Ocultar algo en la pantalla no alcanza: aunque alguien manipule el navegador, la base no le entrega lo que no le corresponde. Ninguna función ni tabla se puede usar sin ingresar.
- **Dónde se ve:** [docs/API.md](API.md), `supabase/tests/14_pruebas_roles_y_aislamiento.sql`.

### D-22 · 17/12/2026 · Diseñar en páginas web reales
- **Decisión:** después del tope de Figma, el diseño sigue como páginas web (y Penpot de apoyo): lo que se aprueba ya es el código.
- **vale:** "por eso quiero solucionar lo de todo el front hasta estar conforme."

### D-23 · 28/12/2026 · Ingreso con enlace al correo
- **Decisión:** se entra con el correo de la empresa y una contraseña. La primera vez (y si se olvida la contraseña) se entra con un enlace que llega al correo y ahí se crea la contraseña. Solo los correos dados de alta y de los dominios permitidos. No hay usuarios inventados como en el viejo.
- **Por qué:** así nadie puede crear la cuenta de otro con una contraseña propia: la contraseña se pone recién con el correo confirmado (revisión de seguridad del 29/12).

### D-24 · 29/12/2026 · Dos entornos y migraciones solo hacia adelante
- **Decisión:** prueba y producción con bases separadas; prueba se publica sola desde `main`, producción solo desde la rama `produccion`. Una migración unida nunca se edita y solo agrega (no rompe la página publicada). Cada cambio entra por PR con pruebas en verde y se une con squash.
- **Dónde se ve:** [PUBLICAR.md](../PUBLICAR.md), [VERSIONES.md](../VERSIONES.md).

### D-25 · 29/12/2026 · Respaldo nocturno en Google Drive y monitoreo gratis
- **Decisión:** como el plan gratis de Supabase no guarda copias, un script de Google (cuenta del tablero) baja una copia completa todas las noches a las 3. Monitoreo con GitHub y Better Stack (cuenta creada por vale el 30/12), alertas en la Bandeja.
- **Dónde se ve:** [supabase/RESPALDO.md](../supabase/RESPALDO.md), [MANTENIMIENTO.md](../MANTENIMIENTO.md).

### D-26 · 30/12/2026 · Historial imborrable, sellado y visible
- **Decisión:** todo alta, cambio y baja queda en `historial` con quién, cuándo, el antes y el después. Nadie lo puede editar ni borrar (tampoco el administrador). Cada hora se sella con una huella encadenada: si alguien con acceso total lo tocara, la revisión de salud abre una alerta. El jefe y el administrador lo consultan en la pantalla Historial de cambios.
- **Origen:** D-03 ("Historial de cambios ... Nadie lo puede editar ni borrar, tampoco el administrador", plan del 17/12) y el punto 6 de la revisión pedida por vale el 30/12.

### D-27 · 31/12/2026 · Ideas del brainstorming: etapa 1, control y auditoría
- **Decisión:** se suman las ideas del brainstorming de mejoras. Etapa 1: la conciliación se explica partida por partida (las abiertas siguen apareciendo en la misma cuenta los meses siguientes, en rojo pasados 60 días y con aviso al supervisor y asiento sugerido pasados 100; no se copia el papel de trabajo), tolerancia que fija el jefe (por área o por definición; riesgo alto, cero), la firma se cae si cambia un saldo, una partida o el asiento, nivel de riesgo por definición (lo fija el jefe; alto = doble firma y evidencia), evidencia obligatoria, revisión por muestreo nocturna (porcentaje del área; riesgo alto, el doble), hallazgos con tendencia y cinco porqués al tercer hallazgo del mismo tipo.
- **vale:** sobre las ideas, "vamos con todas"; sobre las partidas abiertas, al ver el ejemplo: "perfecto, si me sirve" (así deja de valer para ellas la duda con D-05: no se pasa el papel de trabajo, solo la lista de lo pendiente).
- **Dónde se ve:** pantalla Control, ficha de la tarea, catálogo, Administración; `supabase/tests/19_pruebas_control_y_auditoria.sql`.

### D-28 · 31/12/2026 · Ideas del brainstorming: etapa 2, cierre y 5S/Kaizen medidos
- **Decisión:** duración del cierre por empresa (día hábil en que terminó la última tarea de cierre contra la fecha estimada; a tiempo, en riesgo, atrasado o cerrado; solo el jefe), tareas que vencen días después del cierre, estándar contra real (más del 30 % de diferencia se marca), instructivo con dueño y fecha de revisión (aviso al vencer y al haber un hallazgo), Ordenar la semana con datos (casos siempre en cero, que nadie termina, instructivos que nadie abre; se mantienen por 90 días o se quitan, quitar lo hace el jefe), mejoras atadas a sus tareas con tres meses antes y después, y objetivos del área por trimestre que fija el jefe y calcula el tablero (en todos, menos es mejor).
- **vale:** "vamos con todas"; del perfil: 5S y Kaizen que aporten de verdad, no para la foto.
- **Dónde se ve:** pantalla Mejora continua, catálogo, mejoras, ficha de la tarea; `supabase/tests/20_pruebas_cierre_y_mejora_continua.sql`.

### D-29 · 31/12/2026 · Ideas del brainstorming: etapa 3, equipos y pedidos
- **Decisión:** matriz de polivalencia (aprendiendo, sabe, enseña; sin nivel cargado, haberla terminado en el año cuenta como que sabe) con las tareas que dependen de una sola persona y su próxima ausencia; capacidad contra carga de hoy a fin de mes (días hábiles menos ausencias por las horas semanales que fija el jefe, contra los minutos estándar que faltan), también al reasignar; pedidos con tipo y plazo en días hábiles, responsable por turno rotativo que saltea a quien está ausente, aceptar, rechazar con motivo, duplicado, posponer (el plazo vuelve a correr) y avisos antes y después de vencer.
- **vale:** "vamos con todas".
- **Dónde se ve:** pantallas Polivalencia, Carga de trabajo, Pedidos, Administración y Reasignar en la ficha; `supabase/tests/21_pruebas_equipos_y_pedidos.sql`.

### D-30 · 31/12/2026 · Ideas del brainstorming: etapa 4, posponer y un clic
- **Decisión:** un aviso de la Bandeja se pospone hasta mañana, el lunes, una semana o hasta que la tarea tenga una novedad (comentario, cambio de estado o de responsable); los pospuestos quedan aparte con "Mostrar ahora" y vuelven solos. En la ficha, "Terminar y seguir" (o "A revisión y seguir") termina y abre la próxima tarea propia que vence primero.
- **vale:** "vamos con todas".
- **Dónde se ve:** Bandeja y ficha; `supabase/tests/23_pruebas_posponer_avisos.sql`.

### D-31 · 31/12/2026 · Reportes para dirección
- **Decisión:** pantalla Reportes, solo para el jefe: ocho indicadores medidos con los datos del tablero para un rango de meses (hasta 24): cumplimiento a tiempo, vencimientos impositivos, atrasos, cierre para fábrica, conciliaciones, hallazgos, Kaizen medido y horas del cronómetro. Lo que se exporta (PDF desde la impresión del navegador y Excel armado en el navegador, sin instalar nada) va por empresa y por equipo; el detalle por persona se ve solo en pantalla. No es un acta de cierre (descartada en D-05): es un reporte de gestión. Sin datos de ejemplo: lo que no tiene datos lo dice.
- **vale:** "un apartado de reporte para exportar, con graficos y todo para que mi jefe pueda llevarlo con los dueños"; detalle: "hace lo que sugeris" (equipo y empresa al exportar, personas solo en pantalla); formato: "ambas" (PDF y Excel). A futuro cada área tendrá sus reportes ("los gerentes de venta podrán emitir reportes sobre los leeds"); por ahora solo Contabilidad.
- **Dónde se ve:** pantalla Reportes; `supabase/tests/24_pruebas_reporte_de_gestion.sql`, `src/pantallas/Reportes.test.tsx`.

## Modelo para una decisión nueva

```
### D-NN · DD/MM/AAAA · Título corto
- **Decisión:** qué se decidió.
- **Por qué:** el motivo, en una o dos líneas.
- **vale:** "sus palabras, si las hay" (o **Origen:** dónde se decidió).
- **Dónde se ve:** archivo, pantalla o prueba.
```
