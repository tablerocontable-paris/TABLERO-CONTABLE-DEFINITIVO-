#!/usr/bin/env bash
# Dos personas a la vez sobre lo mismo, con dos conexiones de verdad (30/12/2026, punto 5 de la revisión de vale).
# La primera conexión carga y se queda "pensando" 2 segundos antes de confirmar; la segunda carga lo mismo en el medio.
# Antes de la corrección las dos pasaban los controles. Deja datos con nombres "Carrera ...": corre al final, en la
# base descartable de las pruebas.
# Uso: DATABASE_URL=postgres://... bash supabase/tests/16_carreras.sh
set -uo pipefail
q() { psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -qAt "$@"; }
falla() { echo "PRUEBA FALLIDA: $1"; exit 1; }
ok() { echo "ok - $1"; }
# Corre $1 en una conexión que confirma después de 2 segundos y $2 en otra que arranca en el medio. Deja el código de salida de cada una.
a_la_vez() {
  local antes="$3" ; local despues="$4"
  ( q -c "begin; $antes $1; select pg_sleep(2); commit;" >/dev/null 2>/tmp/carrera_a.err; echo $? >/tmp/carrera_a.cod ) &
  sleep 0.7
  ( q -c "begin; $despues $2; commit;" >/dev/null 2>/tmp/carrera_b.err; echo $? >/tmp/carrera_b.cod ) &
  wait
  A=$(cat /tmp/carrera_a.cod); B=$(cat /tmp/carrera_b.cod)
}
como() { echo "select set_config('request.jwt.claims', '{\"sub\":\"$1\",\"role\":\"authenticated\"}', true); set local role authenticated;"; }

# Datos: un área con jefe, dos supervisores y una empleada, cada uno con su usuario; mes abierto y dos tareas de la empleada.
q >/dev/null <<'SQL'
insert into public.areas (nombre) values ('Carrera área');
insert into public.empresas (nombre) values ('Carrera empresa');
insert into public.personas (nombre, correo) values
  ('Carrera Jefe', 'carrera.jefe@parisautos.com.ar'), ('Carrera Sup Uno', 'carrera.sup1@parisautos.com.ar'),
  ('Carrera Sup Dos', 'carrera.sup2@parisautos.com.ar'), ('Carrera Empleada', 'carrera.empleada@parisautos.com.ar'),
  ('Carrera Reemplazo', 'carrera.reemplazo@parisautos.com.ar');
insert into auth.users (id, email, encrypted_password, email_confirmed_at)
select gen_random_uuid(), correo, '', now() from public.personas where correo like 'carrera.%';
insert into public.membresias (persona_id, area_id, rol, jefe_directo_id, desde)
select p.id, (select id from public.areas where nombre = 'Carrera área'), t.rol::public.rol_area,
       (select id from public.personas where correo = t.jefe), privado.hoy() - 30
from (values ('carrera.jefe@parisautos.com.ar', 'jefe', null), ('carrera.sup1@parisautos.com.ar', 'supervisor', 'carrera.jefe@parisautos.com.ar'),
             ('carrera.sup2@parisautos.com.ar', 'supervisor', 'carrera.jefe@parisautos.com.ar'),
             ('carrera.empleada@parisautos.com.ar', 'empleado', 'carrera.jefe@parisautos.com.ar'),
             ('carrera.reemplazo@parisautos.com.ar', 'empleado', 'carrera.jefe@parisautos.com.ar')) t(correo, rol, jefe)
join public.personas p on p.correo = t.correo;
select privado.generar_periodo_interno((select id from public.areas where nombre = 'Carrera área'),
  extract(year from privado.hoy())::int, extract(month from privado.hoy())::int);
SQL
uid() { q -c "select u.id from auth.users u where u.email = '$1@parisautos.com.ar'"; }
pid() { q -c "select id from public.personas where correo = '$1@parisautos.com.ar'"; }
AREA=$(q -c "select id from public.areas where nombre = 'Carrera área'")
UJEFE=$(uid carrera.jefe); UEMP=$(uid carrera.empleada)
EMP=$(pid carrera.empleada); REE=$(pid carrera.reemplazo); S1=$(pid carrera.sup1); S2=$(pid carrera.sup2)
T1=$(q -c "$(como "$UJEFE") select public.crear_tarea_suelta('$AREA', 'Carrera tarea uno', '$EMP');" | tail -1)
T2=$(q -c "$(como "$UJEFE") select public.crear_tarea_suelta('$AREA', 'Carrera tarea dos', '$EMP');" | tail -1)
[ -n "$T1" ] && [ -n "$T2" ] || falla "no se pudieron preparar las tareas"

# 1. Dos ausencias de la misma persona que se pisan, cargadas a la vez.
a_la_vez "insert into public.ausencias (persona_id, desde, hasta) values ('$EMP', '2027-03-05', '2027-03-10')" \
         "insert into public.ausencias (persona_id, desde, hasta) values ('$EMP', '2027-03-08', '2027-03-12')" "" ""
N=$(q -c "select count(*) from public.ausencias where persona_id = '$EMP'")
[ "$A" = 0 ] && [ "$B" != 0 ] && [ "$N" = 1 ] || falla "1. dos ausencias superpuestas a la vez (a=$A b=$B quedaron $N)"
grep -q "ya tiene una ausencia" /tmp/carrera_b.err || falla "1. la segunda no recibió el aviso claro: $(cat /tmp/carrera_b.err)"
ok "1. dos ausencias que se pisan cargadas a la vez: entra una y la otra recibe el aviso de siempre"

# 1b. Una persona sale de ausencia mientras otro la carga como reemplazo de alguien en las mismas fechas.
a_la_vez "insert into public.ausencias (persona_id, desde, hasta, reemplazo_id) values ('$EMP', '2027-05-03', '2027-05-07', '$REE')" \
         "insert into public.ausencias (persona_id, desde, hasta) values ('$REE', '2027-05-04', '2027-05-05')" "" ""
N=$(q -c "select count(*) from public.ausencias where persona_id = '$REE'")
[ "$A" = 0 ] && [ "$B" != 0 ] && [ "$N" = 0 ] || falla "1b. reemplazo ausente a la vez (a=$A b=$B)"
ok "1b. nadie queda como reemplazo en fechas en que se carga ausente al mismo tiempo"

# 1c. Dos traspasos de la cartera de la misma persona a la vez.
a_la_vez "insert into public.traspasos (de_id, a_id, desde, hasta) values ('$EMP', '$REE', '2027-07-01', '2027-07-31')" \
         "insert into public.traspasos (de_id, a_id, desde, hasta) values ('$EMP', '$S1', '2027-07-15', '2027-08-15')" "" ""
N=$(q -c "select count(*) from public.traspasos where de_id = '$EMP'")
[ "$A" = 0 ] && [ "$B" != 0 ] && [ "$N" = 1 ] || falla "1c. dos traspasos a la vez (a=$A b=$B quedaron $N)"
ok "1c. dos traspasos de la misma cartera a la vez: entra uno"

# 2. Jefes en círculo: el jefe pone a Sup Dos como jefe de Sup Uno y, a la vez, a Sup Uno como jefe de Sup Dos.
a_la_vez "select public.cambiar_membresia('$S1', '$AREA', 'supervisor', '$S2')" \
         "select public.cambiar_membresia('$S2', '$AREA', 'supervisor', '$S1')" "$(como "$UJEFE")" "$(como "$UJEFE")"
CIRCULO=$(q -c "select count(*) from public.membresias a join public.membresias b on b.persona_id = a.jefe_directo_id and b.jefe_directo_id = a.persona_id
               where a.area_id = '$AREA' and b.area_id = '$AREA' and a.hasta is null and b.hasta is null")
[ "$A" = 0 ] && [ "$B" != 0 ] && [ "$CIRCULO" = 0 ] || falla "2. jefes en círculo a la vez (a=$A b=$B círculos=$CIRCULO)"
grep -q "depende" /tmp/carrera_b.err || falla "2. la segunda no recibió el aviso claro: $(cat /tmp/carrera_b.err)"
ok "2. dos cambios de jefe a la vez no dejan a dos personas siendo jefe una de la otra"

# 3. Cronómetro desde dos pestañas a la vez (misma persona, dos tareas).
a_la_vez "select public.iniciar_cronometro('$T1')" "select public.iniciar_cronometro('$T2')" "$(como "$UEMP")" "$(como "$UEMP")"
ABIERTOS=$(q -c "select count(*) from public.tiempos where persona_id = '$EMP' and fin is null")
EN_T2=$(q -c "select count(*) from public.tiempos where persona_id = '$EMP' and fin is null and tarea_id = '$T2'")
[ "$A" = 0 ] && [ "$B" = 0 ] && [ "$ABIERTOS" = 1 ] && [ "$EN_T2" = 1 ] || falla "3. cronómetro desde dos pestañas (a=$A b=$B abiertos=$ABIERTOS): $(cat /tmp/carrera_b.err)"
ok "3. cronómetro desde dos pestañas a la vez: no hay error y queda uno solo, el último"

# 4. La misma tarea programada dos veces igual a la vez.
TT=$(q -c "insert into public.tareas_tipo (area_id, nombre, tipo, peso) values ('$AREA', 'Carrera definición', 'comun', 1) returning id" | head -1)
a_la_vez "insert into public.programaciones (tarea_tipo_id, responsable_id, regla, dia) values ('$TT', '$EMP', 'dia_habil', 4)" \
         "insert into public.programaciones (tarea_tipo_id, responsable_id, regla, dia) values ('$TT', '$EMP', 'dia_habil', 4)" "" ""
N=$(q -c "select count(*) from public.programaciones where tarea_tipo_id = '$TT'")
[ "$A" = 0 ] && [ "$B" != 0 ] && [ "$N" = 1 ] || falla "4. la misma programación dos veces a la vez (a=$A b=$B quedaron $N)"
ok "4. la misma tarea programada dos veces a la vez: queda una"

echo "CARRERAS: TODAS LAS PRUEBAS PASARON"
