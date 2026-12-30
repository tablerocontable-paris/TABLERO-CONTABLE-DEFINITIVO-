#!/usr/bin/env python3
"""Arma una migración que devuelve la LÓGICA de la base a una versión estable, sin tocar los datos.

Compara dos exportaciones (scripts/vuelta/exportar.sql): la base como está hoy ("actual") y la base como era en la
versión estable ("destino"). Escribe un archivo .sql que:
  - vuelve a definir cada función como era en el destino (con sus permisos);
  - vuelve las políticas de seguridad por fila y los disparadores a como eran (borra los que no existían);
  - vuelve las vistas a como eran.
No borra tablas ni columnas ni filas: lo que se agregó después queda, vacío o con sus datos, y la versión anterior
simplemente no lo usa. Las funciones que no existían en el destino quedan (ninguna página anterior las llama) y se
listan al final del archivo.

Uso: python3 scripts/vuelta/preparar_vuelta.py actual.json destino.json "nombre del destino" > vuelta.sql
Lo normal es correrlo con scripts/vuelta/preparar_vuelta.sh (arma las dos bases desde el repositorio) o desde
GitHub: Actions -> "Vuelta de la base" -> Run workflow. Ver VERSIONES.md.
"""
import json
import re
import sys

ROLES_SUPABASE = ('anon', 'authenticated', 'service_role')


def cargar(ruta):
    with open(ruta, encoding='utf-8') as f:
        return json.load(f)


def por_id(lista):
    return {x['id']: x for x in lista}


def nombre_funcion(firma):
    """public.f(a uuid, b text) -> public.f(a uuid, b text) para revoke/grant/drop (acepta los nombres de parámetros)."""
    esquema_nombre, args = firma.split('(', 1)
    esquema, nombre = esquema_nombre.split('.', 1)
    return f'{esquema}.{quote(nombre)}({args}'


def quote(ident):
    return ident if re.fullmatch(r'[a-z_][a-z0-9_]*', ident) else '"' + ident.replace('"', '""') + '"'


def permisos(f):
    """Revoca todo y vuelve a dar exactamente los permisos de ejecución que tenía la función en el destino."""
    firma = nombre_funcion(f['firma'])
    if f['permisos_por_defecto']:
        return []  # nunca se tocaron: los da Postgres por defecto (y en una función que se reemplaza, se conservan)
    lineas = [f'revoke all on function {firma} from public, {", ".join(ROLES_SUPABASE)};']
    quienes = (['public'] if f['ejecuta_public'] else []) + [quote(r) for r in f['ejecutan'] if r not in ('public',)]
    if quienes:
        lineas.append(f'grant execute on function {firma} to {", ".join(quienes)};')
    return lineas


def armar(actual, destino, nombre_destino):
    salida = []
    aviso = []
    fa, fd = por_id(actual['funciones']), por_id(destino['funciones'])
    pa, pd = por_id(actual['politicas']), por_id(destino['politicas'])
    da, dd = por_id(actual['disparadores']), por_id(destino['disparadores'])
    va, vd = por_id(actual['vistas']), por_id(destino['vistas'])

    # 1. Funciones (primero: las políticas, los disparadores y las vistas las usan).
    cambiadas = 0
    for fid, f in sorted(fd.items()):
        hoy = fa.get(fid)
        if hoy and hoy['def'] == f['def'] and hoy['ejecutan'] == f['ejecutan'] \
                and hoy['ejecuta_public'] == f['ejecuta_public'] and hoy['permisos_por_defecto'] == f['permisos_por_defecto']:
            continue
        cambiadas += 1
        salida.append(f'-- Función {fid}: {"vuelve a como era" if hoy else "no existía hoy: se vuelve a crear"}.')
        if hoy and (hoy['resultado'] != f['resultado'] or hoy['argumentos'] != f['argumentos']):
            # Cambió lo que devuelve, el nombre o el valor por defecto de un parámetro: Postgres no deja reemplazarla,
            # hay que borrarla y crearla.
            salida.append(f'drop function {nombre_funcion(fid)};')
        salida.append(f['def'].rstrip() + ';')
        salida.extend(permisos(f))
        salida.append('')
    nuevas = sorted(set(fa) - set(fd))

    # 2. Vistas.
    for vid, v in sorted(vd.items()):
        hoy = va.get(vid)
        if hoy and hoy['def'] == v['def'] and hoy['opciones'] == v['opciones'] and hoy.get('permisos') == v.get('permisos'):
            continue
        opciones = f' with ({v["opciones"]})' if v['opciones'] else ''
        salida.append(f'-- Vista {vid}.')
        # Se borra y se crea (una vista no guarda datos): así puede volver a tener menos columnas que hoy.
        salida.append(f'drop view if exists {v["nombre"]};')
        salida.append(f'create view {v["nombre"]}{opciones} as{v["def"].rstrip().rstrip(";")};')
        salida.append(f'revoke all on {v["nombre"]} from public, {", ".join(ROLES_SUPABASE)};')
        if v.get('permisos'):
            salida.append(v['permisos'])
        salida.append('')
    for vid in sorted(set(va) - set(vd)):
        aviso.append(f'vista {vid} (no existía en {nombre_destino}; queda)')

    # 3. Políticas de seguridad por fila.
    for pid, p in sorted(pd.items()):
        hoy = pa.get(pid)
        if hoy and hoy['def'] == p['def']:
            continue
        salida.append(f'-- Política {pid}.')
        salida.append(f'drop policy if exists {quote(p["nombre"])} on {p["tabla"]};')
        salida.append(p['def'] + ';')
        salida.append('')
    for pid in sorted(set(pa) - set(pd)):
        p = pa[pid]
        salida.append(f'-- Política {pid}: no existía en {nombre_destino}.')
        salida.append(f'drop policy if exists {quote(p["nombre"])} on {p["tabla"]};')
        salida.append('')

    # 4. Disparadores.
    for tid, t in sorted(dd.items()):
        hoy = da.get(tid)
        if hoy and hoy['def'] == t['def']:
            continue
        salida.append(f'-- Disparador {tid}.')
        salida.append(f'drop trigger if exists {quote(t["nombre"])} on {t["tabla"]};')
        salida.append(t['def'] + ';')
        salida.append('')
    for tid in sorted(set(da) - set(dd)):
        t = da[tid]
        salida.append(f'-- Disparador {tid}: no existía en {nombre_destino}.')
        salida.append(f'drop trigger if exists {quote(t["nombre"])} on {t["tabla"]};')
        salida.append('')

    columnas_nuevas = sorted(set(x['id'] for x in actual['columnas']) - set(x['id'] for x in destino['columnas']))
    columnas_faltan = sorted(set(x['id'] for x in destino['columnas']) - set(x['id'] for x in actual['columnas']))

    encabezado = [
        f'-- Vuelta de la lógica de la base a {nombre_destino}.',
        '-- Armado por scripts/vuelta/preparar_vuelta.py. Ver VERSIONES.md antes de aplicarlo.',
        '--',
        '-- Qué hace: devuelve funciones, permisos de funciones, políticas, disparadores y vistas a como eran.',
        '-- Qué NO hace: no borra tablas, columnas ni filas. Lo que se agregó después queda y la versión anterior no lo usa.',
        f'-- Migraciones de hoy que el destino no tenía: {", ".join(sorted(set(actual["migraciones"]) - set(destino["migraciones"]))) or "ninguna"}.',
        f'-- Cambios: {cambiadas} funciones, {len(salida) and sum(1 for l in salida if l.startswith("-- Política"))} políticas, '
        f'{sum(1 for l in salida if l.startswith("-- Disparador"))} disparadores, {sum(1 for l in salida if l.startswith("-- Vista"))} vistas.',
        '',
    ]
    pie = []
    if nuevas or aviso or columnas_nuevas:
        pie.append('-- Queda sin tocar (no existía en el destino, ninguna página de esa versión lo usa):')
        pie += [f'--   función {x}' for x in nuevas]
        pie += [f'--   {x}' for x in aviso]
        pie += [f'--   columna {x}' for x in columnas_nuevas]
    if columnas_faltan:
        # Una columna que el destino tenía y hoy no existe: la vuelta no la puede inventar sin perder el sentido de los datos.
        pie.append('-- ATENCIÓN: columnas que el destino tenía y hoy no existen (las funciones que las usan van a fallar):')
        pie += [f'--   {x}' for x in columnas_faltan]
    return '\n'.join(encabezado + salida + pie) + '\n', columnas_faltan


def main():
    if len(sys.argv) != 4:
        print(__doc__, file=sys.stderr)
        sys.exit(2)
    sql, faltan = armar(cargar(sys.argv[1]), cargar(sys.argv[2]), sys.argv[3])
    sys.stdout.write(sql)
    if faltan:
        print(f'Atención: {len(faltan)} columna(s) del destino ya no existen. Ver el final del archivo.', file=sys.stderr)


if __name__ == '__main__':
    main()
