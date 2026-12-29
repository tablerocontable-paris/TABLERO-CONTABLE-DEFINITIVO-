-- Vencimientos impositivos tomados del calendario oficial (29/12/2026).
--
-- Antes: las tareas impositivas (ej. ASIENTO IVA) tenían un "día 20 fijo" y, si caía en fin de
-- semana, se corría al lunes. Ahora la fecha sale del calendario oficial de cada organismo, por
-- terminación de CUIT, que siempre es día hábil.
--
-- 1. calendario_fiscal: fecha oficial por organismo, impuesto, período y terminación de CUIT.
--    Se carga una vez por año y se corrige cuando el organismo publica un cambio, con
--    public.cargar_fecha_oficial (jefe o administrador). Un fin de semana se rechaza.
-- 2. Cada empresa tiene sus obligaciones (IVA, F.931, Convenio, etc.). Con el CUIT de la empresa,
--    el calendario completa solo los vencimientos de cada obligación, ya confirmados (la fuente
--    queda guardada). Si cambia una fecha, cambia el vencimiento y se recalculan las tareas abiertas.
-- 3. tareas_tipo.vence_con_*: la definición dice a qué impuesto va atada (ASIENTO IVA → IVA). Toda
--    programación de esa tarea con empresa queda con regla 'vencimiento' y la obligación de su
--    empresa, también las que se creen después.
-- 4. calcular_vence: si el mes todavía no tiene fecha oficial cargada, la tarea usa su día de
--    antes (regla de respaldo), así nunca queda sin fecha por un dato que falta.

-- 1. Calendario -------------------------------------------------------------------------------
create table public.calendario_fiscal (
  id uuid primary key default gen_random_uuid(),
  organismo text not null check (length(trim(organismo)) > 0),
  impuesto text not null check (length(trim(impuesto)) > 0),
  periodo date not null check (extract(day from periodo) = 1),
  terminacion smallint not null check (terminacion between 0 and 9),
  fecha date not null check (extract(isodow from fecha) < 6),
  fuente text not null check (length(trim(fuente)) > 0),
  consultado_el date not null default current_date,
  unique (organismo, impuesto, periodo, terminacion)
);
comment on table public.calendario_fiscal is 'Fechas oficiales de vencimiento por terminación de CUIT. Un organismo nunca fija un vencimiento en fin de semana: la tabla lo rechaza.';
comment on column public.calendario_fiscal.periodo is 'Mes al que corresponde la obligación (IVA de diciembre = diciembre). Ganancias anticipo: mes de pago. Ganancias DDJJ: mes de cierre del ejercicio.';

alter table public.calendario_fiscal enable row level security;
create policy ver on public.calendario_fiscal for select to authenticated using (privado.persona_actual() is not null);
create policy admin_escribe on public.calendario_fiscal for all to authenticated using (privado.es_admin()) with check (privado.es_admin());
create trigger historial after insert or update or delete on public.calendario_fiscal
  for each row execute function privado.registrar_historial();

-- 2. Obligaciones: meses que aplican (Ganancias depende del cierre de cada empresa) ------------
alter table public.obligaciones
  add column periodos smallint[] check (periodos is null or periodos <@ array[1,2,3,4,5,6,7,8,9,10,11,12]::smallint[]);
comment on column public.obligaciones.periodos is 'Meses del período que aplican a esta empresa (vacío = todos). Ej.: Ganancias DDJJ solo el mes de cierre.';

create or replace function privado.terminacion_cuit(p_cuit text) returns smallint
language sql immutable set search_path = '' as $$
  select nullif(right(regexp_replace(coalesce(p_cuit, ''), '\D', '', 'g'), 1), '')::smallint
$$;

-- Completa o corrige los vencimientos desde el calendario. Solo toca lo que cambió.
create or replace function privado.sincronizar_vencimientos() returns integer
language plpgsql security definer set search_path = '' as $$
declare v_n integer;
begin
  insert into public.vencimientos (obligacion_id, periodo_fiscal, fecha, fuente, confirmado_el)
  select o.id, c.periodo, c.fecha, c.fuente, now()
  from public.obligaciones o
  join public.empresas e on e.id = o.empresa_id and e.activa
  join public.calendario_fiscal c on c.organismo = o.organismo and c.impuesto = o.impuesto
       and c.terminacion = privado.terminacion_cuit(e.cuit)
  where o.activa and (o.periodos is null or extract(month from c.periodo)::smallint = any (o.periodos))
  on conflict (obligacion_id, periodo_fiscal) do update
    set fecha = excluded.fecha, fuente = excluded.fuente,
        confirmado_el = coalesce(public.vencimientos.confirmado_el, excluded.confirmado_el)
    where public.vencimientos.fecha is distinct from excluded.fecha
       or public.vencimientos.fuente is distinct from excluded.fuente
       or public.vencimientos.confirmado_el is null;
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke all on function privado.sincronizar_vencimientos() from public, anon, authenticated;

create or replace function privado.sincronizar_vencimientos_disparador() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform privado.sincronizar_vencimientos();
  return null;
end $$;
create trigger sincronizar_vencimientos after insert or update on public.calendario_fiscal
  for each statement execute function privado.sincronizar_vencimientos_disparador();
create trigger sincronizar_vencimientos after insert or update of cuit, activa on public.empresas
  for each statement execute function privado.sincronizar_vencimientos_disparador();
create trigger sincronizar_vencimientos after insert or update of organismo, impuesto, periodos, activa, empresa_id on public.obligaciones
  for each statement execute function privado.sincronizar_vencimientos_disparador();

-- Si se borra una fecha del calendario, se borra el vencimiento que salió de ella (no los cargados a mano).
create or replace function privado.borrar_vencimiento_de_calendario() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.vencimientos v
  using public.obligaciones o, public.empresas e
  where o.id = v.obligacion_id and e.id = o.empresa_id
    and o.organismo = old.organismo and o.impuesto = old.impuesto
    and privado.terminacion_cuit(e.cuit) = old.terminacion
    and v.periodo_fiscal = old.periodo and v.fuente = old.fuente and v.confirmado_por is null;
  return old;
end $$;
create trigger borrar_vencimiento after delete on public.calendario_fiscal
  for each row execute function privado.borrar_vencimiento_de_calendario();

-- Al borrar un vencimiento también se recalculan las tareas abiertas (vuelven a la regla de respaldo).
create or replace function privado.recalcular_por_vencimiento() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_obligacion uuid := coalesce(new.obligacion_id, old.obligacion_id);
begin
  update public.tareas ta set vence_el = privado.calcular_vence(ta.programacion_id, ta.periodo_id)
  from public.programaciones pr, public.periodos pe
  where pr.id = ta.programacion_id and pr.regla = 'vencimiento' and pr.obligacion_id = v_obligacion
    and pe.id = ta.periodo_id and pe.estado = 'abierto' and ta.origen = 'programada'
    and ta.estado not in ('terminada', 'anulada')
    and ta.vence_el is distinct from privado.calcular_vence(ta.programacion_id, ta.periodo_id);
  return null;
end $$;
drop trigger recalcular_por_vencimiento on public.vencimientos;
create trigger recalcular_por_vencimiento after insert or update of fecha, confirmado_el or delete on public.vencimientos
  for each row execute function privado.recalcular_por_vencimiento();

-- Cargar o corregir una fecha oficial (jefe o administrador). Devuelve cuántas terminaciones cargó.
create or replace function public.cargar_fecha_oficial(p_organismo text, p_impuesto text, p_periodo date,
  p_terminaciones smallint[], p_fecha date, p_fuente text) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_n integer;
begin
  if not (privado.es_admin() or exists (select 1 from public.areas a where privado.es_jefe_de(a.id))) then
    raise exception 'Las fechas oficiales las carga un jefe o el administrador.' using errcode = '42501';
  end if;
  if p_terminaciones is null or cardinality(p_terminaciones) = 0
     or not (p_terminaciones <@ array[0,1,2,3,4,5,6,7,8,9]::smallint[]) then
    raise exception 'Indicá las terminaciones de CUIT (0 a 9).' using errcode = '22023';
  end if;
  if p_fecha is null or extract(isodow from p_fecha) > 5 then
    raise exception 'Un vencimiento oficial nunca cae sábado ni domingo: revisá la fecha.' using errcode = '22023';
  end if;
  if coalesce(trim(p_fuente), '') = '' then
    raise exception 'Indicá de dónde sale la fecha (norma o página del organismo).' using errcode = '22023';
  end if;
  insert into public.calendario_fiscal (organismo, impuesto, periodo, terminacion, fecha, fuente)
  select trim(p_organismo), trim(p_impuesto), date_trunc('month', p_periodo)::date, t, p_fecha, trim(p_fuente)
  from unnest(p_terminaciones) t
  on conflict (organismo, impuesto, periodo, terminacion) do update
    set fecha = excluded.fecha, fuente = excluded.fuente, consultado_el = current_date;
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke all on function public.cargar_fecha_oficial(text, text, date, smallint[], date, text) from public, anon;
grant execute on function public.cargar_fecha_oficial(text, text, date, smallint[], date, text) to authenticated;

-- 3. Definiciones atadas a un impuesto ---------------------------------------------------------
alter table public.tareas_tipo
  add column vence_con_organismo text,
  add column vence_con_impuesto text,
  add constraint tareas_tipo_vence_con check ((vence_con_organismo is null) = (vence_con_impuesto is null));
comment on column public.tareas_tipo.vence_con_impuesto is 'Impuesto al que va atada la tarea: su vencimiento sale del calendario oficial de la empresa.';

-- Ata la programación a la obligación de su empresa. Solo cambia las de día fijo o sin fecha:
-- una regla elegida a propósito (día hábil, cierre de empresa) no se toca. El día queda de respaldo.
create or replace function privado.atar_programacion_a_vencimiento() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_obligacion uuid;
begin
  if new.empresa_id is null or new.regla not in ('dia_fijo', 'sin_fecha') then return new; end if;
  select o.id into v_obligacion
  from public.tareas_tipo tt
  join public.obligaciones o on o.empresa_id = new.empresa_id and o.activa
       and o.organismo = tt.vence_con_organismo and o.impuesto = tt.vence_con_impuesto
  where tt.id = new.tarea_tipo_id;
  if v_obligacion is not null then
    new.regla := 'vencimiento';
    new.obligacion_id := v_obligacion;
  end if;
  return new;
end $$;
create trigger atar_a_vencimiento before insert or update of tarea_tipo_id, empresa_id, regla, dia on public.programaciones
  for each row execute function privado.atar_programacion_a_vencimiento();

-- Cuando una definición o una obligación cambia, se atan las programaciones que correspondan.
create or replace function privado.atar_programaciones_existentes() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.programaciones pr set regla = pr.regla
  where pr.activa and pr.empresa_id is not null and pr.regla in ('dia_fijo', 'sin_fecha')
    and exists (select 1 from public.tareas_tipo tt
                join public.obligaciones o on o.empresa_id = pr.empresa_id and o.activa
                     and o.organismo = tt.vence_con_organismo and o.impuesto = tt.vence_con_impuesto
                where tt.id = pr.tarea_tipo_id);
  return null;
end $$;
create trigger atar_programaciones after insert or update of vence_con_organismo, vence_con_impuesto on public.tareas_tipo
  for each statement execute function privado.atar_programaciones_existentes();
create trigger atar_programaciones after insert or update of organismo, impuesto, activa, empresa_id on public.obligaciones
  for each statement execute function privado.atar_programaciones_existentes();

-- 4. Fecha de una programación: el vencimiento oficial y, si falta, el día de respaldo ---------
create or replace function privado.calcular_vence(p_programacion uuid, p_periodo uuid) returns date
language plpgsql stable security definer set search_path = '' as $$
declare
  pr public.programaciones; pe public.periodos;
  v_alcance public.alcance_feriado; v_base date; v_ultimo int;
begin
  select * into pr from public.programaciones where id = p_programacion;
  select * into pe from public.periodos where id = p_periodo;
  select coalesce((select s.alcance_feriados from public.sucursales s where s.id = pr.sucursal_id), 'san_luis')
    into v_alcance;
  v_ultimo := extract(day from (make_date(pe.anio, pe.mes, 1) + interval '1 month - 1 day'));
  case pr.regla
    when 'dia_fijo' then
      return privado.habil_siguiente(make_date(pe.anio, pe.mes, least(pr.dia, v_ultimo)), v_alcance);
    when 'dia_habil' then
      return privado.n_dia_habil(pe.anio, pe.mes, pr.dia, v_alcance);
    when 'vencimiento' then
      select v.fecha into v_base from public.vencimientos v
      where v.obligacion_id = pr.obligacion_id and v.confirmado_el is not null
        and date_trunc('month', v.fecha) = make_date(pe.anio, pe.mes, 1)
      order by v.fecha limit 1;
      if v_base is null and pr.dia is not null then
        return privado.habil_siguiente(make_date(pe.anio, pe.mes, least(pr.dia, v_ultimo)), v_alcance);
      end if;
    when 'cierre_empresa' then
      select c.fecha_estimada into v_base from public.cierres_empresa c
      where c.periodo_id = pe.id and c.empresa_id = pr.empresa_id;
    else
      return null;
  end case;
  if v_base is null then return null; end if;
  return privado.habil_anterior(v_base - pr.dias_antes, v_alcance);
end $$;

-- Vista para la pantalla: de dónde sale el vencimiento de cada tarea del mes.
create or replace view public.tareas_origen_vencimiento with (security_invoker = true) as
select ta.id as tarea_id, o.organismo, o.impuesto, v.periodo_fiscal, v.fecha as vencimiento_oficial, v.fuente
from public.tareas ta
join public.programaciones pr on pr.id = ta.programacion_id and pr.regla = 'vencimiento'
join public.obligaciones o on o.id = pr.obligacion_id
join public.periodos pe on pe.id = ta.periodo_id
left join lateral (
  select v.* from public.vencimientos v
  where v.obligacion_id = o.id and v.confirmado_el is not null
    and date_trunc('month', v.fecha) = make_date(pe.anio, pe.mes, 1)
  order by v.fecha limit 1) v on true;
revoke all on public.tareas_origen_vencimiento from anon, authenticated;
grant select on public.tareas_origen_vencimiento to authenticated;

revoke all on public.calendario_fiscal from anon, authenticated;
grant select on public.calendario_fiscal to authenticated;
revoke all on all functions in schema privado from public, anon;

-- 5. Calendario 2027 (fuentes oficiales, consultadas el 29/12/2026) ----------------------------
-- ARCA: agenda de vencimientos oficial. Comisión Arbitral: RG CA 20/2025 y 14/2026.
-- San Luis: Ley VIII-0254-2026 art. 27 (anticipos 1 a 12 de 2027). Los anticipos 11 y 12 de 2026
-- de San Luis (vencen en enero y febrero de 2027) quedan pendientes: esas tareas usan su día de respaldo.
with org(k, nombre) as (values ('A','ARCA'), ('C','Comisión Arbitral'), ('S','DPIP San Luis')),
imp(k, nombre) as (values
  ('i0','IVA'),
  ('i1','F.931'),
  ('i2','Ganancias anticipo'),
  ('i3','Ganancias DDJJ presentación'),
  ('i4','Ganancias DDJJ pago'),
  ('i5','Convenio Multilateral'),
  ('i6','Ingresos Brutos San Luis')),
fte(k, texto) as (values
  ('f0','ARCA, Agenda de Vencimientos (seti.afip.gob.ar/av), info al 28/12/2026 (IVA RG 715 y Libro IVA Digital)'),
  ('f1','ARCA, Agenda de Vencimientos (seti.afip.gob.ar/av), info al 28/12/2026 (SIPA RG 3834)'),
  ('f2','ARCA, Agenda de Vencimientos (seti.afip.gob.ar/av), info al 28/12/2026 (anticipos sociedades RG 5211; período = mes de pago)'),
  ('f3','ARCA, Agenda de Vencimientos (seti.afip.gob.ar/av), info al 28/12/2026 (F.713 RG 4626; período = mes de cierre)'),
  ('f4','Comisión Arbitral, RG CA 20/2025 (anticipo 12/2026)'),
  ('f5','Comisión Arbitral, RG CA 14/2026 (SIFERE 2027)'),
  ('f6','San Luis, Ley VIII-0254-2026 (Impositiva 2027) art. 27 (anticipo 1)'),
  ('f7','San Luis, Ley VIII-0254-2026 (Impositiva 2027) art. 27 (anticipo 2)'),
  ('f8','San Luis, Ley VIII-0254-2026 (Impositiva 2027) art. 27 (anticipo 3)'),
  ('f9','San Luis, Ley VIII-0254-2026 (Impositiva 2027) art. 27 (anticipo 4)'),
  ('f10','San Luis, Ley VIII-0254-2026 (Impositiva 2027) art. 27 (anticipo 5)'),
  ('f11','San Luis, Ley VIII-0254-2026 (Impositiva 2027) art. 27 (anticipo 6)'),
  ('f12','San Luis, Ley VIII-0254-2026 (Impositiva 2027) art. 27 (anticipo 7)'),
  ('f13','San Luis, Ley VIII-0254-2026 (Impositiva 2027) art. 27 (anticipo 8)'),
  ('f14','San Luis, Ley VIII-0254-2026 (Impositiva 2027) art. 27 (anticipo 9)'),
  ('f15','San Luis, Ley VIII-0254-2026 (Impositiva 2027) art. 27 (anticipo 10)'),
  ('f16','San Luis, Ley VIII-0254-2026 (Impositiva 2027) art. 27 (anticipo 11)'),
  ('f17','San Luis, Ley VIII-0254-2026 (Impositiva 2027) art. 27 (anticipo 12)')),
d(o, i, p, t, fecha, f) as (values
  ('A','i0','2026-12','01','2027-01-18','f0'),
  ('A','i0','2026-12','23','2027-01-19','f0'),
  ('A','i0','2026-12','45','2027-01-20','f0'),
  ('A','i0','2026-12','67','2027-01-21','f0'),
  ('A','i0','2026-12','89','2027-01-22','f0'),
  ('A','i0','2027-01','01','2027-02-18','f0'),
  ('A','i0','2027-01','23','2027-02-19','f0'),
  ('A','i0','2027-01','45','2027-02-22','f0'),
  ('A','i0','2027-01','67','2027-02-23','f0'),
  ('A','i0','2027-01','89','2027-02-24','f0'),
  ('A','i0','2027-02','01','2027-03-18','f0'),
  ('A','i0','2027-02','23','2027-03-19','f0'),
  ('A','i0','2027-02','45','2027-03-22','f0'),
  ('A','i0','2027-02','67','2027-03-23','f0'),
  ('A','i0','2027-02','89','2027-03-29','f0'),
  ('A','i0','2027-03','01','2027-04-19','f0'),
  ('A','i0','2027-03','23','2027-04-20','f0'),
  ('A','i0','2027-03','45','2027-04-21','f0'),
  ('A','i0','2027-03','67','2027-04-22','f0'),
  ('A','i0','2027-03','89','2027-04-23','f0'),
  ('A','i0','2027-04','01','2027-05-18','f0'),
  ('A','i0','2027-04','23','2027-05-19','f0'),
  ('A','i0','2027-04','45','2027-05-20','f0'),
  ('A','i0','2027-04','67','2027-05-21','f0'),
  ('A','i0','2027-04','89','2027-05-24','f0'),
  ('A','i0','2027-05','01','2027-06-18','f0'),
  ('A','i0','2027-05','23','2027-06-22','f0'),
  ('A','i0','2027-05','45','2027-06-23','f0'),
  ('A','i0','2027-05','67','2027-06-24','f0'),
  ('A','i0','2027-05','89','2027-06-25','f0'),
  ('A','i0','2027-06','01','2027-07-19','f0'),
  ('A','i0','2027-06','23','2027-07-20','f0'),
  ('A','i0','2027-06','45','2027-07-21','f0'),
  ('A','i0','2027-06','67','2027-07-22','f0'),
  ('A','i0','2027-06','89','2027-07-23','f0'),
  ('A','i0','2027-07','01','2027-08-18','f0'),
  ('A','i0','2027-07','23','2027-08-19','f0'),
  ('A','i0','2027-07','45','2027-08-20','f0'),
  ('A','i0','2027-07','67','2027-08-23','f0'),
  ('A','i0','2027-07','89','2027-08-24','f0'),
  ('A','i0','2027-08','01','2027-09-20','f0'),
  ('A','i0','2027-08','23','2027-09-21','f0'),
  ('A','i0','2027-08','45','2027-09-22','f0'),
  ('A','i0','2027-08','67','2027-09-23','f0'),
  ('A','i0','2027-08','89','2027-09-24','f0'),
  ('A','i0','2027-09','01','2027-10-18','f0'),
  ('A','i0','2027-09','23','2027-10-19','f0'),
  ('A','i0','2027-09','45','2027-10-20','f0'),
  ('A','i0','2027-09','67','2027-10-21','f0'),
  ('A','i0','2027-09','89','2027-10-22','f0'),
  ('A','i0','2027-10','01','2027-11-18','f0'),
  ('A','i0','2027-10','23','2027-11-19','f0'),
  ('A','i0','2027-10','45','2027-11-22','f0'),
  ('A','i0','2027-10','67','2027-11-23','f0'),
  ('A','i0','2027-10','89','2027-11-24','f0'),
  ('A','i0','2027-11','01','2027-12-20','f0'),
  ('A','i0','2027-11','23','2027-12-21','f0'),
  ('A','i0','2027-11','45','2027-12-22','f0'),
  ('A','i0','2027-11','67','2027-12-23','f0'),
  ('A','i0','2027-11','89','2027-12-24','f0'),
  ('A','i1','2026-12','0123','2027-01-11','f1'),
  ('A','i1','2026-12','456','2027-01-12','f1'),
  ('A','i1','2026-12','789','2027-01-13','f1'),
  ('A','i1','2027-01','0123','2027-02-10','f1'),
  ('A','i1','2027-01','456','2027-02-11','f1'),
  ('A','i1','2027-01','789','2027-02-12','f1'),
  ('A','i1','2027-02','0123','2027-03-09','f1'),
  ('A','i1','2027-02','456','2027-03-10','f1'),
  ('A','i1','2027-02','789','2027-03-11','f1'),
  ('A','i1','2027-03','0123','2027-04-09','f1'),
  ('A','i1','2027-03','456','2027-04-12','f1'),
  ('A','i1','2027-03','789','2027-04-13','f1'),
  ('A','i1','2027-04','0123','2027-05-10','f1'),
  ('A','i1','2027-04','456','2027-05-11','f1'),
  ('A','i1','2027-04','789','2027-05-12','f1'),
  ('A','i1','2027-05','0123','2027-06-09','f1'),
  ('A','i1','2027-05','456','2027-06-10','f1'),
  ('A','i1','2027-05','789','2027-06-11','f1'),
  ('A','i1','2027-06','0123','2027-07-12','f1'),
  ('A','i1','2027-06','456','2027-07-13','f1'),
  ('A','i1','2027-06','789','2027-07-14','f1'),
  ('A','i1','2027-07','0123','2027-08-09','f1'),
  ('A','i1','2027-07','456','2027-08-10','f1'),
  ('A','i1','2027-07','789','2027-08-11','f1'),
  ('A','i1','2027-08','0123','2027-09-09','f1'),
  ('A','i1','2027-08','456','2027-09-10','f1'),
  ('A','i1','2027-08','789','2027-09-13','f1'),
  ('A','i1','2027-09','0123','2027-10-12','f1'),
  ('A','i1','2027-09','456','2027-10-13','f1'),
  ('A','i1','2027-09','789','2027-10-14','f1'),
  ('A','i1','2027-10','0123','2027-11-09','f1'),
  ('A','i1','2027-10','456','2027-11-10','f1'),
  ('A','i1','2027-10','789','2027-11-11','f1'),
  ('A','i1','2027-11','0123','2027-12-09','f1'),
  ('A','i1','2027-11','456','2027-12-10','f1'),
  ('A','i1','2027-11','789','2027-12-13','f1'),
  ('A','i2','2027-01','0123','2027-01-13','f2'),
  ('A','i2','2027-01','456','2027-01-14','f2'),
  ('A','i2','2027-01','789','2027-01-15','f2'),
  ('A','i2','2027-02','0123','2027-02-15','f2'),
  ('A','i2','2027-02','456','2027-02-16','f2'),
  ('A','i2','2027-02','789','2027-02-17','f2'),
  ('A','i2','2027-03','0123','2027-03-15','f2'),
  ('A','i2','2027-03','456','2027-03-16','f2'),
  ('A','i2','2027-03','789','2027-03-17','f2'),
  ('A','i2','2027-04','0123','2027-04-13','f2'),
  ('A','i2','2027-04','456','2027-04-14','f2'),
  ('A','i2','2027-04','789','2027-04-15','f2'),
  ('A','i2','2027-05','0123','2027-05-13','f2'),
  ('A','i2','2027-05','456','2027-05-14','f2'),
  ('A','i2','2027-05','789','2027-05-17','f2'),
  ('A','i2','2027-06','0123','2027-06-14','f2'),
  ('A','i2','2027-06','456','2027-06-15','f2'),
  ('A','i2','2027-06','789','2027-06-16','f2'),
  ('A','i2','2027-07','0123','2027-07-13','f2'),
  ('A','i2','2027-07','456','2027-07-14','f2'),
  ('A','i2','2027-07','789','2027-07-15','f2'),
  ('A','i2','2027-08','0123','2027-08-13','f2'),
  ('A','i2','2027-08','456','2027-08-17','f2'),
  ('A','i2','2027-08','789','2027-08-18','f2'),
  ('A','i2','2027-09','0123','2027-09-13','f2'),
  ('A','i2','2027-09','456','2027-09-14','f2'),
  ('A','i2','2027-09','789','2027-09-15','f2'),
  ('A','i2','2027-10','0123','2027-10-13','f2'),
  ('A','i2','2027-10','456','2027-10-14','f2'),
  ('A','i2','2027-10','789','2027-10-15','f2'),
  ('A','i2','2027-11','0123','2027-11-15','f2'),
  ('A','i2','2027-11','456','2027-11-16','f2'),
  ('A','i2','2027-11','789','2027-11-17','f2'),
  ('A','i2','2027-12','0123','2027-12-13','f2'),
  ('A','i2','2027-12','456','2027-12-14','f2'),
  ('A','i2','2027-12','789','2027-12-15','f2'),
  ('A','i3','2026-08','0123','2027-01-13','f3'),
  ('A','i3','2026-08','456','2027-01-14','f3'),
  ('A','i3','2026-08','789','2027-01-15','f3'),
  ('A','i4','2026-08','0123','2027-01-14','f3'),
  ('A','i4','2026-08','456','2027-01-15','f3'),
  ('A','i4','2026-08','789','2027-01-18','f3'),
  ('A','i3','2026-09','0123','2027-02-15','f3'),
  ('A','i3','2026-09','456','2027-02-16','f3'),
  ('A','i3','2026-09','789','2027-02-17','f3'),
  ('A','i4','2026-09','0123','2027-02-16','f3'),
  ('A','i4','2026-09','456','2027-02-17','f3'),
  ('A','i4','2026-09','789','2027-02-18','f3'),
  ('A','i3','2026-10','0123','2027-03-15','f3'),
  ('A','i3','2026-10','456','2027-03-16','f3'),
  ('A','i3','2026-10','789','2027-03-17','f3'),
  ('A','i4','2026-10','0123','2027-03-16','f3'),
  ('A','i4','2026-10','456','2027-03-17','f3'),
  ('A','i4','2026-10','789','2027-03-18','f3'),
  ('A','i3','2026-11','0123','2027-04-13','f3'),
  ('A','i3','2026-11','456','2027-04-14','f3'),
  ('A','i3','2026-11','789','2027-04-15','f3'),
  ('A','i4','2026-11','0123','2027-04-14','f3'),
  ('A','i4','2026-11','456','2027-04-15','f3'),
  ('A','i4','2026-11','789','2027-04-16','f3'),
  ('A','i3','2026-12','0123','2027-05-13','f3'),
  ('A','i3','2026-12','456','2027-05-14','f3'),
  ('A','i3','2026-12','789','2027-05-17','f3'),
  ('A','i4','2026-12','0123','2027-05-14','f3'),
  ('A','i4','2026-12','456','2027-05-17','f3'),
  ('A','i4','2026-12','789','2027-05-18','f3'),
  ('A','i3','2027-01','0123','2027-06-14','f3'),
  ('A','i3','2027-01','456','2027-06-15','f3'),
  ('A','i3','2027-01','789','2027-06-16','f3'),
  ('A','i4','2027-01','0123','2027-06-15','f3'),
  ('A','i4','2027-01','456','2027-06-16','f3'),
  ('A','i4','2027-01','789','2027-06-17','f3'),
  ('A','i3','2027-02','0123','2027-07-13','f3'),
  ('A','i3','2027-02','456','2027-07-14','f3'),
  ('A','i3','2027-02','789','2027-07-15','f3'),
  ('A','i4','2027-02','0123','2027-07-14','f3'),
  ('A','i4','2027-02','456','2027-07-15','f3'),
  ('A','i4','2027-02','789','2027-07-16','f3'),
  ('A','i3','2027-03','0123','2027-08-13','f3'),
  ('A','i3','2027-03','456','2027-08-17','f3'),
  ('A','i3','2027-03','789','2027-08-18','f3'),
  ('A','i4','2027-03','0123','2027-08-17','f3'),
  ('A','i4','2027-03','456','2027-08-18','f3'),
  ('A','i4','2027-03','789','2027-08-19','f3'),
  ('A','i3','2027-04','0123','2027-09-13','f3'),
  ('A','i3','2027-04','456','2027-09-14','f3'),
  ('A','i3','2027-04','789','2027-09-15','f3'),
  ('A','i4','2027-04','0123','2027-09-14','f3'),
  ('A','i4','2027-04','456','2027-09-15','f3'),
  ('A','i4','2027-04','789','2027-09-16','f3'),
  ('A','i3','2027-05','0123','2027-10-13','f3'),
  ('A','i3','2027-05','456','2027-10-14','f3'),
  ('A','i3','2027-05','789','2027-10-15','f3'),
  ('A','i4','2027-05','0123','2027-10-14','f3'),
  ('A','i4','2027-05','456','2027-10-15','f3'),
  ('A','i4','2027-05','789','2027-10-18','f3'),
  ('A','i3','2027-06','0123','2027-11-15','f3'),
  ('A','i3','2027-06','456','2027-11-16','f3'),
  ('A','i3','2027-06','789','2027-11-17','f3'),
  ('A','i4','2027-06','0123','2027-11-16','f3'),
  ('A','i4','2027-06','456','2027-11-17','f3'),
  ('A','i4','2027-06','789','2027-11-18','f3'),
  ('A','i3','2027-07','0123','2027-12-13','f3'),
  ('A','i3','2027-07','456','2027-12-14','f3'),
  ('A','i3','2027-07','789','2027-12-15','f3'),
  ('A','i4','2027-07','0123','2027-12-14','f3'),
  ('A','i4','2027-07','456','2027-12-15','f3'),
  ('A','i4','2027-07','789','2027-12-16','f3'),
  ('C','i5','2026-12','012','2027-01-15','f4'),
  ('C','i5','2026-12','345','2027-01-18','f4'),
  ('C','i5','2026-12','67','2027-01-19','f4'),
  ('C','i5','2026-12','89','2027-01-20','f4'),
  ('C','i5','2027-01','012','2027-02-15','f5'),
  ('C','i5','2027-01','345','2027-02-16','f5'),
  ('C','i5','2027-01','67','2027-02-17','f5'),
  ('C','i5','2027-01','89','2027-02-18','f5'),
  ('C','i5','2027-02','012','2027-03-15','f5'),
  ('C','i5','2027-02','345','2027-03-16','f5'),
  ('C','i5','2027-02','67','2027-03-17','f5'),
  ('C','i5','2027-02','89','2027-03-18','f5'),
  ('C','i5','2027-03','012','2027-04-15','f5'),
  ('C','i5','2027-03','345','2027-04-16','f5'),
  ('C','i5','2027-03','67','2027-04-19','f5'),
  ('C','i5','2027-03','89','2027-04-20','f5'),
  ('C','i5','2027-04','012','2027-05-14','f5'),
  ('C','i5','2027-04','345','2027-05-17','f5'),
  ('C','i5','2027-04','67','2027-05-18','f5'),
  ('C','i5','2027-04','89','2027-05-19','f5'),
  ('C','i5','2027-05','012','2027-06-15','f5'),
  ('C','i5','2027-05','345','2027-06-16','f5'),
  ('C','i5','2027-05','67','2027-06-17','f5'),
  ('C','i5','2027-05','89','2027-06-18','f5'),
  ('C','i5','2027-06','012','2027-07-15','f5'),
  ('C','i5','2027-06','345','2027-07-16','f5'),
  ('C','i5','2027-06','67','2027-07-19','f5'),
  ('C','i5','2027-06','89','2027-07-20','f5'),
  ('C','i5','2027-07','012','2027-08-17','f5'),
  ('C','i5','2027-07','345','2027-08-18','f5'),
  ('C','i5','2027-07','67','2027-08-19','f5'),
  ('C','i5','2027-07','89','2027-08-20','f5'),
  ('C','i5','2027-08','012','2027-09-15','f5'),
  ('C','i5','2027-08','345','2027-09-16','f5'),
  ('C','i5','2027-08','67','2027-09-17','f5'),
  ('C','i5','2027-08','89','2027-09-20','f5'),
  ('C','i5','2027-09','012','2027-10-15','f5'),
  ('C','i5','2027-09','345','2027-10-18','f5'),
  ('C','i5','2027-09','67','2027-10-19','f5'),
  ('C','i5','2027-09','89','2027-10-20','f5'),
  ('C','i5','2027-10','012','2027-11-16','f5'),
  ('C','i5','2027-10','345','2027-11-17','f5'),
  ('C','i5','2027-10','67','2027-11-18','f5'),
  ('C','i5','2027-10','89','2027-11-19','f5'),
  ('C','i5','2027-11','012','2027-12-15','f5'),
  ('C','i5','2027-11','345','2027-12-16','f5'),
  ('C','i5','2027-11','67','2027-12-17','f5'),
  ('C','i5','2027-11','89','2027-12-20','f5'),
  ('C','i5','2027-12','012','2028-01-18','f5'),
  ('C','i5','2027-12','345','2028-01-19','f5'),
  ('C','i5','2027-12','67','2028-01-20','f5'),
  ('C','i5','2027-12','89','2028-01-21','f5'),
  ('S','i6','2027-01','01','2027-03-15','f6'),
  ('S','i6','2027-01','23','2027-03-16','f6'),
  ('S','i6','2027-01','456','2027-03-17','f6'),
  ('S','i6','2027-01','789','2027-03-18','f6'),
  ('S','i6','2027-02','01','2027-04-12','f7'),
  ('S','i6','2027-02','23','2027-04-13','f7'),
  ('S','i6','2027-02','456','2027-04-14','f7'),
  ('S','i6','2027-02','789','2027-04-15','f7'),
  ('S','i6','2027-03','01','2027-05-10','f8'),
  ('S','i6','2027-03','23','2027-05-11','f8'),
  ('S','i6','2027-03','456','2027-05-12','f8'),
  ('S','i6','2027-03','789','2027-05-13','f8'),
  ('S','i6','2027-04','01','2027-06-14','f9'),
  ('S','i6','2027-04','23','2027-06-15','f9'),
  ('S','i6','2027-04','456','2027-06-16','f9'),
  ('S','i6','2027-04','789','2027-06-17','f9'),
  ('S','i6','2027-05','01','2027-07-12','f10'),
  ('S','i6','2027-05','23','2027-07-13','f10'),
  ('S','i6','2027-05','456','2027-07-14','f10'),
  ('S','i6','2027-05','789','2027-07-15','f10'),
  ('S','i6','2027-06','01','2027-08-17','f11'),
  ('S','i6','2027-06','23','2027-08-18','f11'),
  ('S','i6','2027-06','456','2027-08-19','f11'),
  ('S','i6','2027-06','789','2027-08-20','f11'),
  ('S','i6','2027-07','01','2027-09-13','f12'),
  ('S','i6','2027-07','23','2027-09-14','f12'),
  ('S','i6','2027-07','456','2027-09-15','f12'),
  ('S','i6','2027-07','789','2027-09-16','f12'),
  ('S','i6','2027-08','01','2027-10-12','f13'),
  ('S','i6','2027-08','23','2027-10-13','f13'),
  ('S','i6','2027-08','456','2027-10-14','f13'),
  ('S','i6','2027-08','789','2027-10-15','f13'),
  ('S','i6','2027-09','01','2027-11-15','f14'),
  ('S','i6','2027-09','23','2027-11-16','f14'),
  ('S','i6','2027-09','456','2027-11-17','f14'),
  ('S','i6','2027-09','789','2027-11-18','f14'),
  ('S','i6','2027-10','01','2027-12-13','f15'),
  ('S','i6','2027-10','23','2027-12-14','f15'),
  ('S','i6','2027-10','456','2027-12-15','f15'),
  ('S','i6','2027-10','789','2027-12-16','f15'),
  ('S','i6','2027-11','01','2028-01-10','f16'),
  ('S','i6','2027-11','23','2028-01-11','f16'),
  ('S','i6','2027-11','456','2028-01-12','f16'),
  ('S','i6','2027-11','789','2028-01-13','f16'),
  ('S','i6','2027-12','01','2028-02-14','f17'),
  ('S','i6','2027-12','23','2028-02-15','f17'),
  ('S','i6','2027-12','456','2028-02-16','f17'),
  ('S','i6','2027-12','789','2028-02-17','f17'))
insert into public.calendario_fiscal (organismo, impuesto, periodo, terminacion, fecha, fuente)
select org.nombre, imp.nombre, (d.p || '-01')::date, x.digito::smallint, d.fecha::date, fte.texto
from d join org on org.k = d.o join imp on imp.k = d.i join fte on fte.k = d.f
cross join lateral regexp_split_to_table(d.t, '') x(digito)
on conflict (organismo, impuesto, periodo, terminacion) do update
  set fecha = excluded.fecha, fuente = excluded.fuente, consultado_el = excluded.consultado_el;
