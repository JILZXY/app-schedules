# Contexto para la IA — Proyecto Horarios

Lee estos archivos en este orden antes de escribir código. Son la única fuente de verdad del proyecto. Si algo de aquí contradice un archivo anterior o una suposición tuya, manda esto.

## Orden de lectura

1. `00-problema.md` — qué problema se resuelve, alcance y qué NO entra.
2. `01-modelo-matematico.md` — el modelo formal que el solver debe implementar.
3. `02-datos-entrada.md` — datos, Excel/CSV de ejemplo, importación y validación.
4. `03-restricciones-opcionales.md` — el intervalo 2–4 generalizado y el bloque de 2 h.
5. `04-interfaz.md` — funcionalidad tipo aSc, estilo, pantallas e interacciones.
6. `05-stack-arquitectura.md` — stack decidido y arquitectura offline.
7. `06-plan-implementacion.md` — fases, orden de trabajo y criterios de aceptación.

## Decisiones cerradas (no las reabras sin que el usuario lo pida)

- Alcance: **solo una carrera**, no toda la universidad.
- Los archivos de ejemplo son **solo ilustrativos**. No ajustes el algoritmo a sus números.
- Al cargarse, los datos se asumen **completos**.
- Solo asignaturas. **No** aulas/laboratorios. **No** docentes alternativos. **No** actividades PTC.
- Estadía se programa como una asignatura más.
- Salida primaria: **horario por grupo**. Docente y asignatura son derivados.
- Comentarios en texto libre: informativos, **fuera del solver**.
- Interfaz **offline**, pensada como programa de Windows.
- Stack decidido por el usuario el 2026-11-28: **Tauri 2 + React + TypeScript + Vite + Tailwind, Python + OR-Tools CP-SAT como solver local, SQLite**.
- Bloque de 2 h: prioridad absoluta pero **blanda, no dura**.

## Decisiones abiertas (preguntar, no inventar)

- ¿Laboratorios de 3 h? Hoy el bloque máximo es blando, no hay caso especial.
- Formato exacto del archivo de importación en producción (las plantillas de `02-datos-entrada.md` son la referencia).
- Pesos exactos del objetivo: los de `01-modelo-matematico.md` son orientativos; calibrar con datos reales.

## Reglas para la IA que codifica

- No inventes datos, asignaturas, docentes ni horarios. Usa solo los datos cargados.
- No crees variables ni restricciones que no estén en `01-modelo-matematico.md` o `03-restricciones-opcionales.md`.
- Cada fase de `06-plan-implementacion.md` termina con su criterio de aceptación verificado. No avances de fase sin cumplirlo.
- Si una regla hace infactible el problema, devuelve el diagnóstico exacto (qué encuentro, qué parámetro, por cuánto). Nunca inventes horas ni violes una restricción dura en silencio.
- El prototipo web existente es solo una referencia visual y de flujo. No es la app final.
