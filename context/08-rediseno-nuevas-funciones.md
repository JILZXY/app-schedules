# 08 — Rediseño y nuevas funciones (calidad de vida)

## Alcance

Este documento es la especificación para el rediseño que Jeshua
sigue por el momento. No cambia el modelo matemático, el solver
ni el objetivo. Solo cambia lo visual y añade funciones de uso.

Los ejemplos de TikTok son solo referencia de conceptos, NO se
implementan tal cual: ni el globo 3D, ni las órbitas del mouse,
ni el revelado letra a letra, ni la burbuja rosa literal. Se
adaptan los conceptos a esta interfaz.

## 8.1 Periodo: ciclo escolar completo

- Un periodo es un **ciclo escolar completo**.
- En la universidad hay **3 cuatrimestres por año**.
- El historial guarda los horarios generados de **cada
  cuatrimestre**, no solo del actual.
- Cada cuatrimestre archivado guarda: los datos ingresados
  (grupos, asignaturas, docentes, encuentros, disponibilidad)
  y los horarios generados (versiones, la publicada y sus KPIs).
- Un archivo es de solo lectura: se puede ver y exportar, no
  editar ni regenerar sobre él. Para reutilizarlo, se restaura
  como borrador en el periodo activo.

## 8.2 Estilo y paleta

- Aplicar los tokens de `07-diseno-visual.md` (fondo `#FAF7F2`,
  barra superior y botón primario `#101E3C`, barra lateral de
  solo iconos de 64 px, tarjetas blancas con radio 16–20 px,
  celdas pastel, docentes con iniciales en círculo).
- Prohibido el azul Tailwind `#2563eb` y cualquier azul por
  defecto en toda la app.

## 8.3 Sin emojis en lo visual

- Ningún emoji en la interfaz: ni en botones, ni en títulos,
  ni en mensajes, ni en estados vacíos, ni en el manual.
- Los iconos son solo de `lucide-react`. Un icono por acción,
  siempre con texto al lado, nunca solo el icono para una
  acción destructiva.
- Si un texto actual tiene un emoji, se quita y se deja solo
  el texto (o el icono lucide que corresponda).

## 8.4 Animaciones suaves adaptadas (solo si no afectan el rendimiento)

Conceptos adaptados de los videos de referencia:

1. **Indicador deslizante (del video de pestañas):** en la
   barra lateral y en las pestañas Por grupo / Por docente /
   Por asignatura, un indicador que se desliza de una opción
   a otra con un ligero rebote de muelle. No es una burbuja
   rosa: usa el color de la app (`#101E3C`) y la forma de la
   barra. Dura ~200 ms.
2. **Entradas en fade + deslizamiento:** al cambiar de
   pantalla, el contenido entra con fade y un deslizamiento
   corto desde abajo (8 px). Dura ~200 ms.
3. **Entradas escalonadas:** en la cuadrícula y en las listas,
   las celdas/tarjetas aparecen escalonadas con un pop suave,
   con un retraso máximo total de 150 ms. No animar las 40
   celdas de golpe con retrasos largos.
4. **Hover con escala suave:** en tarjetas y botones, escala
   `1.02` al pasar el cursor. Solo en escritorio, no en táctil.
5. **Fondo que deriva despacio:** NO se aplica. La app es de
   trabajo, no un sitio de presentación.

Reglas de rendimiento (obligatorias):

- Animar solo `transform` y `opacity`. Nunca `width`, `height`,
  `top`, `left` ni `margin`.
- Duración máxima 300 ms por animación; la suma escalonada
  no supera 150 ms de retraso total.
- Sin animaciones en la cuadrícula mientras se arrastra una
  celda, mientras se genera el horario ni mientras se importa.
- Respetar `prefers-reduced-motion`: si el sistema lo pide,
  desactivar todas las animaciones.
- Criterio: generar el horario de 9 grupos no debe tardar más
  con animaciones que sin ellas; la animación nunca bloquea
  la interacción.

## 8.5 Borrado masivo por apartado y global

- Un botón de borrado masivo en cada apartado: Docentes,
  Asignaturas, Grupos, Encuentros, Disponibilidad (restablecer)
  y Versiones de horario.
- Cada borrado masivo pide confirmación con el número exacto
  de elementos que se van a borrar ("Vas a eliminar 18
  docentes. Esta acción no se puede deshacer.") y exige
  escribir o pulsar una confirmación explícita, no un solo
  clic accidental. El botón es rojo, con texto, nunca solo
  un icono.
- Borrar docentes/asignaturas/grupos borra también sus
  encuentros y su disponibilidad asociados. Borrar encuentros
  no borra los catálogos.
- Borrado global: un solo botón "Borrar todos los datos" que
  vacía todo el periodo activo (catálogos, encuentros,
  disponibilidad, versiones y borradores). Antes de
  implementarlo, la IA debe auditar si ya existe uno; si
  existe, no se duplica, solo se corrige su confirmación y
  su texto. Si no existe, se crea.
- Ningún borrado masivo toca los archivos del historial
  (ver 8.7). Borrar el periodo activo nunca borra un
  cuatrimestre archivado.

## 8.6 Manual de usuario dentro de la app

- Una sección "Manual" en la barra lateral, siempre visible,
  sin internet.
- Contenido mínimo, por apartado:
  - Inicio: qué son los KPIs, qué significa cada uno.
  - Grupos / Asignaturas / Docentes: qué datos se esperan,
    formato de cada campo, qué es obligatorio.
  - Encuentros: qué es un encuentro (grupo–asignatura–
    docente–horas) y qué pasa si el periodo no corresponde.
  - Disponibilidad: cómo se marca la cuadrícula 5×8 y qué
    significa F_e.
  - Importar: formato del .xlsx/.csv, hojas esperadas,
    qué pasa con los errores por fila y con la reimportación.
  - Generar: qué hace el solver, cuánto puede tardar, qué
    significa OPTIMAL / FEASIBLE / INFEASIBLE y el gap.
  - Horarios: cómo arrastrar, fijar (pin), bloquear, publicar
    y restaurar una versión.
  - Exportar: qué se exporta en cada formato y para qué.
  - Archivos: qué es un cuatrimestre archivado y cómo se
    restaura.
- El manual es texto de la app, no un PDF externo. Sin
  emojis. Con ejemplos con los datos de prueba, no con
  datos inventados fuera del proyecto.

## 8.7 Archivos / historial por cuatrimestre

- Una sección "Archivos" en la barra lateral.
- Lista de cuatrimestres archivados, con: nombre del
  cuatrimestre (p. ej. "2026-1", "2026-2", "2026-3"),
  fecha de archivo, número de grupos, encuentros y horas,
  y la versión publicada de ese cuatrimestre con sus KPIs.
- Al abrir un archivo se ve su horario (solo lectura) y se
  puede exportar a PDF/.xlsx/.csv. No se puede editar ni
  regenerar desde el archivo.
- Restaurar un archivo: copia sus datos como borrador en
  el periodo activo, sin borrar el archivo original.

## 8.8 Limpieza para archivar un periodo

- Un botón "Archivar periodo y limpiar" en Archivos (y un
  acceso desde Inicio).
- Flujo en dos pasos, con confirmación en cada uno:
  1. Archivar: guarda el periodo activo completo en
     Archivos, con su nombre de cuatrimestre y sus KPIs.
  2. Limpiar: vacía el periodo activo (catálogos,
     encuentros, disponibilidad, versiones y borradores)
     y deja todo el apartado visual en blanco, listo para
     ingresar nuevos datos.
- Si el archivado falla, la limpieza NO se ejecuta. Nunca
  se limpia sin haber archivado primero con éxito.
- Después de limpiar, la app muestra Inicio en 0 (0 grupos,
  0 asignaturas, 0 docentes, 0 encuentros) y un mensaje
  confirmando qué cuatrimestre se archivó.
