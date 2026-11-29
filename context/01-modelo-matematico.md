# 01 — Modelo matemático

## Conjuntos y parámetros

```
G  = grupos de la carrera
A  = asignaturas
D  = docentes
T  = días × horas = {Lun..Vie} × {1..8}       (|T| = 40)
     hora 1 = 08:00–09:00, …, hora 8 = 15:00–16:00

E  = encuentros (grupo, asignatura) a programar
     e = (g, a) ∈ E
h_e       = horas semanales requeridas de e    (ej. 7, 6, 5, 4, 3)
d_e       = docente de e                       (único y fijo por encuentro)
g_e       = grupo de e
F_e ⊆ T   = slots permitidos del encuentro e   (ver 02-datos-entrada.md)
            F_e = avail_docente[d_e] ∩ avail_materia[e] ∩ avail_grupo[g_e]
```

## Variable de decisión

```
x[e,t] ∈ {0,1}   1 si el encuentro e se imparte en el slot t
```

Solo se crea la variable para `t ∈ F_e`. Un slot no permitido no existe en el modelo.

Variables auxiliares (derivadas de `x`):

```
o[g,t] ∈ {0,1}   1 si el grupo g tiene clase en t
p[d,t] ∈ {0,1}   1 si el docente d imparte clase en t
```

## Restricciones duras (obligatorias, sin excepción)

```
(H1) Cobertura completa:      ∀e ∈ E:  Σ_t x[e,t] = h_e
(H2) Un grupo, una clase:     ∀g, ∀t:  Σ_{e: grupo(e)=g} x[e,t] ≤ 1
(H3) Un docente, una clase:   ∀d, ∀t:  Σ_{e: d_e=d} x[e,t] ≤ 1
(H4) Slots permitidos:        x[e,t] = 0 para todo t ∉ F_e (por construcción)
```

No hay más restricciones duras en el modelo base. En particular **no** hay máximo duro de horas por día por asignatura ni máximo duro de horas consecutivas. Ver `03-restricciones-opcionales.md`.

## Pre-chequeo de factibilidad (antes de llamar al solver, sin excepción)

Si algo de esto falla, no se ejecuta el solver. Se devuelve el diagnóstico exacto.

1. Para cada docente `d`: `Σ_t avail[d,t] ≥ carga(d)`. Si no, indicar docente y horas que faltan.
2. Para cada encuentro `e`: `|F_e| ≥ h_e`. Si no, indicar encuentro y slots que faltan.
3. Para cada grupo `g`: `Σ_{e de g} h_e ≤ 40`.
4. Validaciones de opcionales, si las hay (ver `03-restricciones-opcionales.md`).

## Objetivo (optimización, en este orden)

Minimizar un coste ponderado. Los pesos son orientativos; lo que importa es el orden.

```
Minimizar  C = w_bloque·BLOQUE + w_gap·GAP + w_bal·BAL
```

### 1º — Bloques de 2 h (prioridad absoluta, blanda)

Descomponer las horas de cada encuentro en un día en bloques consecutivos máximos.

- Bloque de 2 h: penalización 0 (ideal).
- Bloque de 1 h: penalización máxima (hora suelta).
- Bloque de 3 h: penalización media.
- Bloque de 4+ h: penalización media-alta.

Solo se penalizan las horas sueltas por encima del mínimo inevitable: `h_e mod 2` para bloques de 2. Ejemplo: 7 h → reparto ideal 2+2+2+1, con una suelta inevitable que no se penaliza igual que una evitable. Un reparto 3+2+2 es peor que 2+2+2+1.

Pesos orientativos: bloque de 1 h = 1000, bloque de 3 h = 300, bloque de 4+ h = 500. Alternativa equivalente: optimización lexicográfica por etapas (primero maximizar bloques, fijar ese valor con tolerancia, después minimizar el resto).

### 2º — Minimizar huecos internos

Para cada grupo `g` y día `d`, con `first` = primer slot ocupado y `last` = último slot ocupado:

```
GAP[g,d] = (last − first + 1) − Σ_h o[g,d,h]
```

Huecos antes de `first` y después de `last` **no se penalizan**: son huecos en extremos, preferibles a los intermedios. Análogo para docentes con `p[d,t]`, con menor peso que para grupos, porque la salida primaria es el horario por grupo.

Peso orientativo: 100 por hueco-hora.

### 3º — Balance de carga entre días

Para cada grupo `g` y día `d`, `load[g,d] = Σ_h o[g,d,h]`. Penalizar la desviación respecto a la media del grupo (`total(g)/5`; 7 h en grupos completos) y los días vacíos en grupos completos. Análogo para docentes, con menor peso.

Peso orientativo: 20 por unidad de desviación.

## KPIs para evaluar una solución (lo que ve el usuario)

| KPI | Definición | Meta orientativa |
|---|---|---|
| % horas en bloques de 2 h | `2·Σ bloques de 2 / Σ h_e` | ≥ 85 % |
| Huecos internos por grupo-semana | media de `Σ_d GAP[g,d]` | ≤ 1 |
| Huecos internos por docente-semana | media de `Σ_d GAP[d,día]` | ≤ 2 |
| Horas sueltas evitables | sueltas por encima del mínimo teórico | 0 |
| Días vacíos en grupos completos | nº de `(g,d)` con `load = 0` | 0 |
| Gap de optimalidad del solver | `(mejor − cota)/mejor` | < 5 % o tiempo agotado con solución válida |

## Solver recomendado

Google OR-Tools CP-SAT, en dos fases: (1) factibilidad con límite 30–60 s; (2) optimización con límite 120–300 s configurable, guardando la mejor solución intermedia y su gap. Una heurística voraz (encuentros más difíciles primero, por número de slots factibles, no solo por carga) sirve solo como solución inicial (*hint*). Ver `05-stack-arquitectura.md` para cómo se ejecuta en local.
