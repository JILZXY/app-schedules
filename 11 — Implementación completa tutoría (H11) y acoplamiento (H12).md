# 11 — Implementación completa: tutoría (H11) y acoplamiento (H12)

## Estado y cómo usar este archivo

Este archivo **sustituye al 10** como guía de implementación.
El 10 no se implementó. Este 11 es la versión completa y
actualizada, autocontenida: tu IA solo necesita este archivo
(más los archivos que aquí se citan) para implementar las
dos funcionalidades nuevas.

Qué ya está hecho y qué falta:

- **H10 (una sola sesión por asignatura y día) ya está en el
  código** (`solver/modelo.py`, commit `f48237c`), con su KPI
  en la interfaz. No hay que volver a implementarla.
- **Falta implementarla en la app instalada**: el `.exe`
  empaquetado sigue siendo viejo. Eso se resuelve con **un
  solo rebuild al final**, después de implementar H11 y H12
  (ver sección 11.4). No se rebuilda después de cada
  funcionalidad.
- **Falta implementar H11 (tutoría) y H12 (acoplamiento)**,
  que son las dos funcionalidades nuevas de este archivo.

Orden de trabajo: primero el Prompt 1 (H11), luego el
Prompt 2 (H12) y al final el Prompt 3 (un solo rebuild +
verificación de todo junto). No avanzar de prompt sin
cumplir su aceptación.

## 11.1 Tutoría grupal: H11 (dura)

### Regla

> La tutoría grupal no puede ser la primera ni la última
> **clase** del día de su grupo.

No es la hora 1 (08:00) ni la hora 8 (15:00) del reloj. Es
la primera o la última clase ocupada de ese día, sea a la
hora que sea. Ejemplos:

- Si el grupo ese día empieza a las 10:00, una tutoría a
  las 10:00 está prohibida (es su primera clase).
- Si el grupo ese día termina a las 14:00, una tutoría a
  las 13:00–14:00 está prohibida (es su última clase).
- Una tutoría a las 11:00 está permitida si hay otra clase
  antes (10:00) y otra después (12:00) ese día.

La hora 1 y la hora 8 quedan prohibidas automáticamente
por esta regla (a la hora 1 no hay nada antes, a la hora 8
no hay nada después), pero la regla es más fuerte que
quitar solo esas dos horas.

### Formalización

Sea `e` una tutoría del grupo `g`, día `d`, hora `h`. Para
que pueda ir en `h`, tiene que haber al menos otra clase
del grupo (que no sea la propia tutoría) antes y otra
después ese día:

```
H11: ∀ e tutoría, ∀ d, ∀ h:
  x[e,d,h] ≤ Σ_{h'<h, e'≠e, grupo(e')=g} x[e',d,h']
  x[e,d,h] ≤ Σ_{h''>h, e'≠e, grupo(e')=g} x[e',d,h'']
```

Equivalente: `primera_clase[g,d] < h < última_clase[g,d]`.
Las sumas son sobre las `x` de los demás encuentros del
grupo, que ya existen en el modelo. No usar la ocupación
`o[g,d,h]` tal cual, porque incluiría a la propia tutoría.

Consecuencia: una tutoría solo puede ir en un día donde el
grupo tenga al menos 3 clases contando la tutoría (una
antes, la tutoría, una después). El solver la moverá a otro
día si un día no cumple. Si ningún día cumple, el
diagnóstico debe decir qué tutoría y por qué.

### Dato nuevo

La tutoría es un encuentro normal (grupo–tutor–1 h por
semana, o las horas que tenga). Solo hay que poder marcar
qué encuentros son tutoría. Hoy no existe ese dato en
ningún sitio: no hay ninguna referencia a "tutoría" en
`solver/`, en el esquema SQLite ni en el frontend.

- Nuevo campo en el encuentro: `es_tutoria` (booleano, por
  defecto `false`). Alternativa equivalente: campo `tipo`
  en la asignatura con valor `TUTORIA`. Elegir una de las
  dos, no las dos.
- En la ficha del encuentro (o de la asignatura, según la
  opción elegida), un checkbox "Es tutoría grupal".
- En la importación, columna opcional `TIPO` con valor
  `TUTORIA`. Detectar por nombre "TUTORÍA" solo como ayuda,
  nunca como única vía.
- El campo viaja en el JSON al solver: campo nuevo en
  `SolverEncuentroInput` (`generar.rs`) y en
  `packages/shared-types/schema.json`.
- Columna en la base de datos: migración en
  `apps/desktop/src-tauri/src/db/schema.sql`.

### Dónde va cada cambio

| Cambio | Archivo |
|---|---|
| Campo `es_tutoria` en la base | `apps/desktop/src-tauri/src/db/schema.sql` (migración) |
| Campo en el JSON del solver | `packages/shared-types/schema.json`, `apps/desktop/src-tauri/src/commands/generar.rs` (`SolverEncuentroInput`) |
| Regla H11 en el solver | `solver/modelo.py` |
| Pre-chequeo / diagnóstico | `solver/validacion.py` |
| Checkbox en la ficha | `apps/desktop/src/features/datos/` |
| Columna opcional en importación | `solver/importador.py` |
| Validación en caliente | `apps/desktop/src/features/horarios/` |

### Validación en caliente

Al mover una tutoría a mano, la interfaz debe rechazar el
movimiento si ese slot sería la primera o la última clase
ocupada de ese día, con el motivo "La tutoría no puede ser
la primera ni la última clase del día". Eso se calcula con
las demás celdas de ese día en el borrador, no con la hora
del reloj.

### Aceptación de H11

Con un encuentro de tutoría de 1 h marcado como tal,
genera un horario y verifica que la tutoría nunca queda
como primera ni como última clase ocupada de ningún día
(incluido un día que empiece a las 10:00 o termine a las
14:00), y que moverla a mano a un slot que sería primera o
última clase se rechaza.

## 11.2 Acoplamiento a otros grados/cuatris: H12 (dura)

### Qué significa "acoplarse"

Mensajes del docente Carlos Alberto Díaz Hernández:

- "03. Cálculo Integral debe acoplarse a alguno de los quintos"
- "03. Programación Orientada a Objetos debe acoplarse a alguno de los quintos"
- "04. Inglés 4 debe acoplarse a alguno de los quintos"

Y su aclaración: esas asignaturas están pensadas para que
las cursen estudiantes de quinto que no han aprobado esas
asignaturas. Por eso quedan en el horario que el grupo
tiene libre.

Es decir: **una materia de un grado (p. ej. 3.º) se imparte
una sola vez, en un hueco libre del horario de un grupo de
otro grado (p. ej. 5.º), para que los estudiantes rezagados
de ese grupo puedan asistir sin chocar con sus propias
clases.**

### Qué NO es

- No es crear dos encuentros (uno en 3.º y otro en 5.º):
  eso duplicaría la carga del docente, y H3 lo prohibiría
  si coincidieran en hora, o haría dar la misma clase dos
  veces si no coincidieran.
- No es que la materia "también se considere en los otros
  grados" como asignatura propia del grado: sigue siendo
  una asignatura de 3.º, con sus horas y su docente; solo
  su horario se coordina con el grupo de 5.º.

### Formalización

Cada encuentro `e` puede tener, opcionalmente, un **grupo
anfitrión** `g_host` (nullable, por defecto sin
acoplamiento). Regla:

```
H12: ∀ t:  x[e,t] + o[g_host,t] ≤ 1
```

En palabras: en ningún slot puede haber a la vez la clase
acoplada y una clase del grupo anfitrión. El solver buscará
que la clase caiga justo en uno de los huecos libres del
anfitrión.

Por qué no basta con una máscara `F_e`: el horario del
grupo anfitrión también se está generando en la misma
corrida, así que sus huecos libres no se conocen antes de
resolver. Es una restricción **entre dos grupos**, no un
dato de entrada fijo. (Excepción: si el horario del
anfitrión ya estuviera publicado y fijo, bastaría con
recortar `F_e` a sus huecos; pero en la generación conjunta
hace falta H12.)

Regla adicional, que se deriva de lo anterior: dos clases
acopladas distintas al mismo anfitrión tampoco pueden
coincidir en el mismo slot (los mismos alumnos no pueden
estar en dos clases a la vez):

```
∀ e1, e2 acoplados al mismo g_host, ∀ t:  x[e1,t] + x[e2,t] ≤ 1
```

### En el horario del anfitrión, esa hora se sigue viendo vacía

H12 **no crea ninguna celda en el grupo anfitrión**: en la
base de datos solo existe una celda, la del encuentro en su
grupo de origen. En la cuadrícula del grupo de 5.º, ese
slot **se sigue viendo vacío** (sin clase propia), y su
total de horas no cambia.

"Vacío" ahí significa "sin clase propia del grupo", no "los
alumnos están libres": en esa hora los rezagados están
asistiendo a la clase acoplada. Por eso en la vista del
anfitrión ese slot lleva solo una marca tenue, por ejemplo
"Acople: Cálculo Integral (3.º)", solo como nota visual,
sin contar horas ni crear celda. Si no se marca, un
coordinador podría verlo libre y pensar que ahí cabe otra
cosa.

### Dato nuevo

- Nuevo campo en el encuentro: `grupo_acoplado_id`
  (nullable, referencia a `grupos`).
- En la ficha del encuentro, un desplegable "Acoplar a
  grupo (opcional)" con los grupos de otros periodos.
  En la v1, **el coordinador elige un solo anfitrión** en
  el desplegable ("alguno de los quintos": hay tres grupos
  de 5.º, A, B y C, y basta con uno). Que el solver eligiera
  solo el anfitrión entre varios sería una variable más y
  complica el modelo y el diagnóstico, sin aportar nada
  mientras el coordinador sepa qué grupo tiene a los
  rezagados. Si en el futuro hiciera falta, se generaliza
  el campo a una lista de anfitriones candidatos y el solver
  elige uno; eso es una segunda fase, no la v1.
- En la importación, columna opcional `GRUPO_ACOPLADO`
  con el id del grupo (p. ej. `IT2iD.05.A`).
- El campo viaja en el JSON al solver: campo nuevo en
  `SolverEncuentroInput` (`generar.rs`) y en
  `packages/shared-types/schema.json`.
- Columna en la base de datos: migración en
  `apps/desktop/src-tauri/src/db/schema.sql`.

### Generalización futura (ya prevista)

La regla no es solo para los quintos: el campo es genérico
(grupo de origen cualquiera → anfitrión cualquiera, de
cualquier periodo). Sirve igual para un 2.º acoplado a un
4.º, o un 7.º acoplado a un 9.º. No hay nada en H12 que
mencione "quinto". Cuando en el futuro se necesite otro
acoplamiento, basta con rellenar el campo en ese encuentro.

### Pre-chequeo

En `solver/validacion.py`, antes de resolver:

- El anfitrión debe ser distinto del grupo de origen.
- `40 − carga(anfitrión) ≥ h_e` (tiene que tener
  suficientes huecos libres en la semana).
- No puede haber ciclos (A acoplado a B y B acoplado a A,
  ni cadenas que se cierren).
- Si el anfitrión ya tiene esa misma asignatura como
  encuentro propio, avisar: probablemente es un error de
  carga.

### Dónde va cada cambio

| Cambio | Archivo |
|---|---|
| Campo `grupo_acoplado_id` en la base | `apps/desktop/src-tauri/src/db/schema.sql` (migración) |
| Campo en el JSON del solver | `packages/shared-types/schema.json`, `apps/desktop/src-tauri/src/commands/generar.rs` (`SolverEncuentroInput`) |
| Regla H12 en el solver | `solver/modelo.py` |
| Pre-chequeo / diagnóstico | `solver/validacion.py` |
| Desplegable en la ficha | `apps/desktop/src/features/datos/` |
| Columna opcional en importación | `solver/importador.py` |
| Insignia y marca tenue en la cuadrícula | `apps/desktop/src/features/horarios/` |

### Validación en caliente

En la cuadrícula, la clase acoplada se muestra en su grupo
de origen con la insignia "Acoplada a IT2iD.05.A". En la
vista del anfitrión, ese slot se sigue viendo vacío, con
solo la marca tenue "Acople: <asignatura> (<grupo
origen>)". La validación en caliente debe rechazar mover la
clase acoplada a un slot ocupado por el anfitrión, y
rechazar mover una clase del anfitrión a un slot ocupado
por una clase acoplada a él.

### Aceptación de H12

Crea un encuentro de Cálculo Integral (3.º, 5 h) acoplado
a IT2iD.05.A y genera el horario. La clase solo debe
aparecer en slots donde el grupo 05.A no tiene clase, y
debe aparecer una sola vez (un solo encuentro, un solo
docente, una sola hora), no duplicada en los dos grupos.
En la vista de 05.A, esos slots se siguen viendo vacíos
(sin horas sumadas), con solo la marca tenue del acople.

## 11.3 Lo que NO cambia

- H1–H4 no cambian. H10 no cambia (ya está en el código).
- El objetivo no cambia (bloques de 2 h, huecos, balance).
- La clase acoplada no suma horas al anfitrión. La tutoría
  no cambia de horas ni de docente.
- No se crean dos encuentros para un acople. No se toca el
  rediseño de la interfaz (08) ni los READMEs.

## 11.4 Regeneración del .exe: UNA sola vez, al final

**Regla de este archivo: el .exe se regenera una sola vez,
después de implementar TODAS las nuevas funcionalidades
(H11 y H12). No se regenera después de cada funcionalidad.**

Motivo, verificado en el repo: la app prefiere siempre el
`.exe` empaquetado (`apps/desktop/src-tauri/src/files.rs`,
`locate_packed_solver_exe`) y solo usa el `solver.py` de
Python si no encuentra ningún `.exe`, incluso en
desarrollo (`npm run tauri dev`). Cambiar `modelo.py` no
actualiza la app instalada. Por eso las pruebas hechas con
el `.exe` viejo no prueban el código nuevo, y por eso un
rebuild por funcionalidad sería trabajo repetido: cada
rebuild empaqueta el solver completo con PyInstaller y cada
`.msi` obliga a reinstalar.

Flujo completo, una sola vez al final:

```
solver/modelo.py  (H11 + H12 ya implementadas en código)
      ↓  scripts/build-solver.ps1  (PyInstaller)
apps/desktop/src-tauri/resources/horarios-solver/horarios-solver.exe
      ↓  npm run tauri build  (nuevo .msi)
instalación en Windows  (nuevo .exe dentro del .msi)
```

Durante la implementación, si tu IA quiere probar el
código Python antes del rebuild final, que ejecute el
solver directamente con el Python del entorno virtual
(`solver/.venv`) sobre `solver.py`, no con la app, porque
la app seguiría usando el `.exe` viejo. Las pruebas con la
app solo valen después del rebuild final.

## 11.5 Prompts para la IA (en orden)

Copia y pega un prompt a la vez, en orden. No avanzar sin
cumplir la aceptación del prompt anterior. No hacer el
rebuild hasta el Prompt 3.

### Prompt 1 — Tutoría (H11)

```text
Implementa la restricción H11 (tutoría grupal), según
ide-context/11-tutoria-acoplamiento-implementacion.md,
sección 11.1. No toques H1-H4, H10, H12 ni el objetivo.

1. Añade el campo es_tutoria (booleano, por defecto false)
   al encuentro: columna en la base de datos (migración en
   schema.sql), campo en el JSON del solver (schema.json y
   SolverEncuentroInput en generar.rs) y checkbox "Es
   tutoría grupal" en la ficha del encuentro. En la
   importación, acepta la columna opcional TIPO con valor
   TUTORIA.
2. En solver/modelo.py, H11 dura: para cada encuentro con
   es_tutoria, día d y hora h, añade x[e,d,h] <= suma de x
   de los demás encuentros del grupo en horas anteriores a
   h ese día, y x[e,d,h] <= suma de x de los demás
   encuentros del grupo en horas posteriores a h ese día.
   No implementes la versión vieja de quitar solo la hora
   1 y la 8: es insuficiente, la tutoría no puede ser la
   primera ni la última CLASE del día, sea a la hora que
   sea. Si ningún día cumple, el diagnóstico debe decir
   qué tutoría y por qué.
3. En la interfaz, la validación en caliente debe rechazar
   mover una tutoría a un slot que sería la primera o la
   última clase ocupada de ese día, con el motivo "La
   tutoría no puede ser la primera ni la última clase del
   día".

No regeneres el .exe todavía: el rebuild es una sola vez
al final, en el Prompt 3, después de H12.

Criterio de aceptación: con un encuentro de tutoría de 1 h
marcado como tal, el solver (ejecutado directamente con el
Python del entorno virtual, no con la app) genera un
horario donde la tutoría nunca queda como primera ni como
última clase ocupada de ningún día, incluido un día que
empiece a las 10:00 o termine a las 14:00.
```

**Commit sugerido:** `feat: H11, la tutoría no puede ser primera ni última clase del día`

### Prompt 2 — Acoplamiento (H12)

```text
Implementa el acoplamiento a otros grados (H12), según
ide-context/11-tutoria-acoplamiento-implementacion.md,
sección 11.2. No toques H1-H4, H10, H11 ni el objetivo.

1. Añade el campo grupo_acoplado_id (nullable, referencia
   a grupos) al encuentro: columna en la base de datos
   (migración en schema.sql), campo en el JSON del solver
   (schema.json y SolverEncuentroInput en generar.rs) y
   desplegable "Acoplar a grupo (opcional)" en la ficha
   del encuentro. En la importación, acepta la columna
   opcional GRUPO_ACOPLADO con el id del grupo
   (ej. IT2iD.05.A).
2. En solver/modelo.py, H12 dura: para cada encuentro con
   anfitrión, para cada slot t: x[e,t] + suma de x[e',t]
   de los encuentros del anfitrión <= 1. Además, dos
   encuentros acoplados al mismo anfitrión no pueden
   coincidir en el mismo slot. La clase acoplada no suma
   horas al anfitrión.
3. En validacion.py, pre-chequeo: anfitrión distinto del
   grupo de origen; 40 - carga(anfitrión) >= h_e; sin
   ciclos de acoplamiento; avisar si el anfitrión ya
   tiene esa asignatura como encuentro propio.
4. En la interfaz, la clase acoplada se muestra en su
   grupo de origen con la insignia "Acoplada a <grupo>",
   y en la vista del anfitrión ese slot se sigue viendo
   vacío (sin celda propia ni horas sumadas), con solo
   una marca tenue "Acople: <asignatura> (<grupo origen>)".
   La validación en caliente rechaza moverla a un slot
   ocupado por el anfitrión.

No regeneres el .exe todavía: el rebuild es una sola vez
al final, en el Prompt 3.

Criterio de aceptación: con un encuentro de Cálculo
Integral (3.º, 5 h) acoplado a IT2iD.05.A, el solver
(ejecutado directamente con el Python del entorno virtual,
no con la app) genera un horario donde la clase solo
aparece en slots donde el grupo 05.A no tiene clase, y
aparece una sola vez, no duplicada en los dos grupos.
```

**Commit sugerido:** `feat: H12, acoplamiento de una materia al horario libre de otro grupo`

### Prompt 3 — Un solo rebuild del .exe y verificación final

```text
Rebuild único del solver y verificación final de H10, H11
y H12 juntas, según ide-context/11-tutoria-acoplamiento-
implementacion.md, sección 11.4. Este es el único rebuild
del .exe de toda la implementación.

1. Corre scripts/build-solver.ps1 en Windows. Debe
   regenerar apps/desktop/src-tauri/resources/horarios-
   solver/horarios-solver.exe desde el solver/modelo.py
   actual (que ya contiene H10, H11 y H12). El script ya
   hace un smoke test del binario; si falla, no sigas.
2. Corre npm run tauri build en apps/desktop y reinstala
   el .msi generado en la máquina de pruebas.
3. En la app reinstalada, importa
   Horarios-dummy-realista-sin09.xlsx (9 grupos, 63
   encuentros) y genera un horario nuevo, sin pins ni
   ediciones manuales. Luego repite la generación con
   una tutoría marcada y con un encuentro acoplado a
   IT2iD.05.A.

Criterio de aceptación, todo junto en la app reinstalada:
- KPI "Bloques divididos por día" en 0, y ningún grupo con
  dos bloques de la misma asignatura en un mismo día (H10).
- La tutoría nunca queda como primera ni como última clase
  ocupada de ningún día (H11).
- La clase acoplada solo aparece en slots donde el grupo
  05.A no tiene clase, aparece una sola vez, y en la vista
  de 05.A esos slots se siguen viendo vacíos, con solo la
  marca tenue del acople (H12).
Si algo de esto falla, el binario que se ejecutó puede
seguir siendo el viejo: revisa la fecha de
horarios-solver.exe en resources/ y en la instalación, y
vuelve a hacer el paso 1. No hagas un segundo rebuild por
cada funcionalidad que falle: corrige el código y repite
este Prompt 3 una sola vez por corrección.
```

**Commit sugerido:** `chore: rebuild del solver con H10, H11 y H12 y nuevo .msi`
