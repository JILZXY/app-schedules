# 00 — Problemática

## Situación actual

La construcción de horarios se hace manualmente. El coordinador ordena a los docentes por carga horaria, asigna primero a los de mayor carga y ajusta los conflictos a mano. Ese método no garantiza una solución válida ni la mejor posible: un docente colocado primero puede bloquear a varios después.

## Objetivo

Desarrollar un programa que genere automáticamente un horario válido y optimizado para una carrera, y que permita visualizar, cargar y editar tanto los datos de entrada como el horario resultante. El programa debe funcionar **sin internet**, como programa de Windows.

## Qué se genera

Un horario semanal para cada grupo de la carrera:

- Días: lunes a viernes.
- Horas: 8 por día, de 08:00–09:00 a 15:00–16:00. Hora 1 = 08:00–09:00, …, hora 8 = 15:00–16:00.
- Cada celda contiene `{asignatura, docente}` o está vacía.
- La vista primaria es **por grupo**. Las vistas por docente y por asignatura son la misma asignación reagrupada, no horarios independientes.

## Alcance

- **Solo una carrera.** No toda la universidad.
- **Solo asignaturas.** No se modelan aulas ni laboratorios, no hay docentes alternativos (cada encuentro tiene un único docente fijo) y no se modelan actividades no docentes (tutoría, planeación, PTC, dirección).
- **Estadía incluida:** se trata como una asignatura más, con su docente, sus horas y su disponibilidad.
- Los datos de entrada se asumen **completos** cuando se cargan. Los archivos de ejemplo que se usaron para diseñar son solo ilustrativos; el programa debe funcionar con cualquier carga completa de una carrera.

## Datos de ejemplo (solo para entender la escala, no para ajustar el algoritmo)

Archivo `ProyectoHorarios.xlsx` (ejemplo):

- 75 filas grupo–asignatura, 20 grupos, 28 asignaturas, 19 docentes, 367 horas-clase/semana.
- Grupos completos (35 h/semana, 7 h/día): `IT2iD.01.A–C, 04.A–C, 07.A–C`.
- Ejemplos de carga: Fundamentos Matemáticos 7 h, Física 6 h, Seguridad Informática 6 h.
- Identidad de un grupo: `PE + Periodo + Letra`, por ejemplo `IT2iD.01.A`. `PE` es el programa, `Periodo` es el grado/cuatrimestre (`01`, `04`, `07`…), `Letra` es el grupo (`A`, `B`, `C`).
- Disponibilidad docente: matriz por día con intervalos como `08 - 09, 09 - 10, 12 - 13`.

Salidas esperadas (formato de los PDFs de ejemplo `2026.08.11_Horarios_*.pdf`): una matriz 5 días × 8 horas por grupo, por docente y por asignatura.

## Problema que se resuelve

Es el **University Course Timetabling Problem (UCTTP)**: NP-duro, un problema de satisfacción de restricciones con optimización (COP). La búsqueda exhaustiva es imposible; se resuelve con un solver de restricciones (ver `01-modelo-matematico.md` y `05-stack-arquitectura.md`).

## Lo que NO hace el programa

- No interpreta comentarios en texto libre. Son información para la persona que carga los datos; si un comentario importa, esa persona lo traduce a disponibilidad (desmarcar casillas) al cargar.
- No inventa disponibilidad, horas ni docentes. Si falta un dato obligatorio, la importación o el pre-chequeo lo señalan y no se genera nada.
- No resuelve en la nube. Todo es local.
