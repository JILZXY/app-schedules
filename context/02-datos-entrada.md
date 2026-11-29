# 02 — Datos de entrada

## Entidades

```
Grupo      { id, programa (PE), periodo, letra }
           id = PE + "." + Periodo + "." + Letra   (ej. IT2iD.01.A)
Asignatura { id, nombre, color, periodos: int[] }
Docente    { id, nombre, contrato (PTC|PA, informativo), correo?, color }
Encuentro  { id, grupo_id, asignatura_id, docente_id, horas_semanales }
Disponibilidad { docente_id | asignatura_id | grupo_id, dia (1..5), hora (1..8) }
```

- `Periodo` es el grado/cuatrimestre (`01`, `04`, `07`…). Es campo **obligatorio** del grupo.
- `Asignatura.periodos` es la lista de periodos en los que se imparte. En el ejemplo, cada asignatura tiene un solo periodo.
- `Docente` y `Asignatura` tienen un `color` asignado automáticamente al registrarse (siguiente color libre de la paleta) y cambiable en su ficha. No hay fotos de docentes: se identifican por iniciales con su color.
- Los comentarios en texto libre del formulario de disponibilidad se guardan como campo informativo en la ficha del docente. **No entran al solver.**

## Exclusividad por grado (periodo)

Verificado en el archivo de ejemplo: **ninguna asignatura aparece en más de un periodo**.

- Física, Fundamentos Matemáticos, Inglés 1: solo `IT2iD.01`.
- Seguridad Informática, Fundamentos de Inteligencia Artificial, Inglés 6: solo `IT2iD.07`.

La exclusividad no es una restricción aparte. Está en la definición de los encuentros: el solver solo crea `x[e,t]` para encuentros que existen. Como no existe el encuentro `(IT2iD.04.A, Física)`, Física no puede aparecer en 4.º por construcción. Un encuentro solo es válido si `periodo(grupo) ∈ periodos(asignatura)`; si no, se marca "No corresponde al periodo", aparece en Verificar y el generador no lo coloca.

Si una asignatura se impartiera en dos grados, habría encuentros en ambos; el nombre es el mismo, el encuentro es distinto por grupo. El periodo en la interfaz sirve para navegar y filtrar, no es una regla del solver.

## Disponibilidad generalizada: la máscara F_e

Cada encuentro tiene slots permitidos:

```
F_e = avail_docente[d_e] ∩ avail_materia[e] ∩ avail_grupo[g_e]
```

En la interfaz, cada una de esas disponibilidades es una cuadrícula 5×8 para marcar/desmarcar. Si una materia solo puede darse Lun–Mié de 08:00 a 12:00, se desmarcan las demás casillas. Exactamente igual que la disponibilidad del docente.

## Importación .xlsx / .csv (offline, en local)

Tres cargas, en un solo `.xlsx` con varias hojas o en archivos separados:

| Carga | Hoja en el ejemplo | Columnas |
|---|---|---|
| Encuentros | `GRUPO_ASIG` | `PE`, `PERIODO`, `GRUPO`, `ASIGNATURA`, `NOMBRE COMPLETO` (docente), `# HS`, `DOCENTE.CONTRATO` |
| Docentes + disponibilidad | `Copia de Respuestas de formular` | Apellidos, Nombre, correo, `DISPONIBILIDAD [Lunes..Viernes]`, `HD`, `HA`, `Holgura`, comentarios |
| Catálogos | Derivados o CSV propio | Grupo: `PE, PERIODO, GRUPO`; Asignatura: `NOMBRE` (+ color opcional); Docente: `NOMBRE, CONTRATO` (+ color opcional) |

Reglas de importación (obligatorias):

1. **Vista previa antes de guardar.** Al elegir el archivo: hoja detectada, filas leídas, válidas y con error, con motivo por fila. Nada se guarda hasta pulsar "Importar". Un error bloqueante impide importar esa carga (todo o nada).
2. **Mapeo de columnas.** Se propone por nombre de encabezado y el usuario lo corrige. Normalizar encabezados antes de mapear: quitar puntos, espacios y mayúsculas/minúsculas; aceptar variantes (`ASIGNATURA`, `ASIGNATURA1`, `MATERIA`; `PERIODO`, `GRADO`, `CUATRIMESTRE`).
3. **Normalización de nombres.** Mayúsculas, acentos y espacios dobles se normalizan para emparejar. `MARÍA DEL CARMEN MIJANGOS CÓRDOVA` y `María del Carmen Mijangos Córdova` son el mismo docente.
4. **Disponibilidad desde texto.** Cada celda `DISPONIBILIDAD [Lunes]` es una lista de intervalos (`08 - 09, 09 - 10, 12 - 13`). Se parsea a la máscara 5×8. Intervalo fuera de 08:00–16:00 o mal formado = error de fila. Celda vacía = día no disponible.
5. **CSV.** Detectar separador (`,` o `;`) y codificación (UTF-8 / Latin-1).
6. **Plantillas descargables** `.xlsx` y `.csv` con los encabezados exactos, desde la pantalla de Importar.
7. **Re-importar no duplica.** Clave de encuentro: `(PE, PERIODO, GRUPO, ASIGNATURA)`. Clave de docente: nombre normalizado. Re-importar actualiza y muestra qué cambió (nuevas, actualizadas, eliminadas solo si el usuario lo confirma).
8. **El lector de .xlsx no depende de internet.** El `.xlsx` se lee en local (es un ZIP con XML). Ninguna librería por CDN. Un `.xls` antiguo muestra un mensaje para guardarlo como `.xlsx` o `.csv`.
9. **Exportar es el inverso.** Horario generado a `.xlsx` (una hoja por grupo, o una hoja con todas las celdas) y `.csv` por grupo/docente/asignatura, además de PDF. El formato de exportación de encuentros es el mismo que el de importación.

## Validaciones en la importación

- Encuentro: grupo, asignatura, docente y horas 1–8 obligatorios.
- Grupo: `PE` y `PERIODO` obligatorios.
- Docente con carga: al menos un slot disponible; si no, queda pendiente y el pre-chequeo lo señala. No se inventa disponibilidad.
- `Σ horas de un grupo ≤ 40`; `horas del docente ≤ slots disponibles`.
- Colores: al importar un docente o asignatura nueva, siguiente color libre de la paleta; si el archivo trae color, se respeta.
