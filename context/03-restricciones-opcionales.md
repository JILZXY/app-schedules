# 03 — Restricciones opcionales

## Principio

Toda restricción opcional es un parámetro que puede estar vacío (`null` = no existe). El generador del modelo solo emite la restricción cuando el campo tiene valor. Una asignatura sin condiciones se comporta exactamente como en el modelo base (`01-modelo-matematico.md`). Ninguna opcional cambia la variable de decisión `x[e,t]`.

Cada opcional tiene, además de su valor, un **modo**: `dura` (si no se cumple, no hay horario) o `blanda` (penalización en el objetivo, con su peso; la solución puede violarla y el informe dice cuántas veces). **Por defecto, toda opcional nueva nace blanda.** Solo se vuelve dura cuando el usuario confirma que sin ella el horario es inválido.

## El intervalo 2–4, generalizado como disponibilidad

El caso histórico era: una materia "podía darse en cualquier día disponible siempre y cuando esté en un intervalo de 2 a 4". Decisión cerrada: **no hay una restricción "intervalo 2–4" separada**. Se generaliza como disponibilidad (ver `02-datos-entrada.md`):

```
F_e = avail_docente[d_e] ∩ avail_materia[e] ∩ avail_grupo[g_e]
```

Si una materia solo puede darse ciertos días u horas, basta desmarcar el resto en la cuadrícula 5×8. Matiz: una máscara dice *cuándo* se puede dar la materia, no *cuántas horas seguidas* ese día. Esa parte la cubre el objetivo de bloques de 2 h (`01-modelo-matematico.md`), que penaliza la hora suelta. La combinación máscara + objetivo logra en la práctica lo que pedía el intervalo, sin una restricción dura nueva.

Si algún día hiciera falta el mínimo diario como regla dura, es la opcional O1 de abajo, pero **por defecto no existe**.

## Catálogo de opcionales (reserva, mismo patrón)

Todas son parámetros nullables por encuentro, asignatura, docente o grupo. Si son `null`, no se genera nada.

| # | Opcional | Parámetro(s) | Formalización |
|---|---|---|---|
| O1 | Carga diaria por asignatura | `min_horas_dia[e]`, `max_horas_dia[e]` | Con `y[e,d] = Σ_h x[e,d,h]` y `u[e,d] = 1 si se imparte ese día`: `min·u ≤ y ≤ max·u` |
| O2 | Días por semana por asignatura | `min_dias_semana[e]`, `max_dias_semana[e]` | `Σ_d u[e,d] ∈ [min, max]` |
| O3 | Tamaño de bloque | `min_bloque[e]`, `max_bloque[e]` | Nº de horas consecutivas de `e` en un día ∈ [min, max] |
| O4 | Días permitidos / prohibidos | `dias_permitidos[e]`, `dias_prohibidos[e]` | `x[e,t] = 0` fuera del conjunto (hoy cubierto por la máscara `F_e`) |
| O5 | Ventana horaria | `hora_min[e]`, `hora_max[e]` | `x[e,t] = 0` fuera de la ventana (hoy cubierto por la máscara `F_e`) |
| O6 | No en días consecutivos | `sin_dias_consecutivos[e]` | `u[e,d] + u[e,d+1] ≤ 1` |
| O7 | Separación mínima entre sesiones | `separacion_min_dias[e]` | Si `u[e,d] = 1`, entonces `u[e,d+1..d+k] = 0` |
| O8 | Mismo día que otra asignatura | `mismo_dia_que[e, e']` | `u[e,d] = u[e',d]` para todo `d` |
| O9 | Distinto día que otra asignatura | `distinto_dia_que[e, e']` | `u[e,d] + u[e',d] ≤ 1` |
| O10 | Precedencia en la semana | `antes_que[e, e']` | El primer día de `e` es anterior al primer día de `e'` |
| O11 | Slot fijo / prohibido | `slots_fijos[e]`, `slots_prohibidos[e]` | `x[e,t] = 1` / `= 0` (es el *pin* de la interfaz) |
| O12 | Carga diaria del docente | `max_horas_dia_docente[d]`, `max_dias_semana_docente[d]` | `Σ_t p[d,día,t] ≤ max` |
| O13 | Horas consecutivas del docente | `max_consecutivas_docente[d]` | Sin más de `k` horas seguidas de clase |
| O14 | Carga diaria del grupo | `min/max_horas_dia_grupo[g]` | `Σ_h o[g,d,h] ∈ [min, max]` |
| O15 | Día libre | `dia_libre[g]` / `dia_libre[d]` | `o[g,d,·] = 0` ese día |

## Validación previa con opcionales

Antes de llamar al solver, además del pre-chequeo de `01-modelo-matematico.md`:

1. `h_e ≤ max_horas_dia[e] · max_dias_semana[e]` y `h_e ≥ min_horas_dia[e] · min_dias_semana[e]` (si ambos existen).
2. Si `min_bloque[e] = max_bloque[e] = k`, `h_e` debe descomponerse en sumandos `k` (o la restricción pasa a blanda con aviso). Ejemplo: `k = 2` y `h_e = 7` es infactible como dura.
3. Slots factibles de `e` (disponibilidad ∩ días permitidos ∩ ventana) ≥ `h_e`.
4. O8/O9/O10 sin ciclos contradictorios.

Si algo falla, la respuesta es el diagnóstico exacto: qué encuentro, qué parámetro y por cuánto. Nunca un "no se pudo generar" genérico.
