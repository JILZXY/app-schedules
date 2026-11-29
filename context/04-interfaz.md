# 04 — Interfaz

## Referencia funcional: aSc Timetables, sin lo innecesario

Funcionalidad similar a aSc Timetables, quitando todo lo innecesario. Lo que se conserva, numerado como en la captura de referencia:

1. Barra superior simple: Archivo, Datos, Generar, Ver, Exportar (no los menús completos de aSc).
2. Barra de herramientas: Nuevo, Abrir, Guardar, Imprimir, Asignaturas, Grupos, Docentes, Generar, Verificación. Fuera: Aulas, Estudiantes, Relaciones, Seminarios, Escuela, Horarios en línea, Preguntas.
3. Cuadrícula principal: filas = grupos, columnas = Lun–Vie × 8 horas (08:00–16:00).
4. Encabezados de fila: grupo siempre visible, con su carga y sus huecos.
5. Paleta inferior: asignaturas como fichas de colores para arrastrar a la cuadrícula.
6. Panel de detalle: al hacer clic en una celda, asignatura, docente, grupo y horas, con botones para fijar, mover o quitar.

## Referencia de diseño: Management Dashboard / Tiempo

- Fondo claro cálido, tarjetas blancas con bordes muy redondeados y sombra suave.
- Azul marino oscuro solo para la barra superior y los botones principales (Generar, Publicar).
- Celdas de colores pastel (amarillo, rosa, lila, azul, verde) con asignatura y docente dentro; huecos con rayado suave, no celdas blancas vacías.
- Barra lateral izquierda estrecha, solo con iconos: Inicio, Horarios, Grupos, Asignaturas, Docentes, Generar.
- Sin fotos de docentes: iniciales en un círculo del color del docente. Un color = una asignatura en la vista por grupo; un color = un docente en la vista por docente. No mezclar los dos códigos.
- Tipografía del sistema (nada de fuentes por CDN: la app es offline).

## Pantallas

### Inicio
KPIs de calidad del horario vigente o del borrador: % en bloques de 2 h, huecos internos, horas sueltas. Accesos a Horarios, Datos y Generar.

### Horarios (pantalla principal)
- Selector de grupo y filtro por periodo (grado).
- Pestañas: Por grupo / Por docente / Por asignatura. Las dos últimas son la misma asignación reagrupada.
- Cuadrícula 5×8 arrastrable. Arrastrar desde la paleta inferior o entre celdas. Alternativa por clic (tarjeta → celda) para cuando el arrastre no funcione.
- Panel de detalle al hacer clic en una celda (zona 6 de aSc).
- Panel de calidad con los KPIs de `01-modelo-matematico.md`.
- Indicador de estado: Borrador · `n/m` horas colocadas.

### Datos de entrada
- Catálogos: Docentes, Asignaturas, Grupos, Encuentros. CRUD completo.
- Ficha de docente y de asignatura: nombre, color (selector, cambiable), y cuadrícula 5×8 de disponibilidad para marcar/desmarcar (la máscara `F_e`).
- Ficha de asignatura: periodos en los que se imparte (pastillas editables), color.
- Ficha de grupo: programa, periodo, letra, carga total.
- Encuentros: grupo, asignatura, docente, horas. Los incompatibles por periodo se marcan "No corresponde al periodo".

### Importar (ver 02-datos-entrada.md)
Selector por tipo (Docentes / Asignaturas / Grupos / Encuentros), selector de archivo y zona de arrastrar. Vista previa, mapeo de columnas, informe de importación. Plantillas CSV descargables por tipo.

### Generar
Parámetros (límite de tiempo, pesos si el usuario los cambia), progreso, lista de conflictos con su causa exacta, gap de optimalidad. Cada generación es una versión nueva; nunca sobrescribe la publicada.

### Exportar
Horario por grupo/docente/asignatura a PDF, `.xlsx` y `.csv`.

## Operaciones de edición que el modelo debe soportar

| Operación | Qué hace en el modelo |
|---|---|
| Mover una celda a otro slot | Cambia `x[e,t]`; re-valida H2/H3/H4 en ese slot; recalcula KPIs; si viola una dura, se rechaza con el motivo |
| Fijar (pin) una celda | Añade `x[e,t] = 1` como dura para la siguiente generación |
| Bloquear un slot | Añade `x[e,t] = 0` para ese encuentro |
| Cambiar horas de una asignatura | Cambia `h_e`; re-valida; marca la solución como desactualizada |
| Cambiar disponibilidad | Cambia la máscara; las celdas que caen fuera se marcan en conflicto |
| Cambiar una opcional | Cambia el parámetro; re-genera solo si el usuario lo pide |
| Re-generar parcial | Re-optimiza solo los encuentros no fijados, con los pins como fijos |
| Deshacer | Cada versión guarda su entrada + su solución; deshacer es restaurar una versión |

## Invariante

La interfaz **nunca escribe directamente sobre la solución publicada**. Edita un borrador (entrada + solución candidata). Solo al pulsar "Publicar" el borrador pasa a versión vigente.

## Estado del prototipo (2026-11-28)

Existe un prototipo web interactivo con estas pantallas y datos de ejemplo, como primera versión aprobada por el usuario. Los cambios en el prototipo viven solo en la sesión (sin persistencia). No es la app final: sus componentes de React son la referencia para migrar a Tauri (ver `05-stack-arquitectura.md`). Limitación conocida al entregar el prototipo: el arrastre HTML5 no se verificó con gestos reales; la alternativa por clic sí está probada.
