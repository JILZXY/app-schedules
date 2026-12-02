# 09 — Una sola sesión por asignatura y día (H10)

## El problema que se vio en la generación

Jueves, grupo de 4.º (captura 2026-12-02):

- Cálculo de Varias Variables: bloque de 2 h + 1 h suelta, el
  mismo día. Es decir, 3 h de la misma asignatura en un día,
  partidas en dos bloques separados (2+1).
- El resto del día: Análisis y Diseño de Software 2 h, Inglés 4
  1 h, Ética Profesional 2 h. Total del día: 8 h.

Eso no es un error de la interfaz ni del importador. Es el
modelo: nada lo prohibía.

## Por qué el modelo lo permitió

### No existe esa restricción en el modelo vigente

Las duras vigentes son solo H1–H4 (`01-modelo-matematico.md`):

- H1 cobertura completa: `Σ_t x[e,t] = h_e`
- H2 un grupo, una clase por slot
- H3 un docente, una clase por slot
- H4 solo slots permitidos (`t ∈ F_e`)

No hay ninguna dura que diga "una asignatura, un solo bloque
por día".

### La H7 original sí lo habría impedido, pero se eliminó

En el primer diseño (`diseno-algoritmo-horarios.md` §2.3)
existía H7: máximo 2 h por día por asignatura. Con H7, Cálculo
(5 h) jamás habría tenido 3 h un jueves.

El 2026-11-28 21:43 Jeshua decidió que el bloque puede ser de
1 o de más de 2 h, y que el bloque de 2 h es preferencia
absoluta pero blanda. Por eso en §12.1 se eliminaron H7/H8
como duras. Esa eliminación quitó, sin querer, la única regla
que impedía dos bloques de la misma asignatura en un día.

### El objetivo tampoco lo distingue

El objetivo penaliza el **tamaño** del bloque, no el **número
de bloques por día**:

- Bloque de 2 h: 0
- Bloque de 1 h: 1.000
- Bloque de 3 h: 300
- Bloque de 4+ h: 500

Cálculo tiene 5 h. Sus dos repartos tienen el mismo coste
de bloques:

- 2+1 el jueves y 2 otro día: un bloque de 2 (0) + una suelta
  (1.000) + un bloque de 2 (0) = 1.000
- 2 un día, 2 otro día y 1 un tercer día: exactamente lo mismo,
  1.000

Para el solver, partir la asignatura en dos bloques el mismo
día cuesta lo mismo que repartirla en tres días. Solo huecos
y balance podían desempatar, y en un jueves de 8 h no hay
hueco que desempatar. Por eso lo hizo sin "ver" nada malo.

Tampoco hay ningún KPI que cuente "bloques divididos por día",
así que la generación se veía bien en los KPIs aunque el
jueves quedara así.

## Decisión propuesta: H10 (dura)

> **H10 — Una sola sesión por encuentro y día.** Las horas de
> un encuentro `e` en un día `d` forman un único bloque
> consecutivo. No puede haber dos bloques de la misma
> asignatura el mismo día, ni siquiera 2+1 ni 1+1.

Formalización en CP-SAT, para cada encuentro `e`, día `d`
y hora `h = 1..6`:

```
x[e,d,h] + x[e,d,h+2] − 1 ≤ x[e,d,h+1]
```

En palabras: si la asignatura está en la hora `h` y en la
hora `h+2`, también tiene que estar en la `h+1`. Esa
implicación prohíbe el patrón 1-0-1. Por sí sola no prohíbe
separaciones más largas (por ejemplo 1-0-0-1), así que el
modelo también propaga la misma condición entre pares de horas
más alejados para exigir que todas las horas intermedias estén
ocupadas. No prohíbe un bloque de 3 h seguidas (1-1-1), que
sigue siendo válido pero penalizado como bloque de 3 (300).

Efectos:

- Cálculo 5 h solo puede repartirse como 2+2+1 en tres días
  distintos, o 3+2 en dos días, o 5 en un día (penalizado
  como bloque de 4+), pero nunca 2+1 el mismo día.
- No cambia H1–H4 ni el objetivo. Solo añade una dura más.
- No cambia los datos de entrada ni la interfaz, salvo el
  diagnóstico de infactibilidad (ver abajo).

## Riesgo y salvaguarda

H10 es dura, así que puede volver infactible una instancia
que antes era factible, si la disponibilidad del docente
obliga a partir la asignatura. Ejemplo: un docente que solo
puede 1 h por la mañana y 1 h por la tarde un día concreto.

Salvaguarda, en orden:

1. Si el solver devuelve INFEASIBLE después de añadir H10,
   el diagnóstico debe decir qué encuentro y qué día lo
   causan, y cuántos slots le faltan. No un "no se pudo"
   genérico.
2. Si eso pasa en datos reales, la salida es ampliar la
   disponibilidad de ese docente ese día (desmarcar menos
   casillas) o bajar esa asignatura a otro día, no quitar H10.
3. Solo si un caso real lo exige, H10 pasaría a blanda con
   peso 800 (por debajo de la hora suelta 1.000, por encima
   del hueco 100), y se registraría como excepción en el
   informe de la generación.

## KPI nuevo

| KPI | Definición | Meta |
|---|---|---|
| Bloques divididos por día | nº de pares `(e, d)` con las horas de `e` en `d` partidas en 2 o más bloques | 0 |

Si este KPI es 0, el problema de la captura no vuelve a
ocurrir. Se añade al informe de la generación, junto a los
KPIs de `01-modelo-matematico.md`.

## Prompt para la IA de Jeshua

```text
Añade la restricción dura H10 al solver, según
ide-context/09-una-sola-sesion-por-dia.md.

Regla: las horas de un encuentro e en un día d forman un
único bloque consecutivo. No puede haber dos bloques de la
misma asignatura el mismo día (ni 2+1, ni 1+1, ni 2+2
separados). Un bloque de 3 h seguidas sigue siendo válido,
solo se penaliza como bloque de 3 en el objetivo.

En solver/modelo.py, para cada encuentro e, día d y hora
h = 1..6, añade: x[e,d,h] + x[e,d,h+2] - 1 <= x[e,d,h+1].
No toques H1-H4 ni los pesos del objetivo.

Añade el KPI "Bloques divididos por día" al informe de la
generación (meta 0) y, si el solver devuelve INFEASIBLE por
H10, el diagnóstico debe decir qué encuentro y qué día lo
causan.

Criterio de aceptación: regenera con los datos dummy
(Horarios-dummy-realista-sin09.xlsx, 9 grupos, 63
encuentros). Ningún grupo debe tener dos bloques de la misma
asignatura en un mismo día; el jueves de 4.º ya no debe
mostrar Cálculo de Varias Variables en 2+1. El KPI de
bloques divididos debe ser 0.
```

**Commit sugerido:** `fix: una sola sesión por asignatura y día (H10)`
