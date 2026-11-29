# Horarios — Generador Offline de Horarios Académicos

Aplicación de escritorio para Windows diseñada para generar, editar, versionar y exportar horarios semanales universitarios **100 % sin conexión a internet**. Modela la asignación semanal de una carrera como un problema de satisfacción y optimización de restricciones (*University Course Timetabling Problem*, UCTTP) resuelto localmente con **Google OR-Tools CP-SAT**.

---

## Características principales

- **Operación 100 % local y sin red**: base de datos SQLite en `%APPDATA%\Horarios\horarios.db` (preservada entre actualizaciones del instalador `.msi`), cero dependencias CDN y Política de Seguridad de Contenido (CSP) estricta (`default-src 'self'`, `connect-src 'self'`).
- **Catálogos y disponibilidad 5×8**:
  - Gestión completa de **Grupos** (`PE.Periodo.Letra`, p. ej. `IT2iD.01.A`), **Asignaturas** (periodos aplicables y color automático desde paleta), **Docentes** (`PTC`/`PA`, iniciales con color, comentarios informativos fuera del solver) y **Encuentros** (grupo–asignatura–docente fijo de 1 a 8 h semanales con alerta si no corresponde al periodo).
  - Editor visual en cuadrícula **5 días × 8 bloques** (`08:00–09:00` a `15:00–16:00`) por docente y por asignatura; la máscara factible de cada encuentro es $F_e = \text{disponibilidad(docente)} \cap \text{disponibilidad(asignatura)} \cap \text{disponibilidad(grupo)}$.
- **Importación `.xlsx` y `.csv` con vista previa**:
  - Detección automática de hojas (`GRUPO_ASIG` y hoja de disponibilidad), mapeo de encabezados corregible por el usuario, detección automática de separador (`,` o `;`) y codificación (`UTF-8` / `Latin-1`) en CSV.
  - Validación por fila sin guardado parcial antes de confirmar, normalización de nombres de docentes, plantillas descargables (`.xlsx` / `.csv`) y reimportación idempotente sin duplicados.
- **Solver local CP-SAT en dos fases + KPIs**:
  - Pre-chequeo previo al solver (capacidad de docente, $|F_e| \ge h_e$ por encuentro, tope de 40 h/semana por grupo) con diagnóstico exacto si hay infactibilidad.
  - Fase 1 (factibilidad) y Fase 2 (optimización con *hint* voraz de encuentros más restringidos primero), guardando mejor solución intermedia y gap de optimalidad.
  - Panel de KPIs en **Inicio** y **Horarios**: porcentaje de horas en bloques de 2 h, huecos internos por grupo y por docente, horas sueltas evitables y gap.
- **Edición interactiva estilo aSc y control de versiones**:
  - Arrastrar y soltar (`@dnd-kit/core`) desde la paleta inferior o entre celdas (con alternativa por clic para accesibilidad).
  - Revalidación en caliente de restricciones duras (`H2`, `H3`, `H4`) antes de mover/colocar celdas, con motivo exacto en caso de conflicto.
  - Fijado (*pin*, $x_{e,t} = 1$) y bloqueo de slots ($x_{e,t} = 0$) respetados al regenerar, vistas derivadas **Por docente** y **Por asignatura**, y flujo seguro de borradores, comparación, publicación y restauración sin sobrescribir versiones publicadas.
- **Exportación multifunción y ciclo cerrado**:
  - Salida a **PDF** (escritor PDF 1.4 puro, matriz 5×8 horizontal en una página por entidad), **Excel (`.xlsx`)** y **CSV (UTF-8 BOM)** por grupo, docente o asignatura.
  - Exportación del catálogo de encuentros en formato `GRUPO_ASIG` + hoja de disponibilidad para reimportar en ciclo cerrado.

---

## Modelo matemático y alcance

### Cuadrícula y restricciones duras

- **Horizonte semanal**: lunes a viernes × 8 bloques por día (`08:00–16:00`, 40 slots por grupo).
- **H1 — Cobertura exacta**: cada encuentro $e$ recibe exactamente sus $h_e$ horas semanales asignadas.
- **H2 — No choque de grupo**: un grupo cursa como máximo una clase por slot.
- **H3 — No choque de docente**: un docente imparte como máximo una clase por slot.
- **H4 — Slots permitidos y pins**: solo se usan slots dentro de $F_e$, respetando las celdas fijadas (*pins*) y evitando los slots bloqueados.

### Objetivo jerárquico (blando)

1. **Bloques continuos de 2 h** (máxima prioridad blanda): penaliza bloques de 1 h sueltas por encima del mínimo inevitable ($h_e \bmod 2$), bloques de 3 h y bloques de 4+ h.
2. **Huecos internos**: penaliza ventanas vacías entre la primera y la última clase del día (primero por grupo, luego por docente). Los espacios libres antes de la primera clase o después de la última no se penalizan.
3. **Balance diario**: distribuye la carga semanal de manera equilibrada entre los 5 días.

### Qué queda fuera de alcance

- Aulas o laboratorios físicos.
- Docentes alternativos o compartidos dentro de un mismo encuentro.
- Actividades no docentes (`PTC`, planeación, tutorías administrativas) o múltiples carreras simultáneas.
- Interpretación automática de comentarios de texto libre dentro del solver.

---

## Arquitectura y stack tecnológico

El diseño separa de forma estricta la interfaz, el almacenamiento local y el motor matemático/documental:

| Capa | Tecnología | Responsabilidad |
| --- | --- | --- |
| **Interfaz desktop** | React 19 + TypeScript + Vite 6 + Tailwind CSS 4 + Zustand + `@dnd-kit/core` + `lucide-react` | Vistas de trabajo, cuadrícula interactiva y llamadas exclusivamente vía `apps/desktop/src/lib/tauri.ts`. |
| **Host nativo y BD** | Tauri 2 + Rust + `rusqlite` (SQLite *bundled*) | Persistencia local en `%APPDATA%\Horarios\horarios.db`, diálogos nativos Windows y transporte JSON por `stdin`/`stdout`. |
| **Motor de cálculo y archivos** | Python 3.12 + OR-Tools `9.11.4210` + `openpyxl 3.1.5` (empaquetado con PyInstaller en `horarios-solver.exe`) | Única fuente del modelo CP-SAT (`modelo.py`), pre-chequeo (`validacion.py`), importador (`importador.py`) y exportador (`exportador.py`). |
| **Contratos compartidos** | JSON Schema + TypeScript + Python dataclasses (`packages/shared-types/`) | Fuente única de verdad para contratos IPC entre Rust, frontend y Python. |

En distribución final (`.msi`), `solver.py`, `importador.py` y `exportador.py` quedan unificados dentro de un solo ejecutable offline (`horarios-solver.exe`, con despacho normal, `--importador` y `--exportador`) incluido como recurso del instalador, de modo que **la máquina destino no requiere tener Python instalado**.

---

## Estructura del repositorio

```text
Horarios/
├── apps/
│   └── desktop/
│       ├── index.html
│       ├── package.json
│       ├── src/
│       │   ├── app/                  # Router, store global (Zustand) y navegación
│       │   ├── components/           # Componentes compartidos (ColorPicker, DisponibilidadGrid, KpiPanel, UI)
│       │   ├── features/             # Vistas aisladas: inicio, datos, disponibilidad, importar, generar, horarios, exportar
│       │   ├── lib/                  # Puente único @tauri-apps/api (tauri.ts), colores, formateo y tipos
│       │   └── styles/
│       └── src-tauri/
│           ├── Cargo.toml
│           ├── tauri.conf.json       # CSP offline, bundle .msi y recursos empaquetados
│           ├── capabilities/
│           ├── resources/horarios-solver/
│           └── src/
│               ├── commands/         # datos.rs, importar.rs, generar.rs, horarios.rs, exportar.rs
│               ├── db/               # Conexión SQLite (%APPDATA%) y schema.sql
│               ├── files.rs          # Resolución de binario empaquetado / .venv y diálogos Windows
│               ├── solver_runner.rs  # Ejecución con timeout del solver local
│               └── main.rs
├── packages/
│   └── shared-types/                 # schema.json, types.ts, types.py
├── solver/
│   ├── solver.py                     # CLI unificado (solver / --importador / --exportador)
│   ├── modelo.py                     # Modelo formal OR-Tools CP-SAT (H1–H4 + objetivo)
│   ├── validacion.py                 # Pre-chequeo determinista de factibilidad
│   ├── importador.py                 # Lector/validador local .xlsx / .csv y plantillas
│   ├── exportador.py                 # Generador local de PDF 1.4, .xlsx y .csv
│   ├── requirements.txt
│   └── tests/                        # Pruebas unitarias y de integración Python
├── scripts/
│   ├── build-solver.ps1              # Empaqueta horarios-solver.exe con PyInstaller y ejecuta smoke tests
│   └── check-offline.ps1             # Auditoría automatizada de 0 CDNs y 0 llamadas de red
└── context/                          # Especificación formal del proyecto (00 a 06)
```

---

## Desarrollo local en Windows

### Requisitos previos

- **Node.js** (20+) y **npm**
- **Rust** (`cargo`, `rustc` con toolchain MSVC en Windows)
- **Python 3.12** (para crear `solver/.venv`)
- **Visual Studio Build Tools** (Desktop development with C++)

### Instalación inicial

1. Instalar dependencias del frontend:

   ```powershell
   npm --prefix apps/desktop install
   ```

2. Crear el entorno virtual de Python en `solver/.venv` e instalar dependencias:

   ```powershell
   py -3.12 -m venv solver\.venv
   solver\.venv\Scripts\python.exe -m pip install -r solver\requirements.txt pyinstaller
   ```

3. Ejecutar la aplicación en modo desarrollo:

   ```powershell
   npm --prefix apps/desktop run tauri -- dev
   ```

---

## Pruebas y verificación offline

- **Pruebas del motor Python** (solver CP-SAT, validaciones, importación y exportación PDF/xlsx/csv):

  ```powershell
  solver\.venv\Scripts\python.exe -m unittest discover -s solver/tests -v
  ```

- **Pruebas de backend Rust y flujo E2E completo sin red** (importación → resolución CP-SAT → edición/publicación → exportación de `IT2iD.01.A`):

  ```powershell
  cargo test --offline --manifest-path apps/desktop/src-tauri/Cargo.toml
  ```

- **Compilación TypeScript + Vite**:

  ```powershell
  npm --prefix apps/desktop run build
  ```

- **Auditoría automatizada sin red** (revisa frontend fuente, `dist/`, `Cargo.toml`, código Rust, scripts Python, CSP, capabilities y ruta `%APPDATA%` de SQLite):

  ```powershell
  powershell -ExecutionPolicy Bypass -File scripts/check-offline.ps1
  ```

---

## Empaquetado del instalador `.msi` (offline)

1. Construir y validar el ejecutable unificado `horarios-solver.exe` (sincronizado automáticamente en `apps/desktop/src-tauri/resources/horarios-solver/`):

   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts/build-solver.ps1
   ```

2. Generar el instalador Windows `.msi` mediante Tauri + WiX:

   ```powershell
   npm --prefix apps/desktop run tauri -- build --bundles msi -- --offline
   ```

   *(Nota: la primera ejecución en una máquina de compilación descarga los binarios de WiX Toolset 3.14 a `%LOCALAPPDATA%\tauri` si no están cacheados; el `.msi` resultante se instala sin conexión internet y con `webviewInstallMode: "skip"`).*

3. Salida generada:

   ```text
   apps/desktop/src-tauri/target/release/bundle/msi/horarios-app_0.1.0_x64_es-ES.msi
   ```

---

## Documentación de referencia

- [00 — Problemática y alcance](context/00-problema.md)
- [01 — Modelo matemático (H1–H4 y objetivo)](context/01-modelo-matematico.md)
- [02 — Datos de entrada e importación](context/02-datos-entrada.md)
- [03 — Restricciones opcionales](context/03-restricciones-opcionales.md)
- [04 — Diseño de interfaz y flujos](context/04-interfaz.md)
- [05 — Stack y arquitectura offline](context/05-stack-arquitectura.md)
- [06 — Plan de implementación y criterios de aceptación](context/06-plan-implementacion.md)
- [Contratos JSON compartidos](packages/shared-types/schema.json)
