copy (select json_agg(json_build_object('uid', p.auth_user_id, 'persona', p.id, 'rol', m.rol, 'area', m.area_id))
      from public.personas p join public.membresias m on m.persona_id = p.id join public.areas a on a.id = m.area_id
      where a.nombre = 'Contabilidad Carga') to stdout;
