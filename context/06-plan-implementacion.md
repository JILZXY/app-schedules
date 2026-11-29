# 06 — Plan de implementación

Trabajar fase por fase, en orden. Cada fase termina con su criterio de aceptación verificado. No avanzar de fase sin cumplirlo. Commits en español, estilo convencional (`feat:`, `fix:`, `docs:`…).

## Fase 0 — Esqueleto Tauri + datos locales

- Crear el proyecto Tauri 2 + React + TS + Vite + Tailwind.
- SQLite local con las tablas de `02-datos-entrada.md` y `05-stack-arquitectura.md`.
- Pantalla vacía de Horarios con la cuadrícula 5×8 y la barra lateral.
- **Aceptación:** la app abre en Windows sin internet, crea su base local y muestra la cuadrícula vacía.

## Fase 1 — Datos: catálogos y disponibilidad

- CRUD de grupos, asignaturas, docentes y encuentros.
- Color automático al registrar (siguiente libre de la paleta) y cambiable en ficha.
- Editor de disponibilidad 5×8 por docente y por asignatura (máscara `F_e`).
- Filtro por periodo en grupos y asignaturas.
- **Aceptación:** se puede registrar a mano el grupo `IT2iD.01.A` con sus 7 asignaturas y 35 h, con disponibilidad marcada, sin tocar código.

## Fase 2 — Importación .xlsx / .csv

- Importar encuentros, docentes+disponibilidad y catálogos (ver `02-datos-entrada.md`).
- Vista previa, mapeo de columnas, informe de importación, plantillas descargables.
- Lector `.xlsx` local, sin CDN ni peticiones externas. Parser CSV propio.
- Re-importar actualiza sin duplicar.
- **Aceptación:** importar el `ProyectoHorarios.xlsx` de ejemplo carga 75 encuentros, 20 grupos, 28 asignaturas y 19 docentes, con los errores (si los hay) listados por fila. Importarlo dos veces no duplica nada.

## Fase 3 — Solver local (CP-SAT)

- Servicio Python + OR-Tools empaquetado con PyInstaller, llamado desde Tauri.
- Implementar `01-modelo-matematico.md`: H1–H4, pre-chequeo, dos fases (factibilidad → optimización).
- Contrato JSON de `05-stack-arquitectura.md`.
- Heurística voraz solo como *hint* inicial.
- **Aceptación:** con los datos de ejemplo, el solver devuelve una solución factible (cobertura completa, sin choques de grupo ni de docente, solo slots permitidos) y su gap. Si se le da un caso infactible a propósito (docente con más horas que slots), devuelve el diagnóstico, no una solución rota.

## Fase 4 — Objetivo y calidad

- Implementar el objetivo de `01-modelo-matematico.md`: bloques de 2 h primero, huecos después, balance después.
- Panel de KPIs en Inicio y en Horarios.
- **Aceptación:** en los 9 grupos completos de ejemplo, ≥ 85 % de horas en bloques de 2 h y ≤ 1 hueco interno por grupo-semana, o el informe explica por qué no se llega (con qué encuentros).

## Fase 5 — Edición del horario (aSc)

- Arrastrar desde la paleta inferior y entre celdas; alternativa por clic.
- Panel de detalle, fijar (pin) y bloquear slots, mover y quitar celdas con re-validación en caliente.
- Vistas derivadas por docente y por asignatura.
- Versiones: cada generación es una versión nueva; publicar, comparar, restaurar, deshacer.
- **Aceptación:** mover una celda a un slot con conflicto se rechaza con el motivo; fijar una celda y re-generar la respeta; la vista por docente muestra la misma asignación que la vista por grupo.

## Fase 6 — Exportación

- PDF, `.xlsx` y `.csv` por grupo, por docente y por asignatura, con el formato de los PDFs de ejemplo (5×8, 08:00–16:00).
- **Aceptación:** exportar el grupo `IT2iD.01.A` produce un archivo con sus 35 h, legible y con los mismos datos que la cuadrícula.

## Fase 7 — Empaquetado y pruebas finales

- Instalador `.msi` con interfaz + SQLite + solver Python incluidos.
- Probar sin internet, en una máquina Windows limpia: instalar, importar el ejemplo, generar, editar, exportar.
- **Aceptación:** todo el flujo funciona offline de principio a fin, sin peticiones externas (verificar que no queda ningún CDN, fuente externa ni llamada de red).

## Fuera de estas fases (no hacer ahora)

- Aulas/laboratorios, docentes alternativos, actividades PTC.
- Restricciones opcionales duras del catálogo de `03-restricciones-opcionales.md` (solo si el usuario las pide, una por una, indicando dura o blanda).
- Sincronización, cuentas o trabajo en la nube.
