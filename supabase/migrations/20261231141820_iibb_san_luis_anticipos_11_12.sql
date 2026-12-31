-- IIBB San Luis: anticipos 11 y 12 de 2026, que vencen en enero y febrero de 2027 (habían quedado pendientes en
-- vencimientos_oficiales). Fuente oficial: Ley VIII-0254-2025, Impositiva anual para el ejercicio fiscal 2026,
-- art. 27, publicada por DPIP San Luis (consultada el 31/12/2026). Confirmado por vale el 31/12/2026.
-- Al cargarlas, sincronizar_vencimientos arma los vencimientos de cada empresa y recalcular_por_vencimiento
-- pone la fecha en las tareas abiertas que la esperaban.
with d(p, t, fecha, anticipo) as (values
  ('2026-11', '01',  '2027-01-11', 11),
  ('2026-11', '23',  '2027-01-12', 11),
  ('2026-11', '456', '2027-01-13', 11),
  ('2026-11', '789', '2027-01-14', 11),
  ('2026-12', '01',  '2027-02-15', 12),
  ('2026-12', '23',  '2027-02-16', 12),
  ('2026-12', '456', '2027-02-17', 12),
  ('2026-12', '789', '2027-02-18', 12))
insert into public.calendario_fiscal (organismo, impuesto, periodo, terminacion, fecha, fuente)
select 'DPIP San Luis', 'Ingresos Brutos San Luis', (d.p || '-01')::date, x.digito::smallint, d.fecha::date,
       'San Luis, Ley VIII-0254-2025 (Impositiva 2026) art. 27 (anticipo ' || d.anticipo || ')'
from d cross join lateral regexp_split_to_table(d.t, '') x(digito)
on conflict (organismo, impuesto, periodo, terminacion) do update
  set fecha = excluded.fecha, fuente = excluded.fuente, consultado_el = excluded.consultado_el;
