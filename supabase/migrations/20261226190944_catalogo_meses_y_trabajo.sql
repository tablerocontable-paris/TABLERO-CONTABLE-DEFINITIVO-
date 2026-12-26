-- 0002 · Catálogo de tareas, meses, trabajo del mes, vencimientos, accesos e historial.
-- La definición de una tarea (catálogo) y su ejecución de cada mes (tareas) son
-- tablas distintas: cada mes tiene filas propias y nada se reinicia.

create type public.tipo_tarea as enum ('comun', 'conciliacion', 'vencimiento', 'cierre');
create type public.regla_fecha as enum ('dia_fijo', 'dia_habil', 'vencimiento', 'cierre_empresa', 'sin_fecha');
create type public.estado_periodo as enum ('abierto', 'cerrado');
create type public.estado_tarea as enum ('pendiente', 'en_curso', 'esperando', 'en_revision', 'terminada', 'anulada');
create type public.resultado_tarea as enum ('con_movimiento', 'en_cero');
create type public.origen_tarea as enum ('programada', 'suelta', 'pedido', 'anotador', 'pasada_mes_anterior', 'anexa');
create type public.tipo_firma as enum ('preparo', 'reviso');
create type public.tipo_hallazgo as enum ('registracion', 'imputacion', 'clasificacion', 'periodo', 'duplicacion', 'omision');
create type public.canal_pedido as enum ('formulario', 'mail', 'whatsapp', 'llamada', 'en_persona');
create type public.estado_pedido as enum ('recibido', 'en_curso', 'resuelto', 'rechazado');
create type public.estado_mejora as enum ('propuesta', 'en_prueba', 'adoptada', 'descartada');

-- Catálogo (definiciones normalizadas) ------------------------------------------
create table public.tareas_tipo (
  id uuid primary key default gen_random_uuid(),
  area_id uuid not null references public.areas(id),
  nombre text not null check (length(trim(nombre)) > 0),
  tipo public.tipo_tarea not null default 'comun',
  instructivo text,
  minutos_estandar integer check (minutos_estandar > 0),
  peso smallint not null default 1 check (peso in (1, 2, 3, 5)),
  doble_firma boolean not null default false,
  permite_en_cero boolean not null default true,
  ruta_papel text,
  version integer not null default 1,
  activa boolean not null default true,
  creada_el timestamptz not null default now(),
  unique (area_id, nombre)
);
comment on column public.tareas_tipo.peso is 'Puntos de carga (1, 2, 3 o 5). Los fija jefe o supervisor.';
comment on column public.tareas_tipo.permite_en_cero is 'Si la tarea se puede terminar sin movimiento, dejando constancia del motivo.';
comment on column public.tareas_tipo.ruta_papel is 'Ruta del papel de trabajo en la carpeta de red. El tablero no guarda archivos.';

create table public.tareas_tipo_pasos (
  id uuid primary key default gen_random_uuid(),
  tarea_tipo_id uuid not null references public.tareas_tipo(id) on delete cascade,
  orden smallint not null check (orden > 0),
  texto text not null check (length(trim(texto)) > 0),
  es_control boolean not null default false,
  pide_respaldo boolean not null default false,
  unique (tarea_tipo_id, orden)
);

-- Vencimientos fiscales (van antes de programaciones porque estas las usan)
create table public.obligaciones (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id),
  organismo text not null check (length(trim(organismo)) > 0),
  impuesto text not null check (length(trim(impuesto)) > 0),
  activa boolean not null default true,
  unique (empresa_id, organismo, impuesto)
);

create table public.vencimientos (
  id uuid primary key default gen_random_uuid(),
  obligacion_id uuid not null references public.obligaciones(id),
  periodo_fiscal date not null check (extract(day from periodo_fiscal) = 1),
  fecha date not null,
  fuente text,
  confirmado_por uuid references public.personas(id),
  confirmado_el timestamptz,
  unique (obligacion_id, periodo_fiscal)
);
comment on column public.vencimientos.confirmado_por is 'Las fechas automáticas valen recién cuando alguien las confirma.';

create table public.feriados (
  fecha date not null,
  alcance public.alcance_feriado not null,
  nombre text not null,
  primary key (fecha, alcance)
);

create table public.programaciones (
  id uuid primary key default gen_random_uuid(),
  tarea_tipo_id uuid not null references public.tareas_tipo(id),
  empresa_id uuid references public.empresas(id),
  sucursal_id uuid references public.sucursales(id),
  unidad_id uuid references public.unidades(id),
  responsable_id uuid not null references public.personas(id),
  revisor_id uuid references public.personas(id),
  regla public.regla_fecha not null default 'sin_fecha',
  dia smallint check (dia between 1 and 31),
  obligacion_id uuid references public.obligaciones(id),
  dias_antes smallint not null default 0 check (dias_antes between 0 and 60),
  meses smallint[] check (meses is null or meses <@ array[1,2,3,4,5,6,7,8,9,10,11,12]::smallint[]),
  activa boolean not null default true,
  creada_el timestamptz not null default now(),
  check (revisor_id is null or revisor_id <> responsable_id),
  check (regla not in ('dia_fijo', 'dia_habil') or dia is not null),
  check (regla <> 'vencimiento' or obligacion_id is not null),
  check (regla <> 'cierre_empresa' or empresa_id is not null)
);
comment on column public.programaciones.meses is 'Meses en que se genera (vacío = todos). Ej.: {1,4,7,10} trimestral.';
alter table public.traspasos
  add constraint traspasos_programacion_fk foreign key (programacion_id) references public.programaciones(id);

create table public.dependencias (
  tarea_tipo_id uuid not null references public.tareas_tipo(id) on delete cascade,
  depende_de_id uuid not null references public.tareas_tipo(id) on delete cascade,
  primary key (tarea_tipo_id, depende_de_id),
  check (tarea_tipo_id <> depende_de_id)
);

-- Meses y cierres -----------------------------------------------------------------
create table public.periodos (
  id uuid primary key default gen_random_uuid(),
  area_id uuid not null references public.areas(id),
  anio smallint not null check (anio between 2024 and 2100),
  mes smallint not null check (mes between 1 and 12),
  estado public.estado_periodo not null default 'abierto',
  abierto_el timestamptz not null default now(),
  cerrado_el timestamptz,
  cerrado_por uuid references public.personas(id),
  unique (area_id, anio, mes),
  check ((estado = 'cerrado') = (cerrado_el is not null))
);

create table public.cierres_empresa (
  id uuid primary key default gen_random_uuid(),
  periodo_id uuid not null references public.periodos(id),
  empresa_id uuid not null references public.empresas(id),
  fecha_estimada date,
  fecha_real date,
  unique (periodo_id, empresa_id)
);
comment on table public.cierres_empresa is 'Fecha de cierre contable de cada empresa en el mes (la pone el jefe; es estimativa).';

-- Trabajo del mes -----------------------------------------------------------------
create table public.tareas (
  id uuid primary key default gen_random_uuid(),
  periodo_id uuid not null references public.periodos(id),
  area_id uuid not null references public.areas(id),
  tarea_tipo_id uuid references public.tareas_tipo(id),
  programacion_id uuid references public.programaciones(id),
  nombre text not null check (length(trim(nombre)) > 0),
  detalle text,
  tipo public.tipo_tarea not null default 'comun',
  empresa_id uuid references public.empresas(id),
  sucursal_id uuid references public.sucursales(id),
  unidad_id uuid references public.unidades(id),
  responsable_id uuid not null references public.personas(id),
  revisor_id uuid references public.personas(id),
  peso smallint not null default 1 check (peso in (1, 2, 3, 5)),
  urgente boolean not null default false,
  doble_firma boolean not null default false,
  permite_en_cero boolean not null default true,
  ruta_papel text,
  estado public.estado_tarea not null default 'pendiente',
  resultado public.resultado_tarea,
  motivo_en_cero text,
  vence_el date,
  origen public.origen_tarea not null,
  tarea_origen_id uuid references public.tareas(id),
  periodo_origen_id uuid references public.periodos(id),
  esperando_a text,
  esperando_desde timestamptz,
  iniciada_el timestamptz,
  terminada_el timestamptz,
  terminada_por uuid references public.personas(id),
  estado_al_cierre public.estado_tarea,
  creada_por uuid references public.personas(id),
  creada_el timestamptz not null default now(),
  -- Terminar en cero exige dejar constancia del motivo.
  check (resultado is distinct from 'en_cero' or length(trim(coalesce(motivo_en_cero, ''))) >= 5),
  check (resultado is distinct from 'en_cero' or permite_en_cero),
  check ((estado in ('terminada', 'en_revision')) = (resultado is not null)),
  check ((estado = 'esperando') = (esperando_a is not null)),
  -- Una tarea que viene de otro mes siempre dice de qué mes y de qué tarea viene.
  check (origen not in ('pasada_mes_anterior', 'anexa') or tarea_origen_id is not null),
  check ((origen = 'pasada_mes_anterior') = (periodo_origen_id is not null)),
  check (revisor_id is null or revisor_id <> responsable_id)
);
comment on column public.tareas.periodo_origen_id is 'Si la tarea pasó sin terminar desde otro mes: el mes al que pertenece (se muestra "de noviembre 2026").';
comment on column public.tareas.resultado is 'con_movimiento o en_cero (terminada sin movimiento, por ejemplo una facturación por objetivo no cumplido).';
comment on column public.tareas.estado_al_cierre is 'Foto del estado al cerrar el mes. No cambia nunca.';

create unique index tareas_una_por_programacion_y_mes on public.tareas (programacion_id, periodo_id) where origen = 'programada';
create unique index tareas_pasa_una_sola_vez on public.tareas (tarea_origen_id) where origen = 'pasada_mes_anterior';
create index tareas_periodo on public.tareas (periodo_id);
create index tareas_responsable on public.tareas (responsable_id, periodo_id);
create index tareas_revisor on public.tareas (revisor_id) where revisor_id is not null;
create index tareas_area on public.tareas (area_id, periodo_id);

create table public.tareas_pasos (
  id uuid primary key default gen_random_uuid(),
  tarea_id uuid not null references public.tareas(id),
  orden smallint not null check (orden > 0),
  texto text not null,
  es_control boolean not null default false,
  pide_respaldo boolean not null default false,
  hecho boolean not null default false,
  hecho_por uuid references public.personas(id),
  hecho_el timestamptz,
  ruta_respaldo text,
  unique (tarea_id, orden),
  check (hecho = (hecho_el is not null)),
  check (not (hecho and pide_respaldo) or length(trim(coalesce(ruta_respaldo, ''))) > 0)
);

create table public.conciliaciones (
  tarea_id uuid primary key references public.tareas(id),
  saldo_libros numeric(18, 2),
  saldo_otra_fuente numeric(18, 2),
  diferencia numeric(18, 2) generated always as (coalesce(saldo_libros, 0) - coalesce(saldo_otra_fuente, 0)) stored,
  explicacion text,
  actualizada_el timestamptz not null default now()
);

create table public.firmas (
  id uuid primary key default gen_random_uuid(),
  tarea_id uuid not null references public.tareas(id),
  persona_id uuid not null references public.personas(id),
  tipo public.tipo_firma not null,
  firmada_el timestamptz not null default now()
);
create index firmas_tarea on public.firmas (tarea_id);

create table public.hallazgos (
  id uuid primary key default gen_random_uuid(),
  tarea_id uuid not null references public.tareas(id),
  tipo public.tipo_hallazgo not null,
  detalle text not null check (length(trim(detalle)) > 0),
  cargado_por uuid not null references public.personas(id),
  cargado_el timestamptz not null default now(),
  corregido boolean not null default false,
  corregido_por uuid references public.personas(id),
  corregido_el timestamptz,
  check (corregido = (corregido_el is not null))
);
create index hallazgos_tarea on public.hallazgos (tarea_id);

create table public.comentarios (
  id uuid primary key default gen_random_uuid(),
  tarea_id uuid not null references public.tareas(id),
  autor_id uuid not null references public.personas(id),
  texto text not null check (length(trim(texto)) > 0),
  creado_el timestamptz not null default now()
);
create index comentarios_tarea on public.comentarios (tarea_id);

create table public.tiempos (
  id uuid primary key default gen_random_uuid(),
  tarea_id uuid not null references public.tareas(id),
  persona_id uuid not null references public.personas(id),
  inicio timestamptz not null default now(),
  fin timestamptz,
  check (fin is null or fin >= inicio)
);
create unique index tiempos_un_cronometro_por_persona on public.tiempos (persona_id) where fin is null;
create index tiempos_tarea on public.tiempos (tarea_id);

create table public.pedidos (
  id uuid primary key default gen_random_uuid(),
  area_origen_id uuid references public.areas(id),
  externo text,
  area_destino_id uuid not null references public.areas(id),
  canal public.canal_pedido not null default 'formulario',
  pedido_por_id uuid references public.personas(id),
  pedido_por_texto text,
  detalle text not null check (length(trim(detalle)) > 0),
  tarea_id uuid references public.tareas(id),
  estado public.estado_pedido not null default 'recibido',
  creado_por uuid not null references public.personas(id),
  creado_el timestamptz not null default now(),
  check (pedido_por_id is not null or length(trim(coalesce(pedido_por_texto, ''))) > 0)
);

create table public.anotador (
  id uuid primary key default gen_random_uuid(),
  persona_id uuid not null references public.personas(id),
  texto text not null check (length(trim(texto)) > 0),
  tarea_id uuid references public.tareas(id),
  creado_el timestamptz not null default now()
);

create table public.mejoras (
  id uuid primary key default gen_random_uuid(),
  area_id uuid not null references public.areas(id),
  propuesta_por uuid not null references public.personas(id),
  titulo text not null check (length(trim(titulo)) > 0),
  detalle text,
  estado public.estado_mejora not null default 'propuesta',
  creada_el timestamptz not null default now()
);
comment on table public.mejoras is 'Kaizen: propuestas de mejora del área y su seguimiento.';

create table public.vistas_guardadas (
  id uuid primary key default gen_random_uuid(),
  persona_id uuid not null references public.personas(id),
  nombre text not null check (length(trim(nombre)) > 0),
  filtros jsonb not null default '{}'::jsonb,
  unique (persona_id, nombre)
);

-- Accesos sin claves ----------------------------------------------------------------
create table public.accesos (
  id uuid primary key default gen_random_uuid(),
  area_id uuid not null references public.areas(id),
  empresa_id uuid references public.empresas(id),
  sitio text not null check (length(trim(sitio)) > 0),
  direccion text check (direccion ~ '^https://'),
  usuario text,
  activo boolean not null default true
);
comment on table public.accesos is 'Sitio y usuario. Nunca la clave: el tablero no guarda contraseñas.';

create table public.accesos_titulares (
  acceso_id uuid not null references public.accesos(id) on delete cascade,
  persona_id uuid not null references public.personas(id),
  primary key (acceso_id, persona_id)
);

create table public.accesos_cambios (
  id uuid primary key default gen_random_uuid(),
  acceso_id uuid not null references public.accesos(id),
  persona_id uuid not null references public.personas(id),
  cambiado_el timestamptz not null default now()
);
comment on table public.accesos_cambios is 'Quién cambió la clave y cuándo. Avisa a los demás titulares.';

-- Historial y avisos ----------------------------------------------------------------
create table public.historial (
  id bigint generated always as identity primary key,
  cuando timestamptz not null default now(),
  quien_persona_id uuid,
  quien_usuario uuid,
  tabla text not null,
  fila_id text,
  area_id uuid,
  tarea_id uuid,
  accion text not null check (accion in ('alta', 'cambio', 'baja')),
  antes jsonb,
  despues jsonb
);
comment on table public.historial is 'Cada alta, cambio y baja, con el antes y el después. Nadie lo puede editar ni borrar.';
create index historial_tarea on public.historial (tarea_id) where tarea_id is not null;
create index historial_area on public.historial (area_id, cuando);

create table public.avisos (
  id uuid primary key default gen_random_uuid(),
  persona_id uuid not null references public.personas(id),
  motivo text not null,
  tarea_id uuid references public.tareas(id),
  creado_el timestamptz not null default now(),
  leido_el timestamptz,
  enviado_correo_el timestamptz
);
create index avisos_persona on public.avisos (persona_id, leido_el);
