-- 0013 · Feriados nacionales 2027 (pedido de vale, 29/12/2026: "solo feriados nacionales del 2027").
-- Fuente: Ley 27.399 (art. 1° inamovibles y trasladables; art. 6° traslados: martes y miércoles al lunes
-- anterior, jueves y viernes al lunes siguiente). Pascua 2027: domingo 28 de marzo.
-- No se cargan: Jueves Santo (día no laborable, no feriado) ni días turísticos (al 29/12/2026 no se publicaron).
-- Día de la Soberanía Nacional: sábado 20/11; si el Gobierno lo mueve al viernes 19 o al lunes 22, hay que corregirlo.
-- Al cargarlos se recalculan solos los vencimientos de las tareas abiertas (disparador recalcular_por_feriado).
insert into public.feriados (fecha, alcance, nombre) values
  ('2027-01-01', 'nacional', 'Año Nuevo'),
  ('2027-02-08', 'nacional', 'Carnaval'),
  ('2027-02-09', 'nacional', 'Carnaval'),
  ('2027-03-24', 'nacional', 'Día Nacional de la Memoria por la Verdad y la Justicia'),
  ('2027-03-26', 'nacional', 'Viernes Santo'),
  ('2027-04-02', 'nacional', 'Día del Veterano y de los Caídos en la Guerra de Malvinas'),
  ('2027-05-01', 'nacional', 'Día del Trabajo'),
  ('2027-05-25', 'nacional', 'Día de la Revolución de Mayo'),
  ('2027-06-20', 'nacional', 'Paso a la Inmortalidad del General Manuel Belgrano'),
  ('2027-06-21', 'nacional', 'Paso a la Inmortalidad del General Martín Miguel de Güemes (trasladado del jueves 17/6)'),
  ('2027-07-09', 'nacional', 'Día de la Independencia'),
  ('2027-08-16', 'nacional', 'Paso a la Inmortalidad del General José de San Martín (trasladado del martes 17/8)'),
  ('2027-10-11', 'nacional', 'Día del Respeto a la Diversidad Cultural (trasladado del martes 12/10)'),
  ('2027-11-20', 'nacional', 'Día de la Soberanía Nacional'),
  ('2027-12-08', 'nacional', 'Día de la Inmaculada Concepción de María'),
  ('2027-12-25', 'nacional', 'Navidad')
on conflict (fecha, alcance) do nothing;
