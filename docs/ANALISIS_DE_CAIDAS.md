# Análisis después de una caída (sin culpables)

Como lo hacen Google, Atlassian y GitHub: después de cada caída o falla que afectó el trabajo, se escribe qué pasó para
que no vuelva a pasar. **No se busca a quién culpar** sino qué parte del sistema o del proceso dejó que pasara: si una
persona pudo equivocarse, el tablero tendría que haberlo impedido o avisado.

## Cuándo se escribe

- La página o la base estuvieron caídas más de 15 minutos en horario de trabajo.
- Se perdió, se duplicó o quedó mal un dato del trabajo (aunque se haya arreglado).
- Se gastó más de la mitad del presupuesto de errores del mes (MANTENIMIENTO.md, "Metas").
- Cualquier otra cosa que la persona a cargo crea que vale la pena.

Se escribe dentro de la semana, como aviso de GitHub con la plantilla **"Análisis de una caída"** (Issues → New issue).
Lleva unos 30 minutos. Se repasa en la auditoría mensual.

## Qué lleva

1. **Resumen:** qué pasó, en dos líneas, para alguien que no estuvo.
2. **Impacto:** quiénes y qué no pudieron hacer, desde cuándo hasta cuándo (hora de Argentina), y si se perdió o cambió algún dato.
3. **Línea de tiempo:** cuándo empezó, cuándo se notó y cómo (aviso de Better Stack, de GitHub, alguien llamó), qué se probó y cuándo volvió.
4. **Causa:** la de fondo, con los cinco porqués (no "alguien tocó algo", sino por qué el sistema dejó que eso rompiera).
5. **Qué anduvo bien:** lo que ayudó a que durara poco.
6. **Qué cambiamos:** cada acción con responsable y fecha. Se cargan también en **Mejoras** del tablero.

## Reglas

- Se escribe sobre sistemas y procesos, nunca sobre personas: "el aviso no llegó porque…", no "X no vio el aviso".
- Los datos y horarios salen de los registros (Supabase → Logs, Actions, Better Stack), no de la memoria.
- Si falta una pieza para saber la causa (un registro que no existe), esa pieza es una de las acciones.
