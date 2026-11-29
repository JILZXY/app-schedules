# 05 — Stack y arquitectura

## Stack decidido (2026-11-28, por el usuario)

| Capa | Tecnología | Versión de referencia |
|---|---|---|
| App de escritorio | Tauri 2 | 2.x |
| Frontend | React + TypeScript + Vite + Tailwind CSS | React 19, Vite 6, Tailwind 4, TS 5 |
| Solver | Python + Google OR-Tools CP-SAT | Python 3.12, OR-Tools 9.11+ |
| Datos locales | SQLite | un solo archivo |
| UI | `dnd-kit` (arrastrar), Zustand (estado), `lucide-react` (iconos), componentes estilo shadcn/ui | — |
| Excel | `openpyxl` (lado Python, importación/validación) | — |

No usar: NestJS como servidor, app web alojada, Electron (segunda opción solo si no se quiere tocar Rust), solo Python con Tkinter/PySide (la interfaz moderna cuesta mucho más), .NET/WPF (aprender C# y XAML sin ventaja sobre React, que ya se domina), Flutter (Dart nuevo y el solver seguiría necesitando el acompañante Python).

## Por qué este stack

- La interfaz se hace en React, stack que el usuario ya domina (HelioGen, SpectraHive). Con Tailwind se logra el estilo de referencia y con `dnd-kit` el arrastrar y soltar de aSc.
- El solver va en Python porque ahí vive OR-Tools: CP-SAT no tiene binding oficial para TypeScript ni para Rust, pero en Python es de primera clase.
- Tauri y no Electron por tamaño y memoria: instalador de unos 10–20 MB más el solver, frente a 150–200 MB de Electron.
- SQLite y no PostgreSQL: sin internet no hay servidor que instalar. Copiar el archivo es hacer un respaldo.

## Arquitectura (todo local, sin red)

```text
┌─ Ventana de Windows (Tauri) ─────────────────────────┐
│  React + Tailwind                                     │
│  Horarios · Datos · Generar · Exportar                │
│        │ comandos Tauri (local, sin red)              │
│  Rust (puente fino): SQLite + archivos Excel/PDF      │
│        │ lanza el proceso del solver                  │
│  Python + OR-Tools CP-SAT (PyInstaller, local)        │
│  entrada JSON → celdas + KPIs + gap → salida JSON      │
└───────────────────────────────────────────────────────┘
```

### Reglas de dependencia (obligatorias)

1. **React nunca toca SQLite ni archivos directamente.** Solo llama a comandos Tauri. Si un componente importa `fs`, `sqlite` o `child_process`, está mal ubicado.
2. **Rust nunca contiene lógica del modelo.** No calcula bloques, huecos ni factibilidad. Solo persiste, lee/escribe archivos y lanza el solver. Si una regla de `01-modelo-matematico.md` aparece en Rust, está mal ubicada.
3. **Python nunca contiene UI ni SQL de la app.** Solo recibe el JSON del modelo, construye el modelo CP-SAT, resuelve y devuelve JSON. No abre la base de datos.
4. **El modelo vive en un solo sitio:** `solver/modelo.py` (reglas) y `packages/shared-types/` (formas de los datos). React y Rust no redefinen las reglas; las consumen.
5. **Todo flujo pasa por comandos Tauri con nombre explícito** (ver `apps/desktop/src-tauri/src/commands/`). No hay llamadas ocultas entre capas.

### Flujos principales (quién hace qué)

| Flujo | React | Rust (Tauri) | Python (solver) |
|---|---|---|---|
| Ver horario | Pide versión vigente, dibuja la cuadrícula | Lee `celdas` de SQLite y las devuelve | — |
| Editar una celda | Valida en caliente contra H2/H3/H4 con los datos que ya tiene; si viola una dura, rechaza con el motivo | Persiste el cambio y el pin si lo hay | — |
| Generar horario | Envía parámetros (límite de tiempo, pesos) y muestra progreso | Arma el JSON de entrada desde SQLite, lanza el solver, guarda la versión resultante | Pre-chequeo, CP-SAT en dos fases, KPIs y gap |
| Importar Excel/CSV | Sube el archivo (diálogo), muestra vista previa y mapeo | Recibe la ruta, la pasa al importador | `openpyxl`/parser CSV: parsea, normaliza, valida por fila y devuelve el informe |
| Exportar | Pide el formato | Escribe el archivo en la ruta elegida | — (o genera el `.xlsx` si se decide que la exportación vive en Python; una sola de las dos, no ambas) |

## Estructura de carpetas y responsabilidades

Árbol completo. Cada carpeta tiene **una sola responsabilidad**. Si un archivo no encaja en ninguna, va en `docs/` como decisión pendiente, no se crea una carpeta nueva sin documentarla aquí.

```text
horarios-app/
├── apps/
│   └── desktop/                  # LA APP: Tauri + React. Único punto de entrada del usuario.
│       ├── src/                  # Frontend React. Ver detalle abajo.
│       ├── src-tauri/            # Backend Tauri (Rust). Ver detalle abajo.
│       ├── index.html            # Solo el punto de montaje de React. Sin lógica.
│       ├── package.json          # Scripts: dev, build, tauri dev, tauri build.
│       └── tauri.conf.json       # Ventana, icono, permisos y bundle del .msi.
├── solver/                       # EL SOLVER: Python + OR-Tools. Sin UI, sin base de datos.
│   ├── solver.py                 # CLI: lee JSON por stdin, escribe JSON por stdout. Sin lógica de modelo.
│   ├── modelo.py                 # Construye el modelo CP-SAT: variables, H1–H4, objetivo, KPIs.
│   ├── validacion.py             # Pre-chequeo de factibilidad (01-modelo-matematico.md).
│   ├── importador.py             # Parseo y validación de .xlsx (openpyxl) y .csv. Sin UI.
│   ├── exportador.py             # Generación de .xlsx/.csv de salida, si se decide aquí (ver flujo).
│   ├── requirements.txt          # ortools, openpyxl. Versiones fijadas.
│   └── tests/                    # Tests del solver con casos pequeños y el ejemplo.
├── packages/
│   └── shared-types/             # TIPOS COMPARTIDOS: la única fuente de verdad de las formas JSON.
│       ├── schema.json           # JSON Schema del contrato solver (entrada y salida).
│       ├── types.ts              # Tipos TS generados o escritos a mano desde schema.json.
│       └── types.py              # TypedDicts de Python desde el mismo schema.json.
├── docs/
│   └── ide-context/              # ESTE CONTEXTO (README + 00 a 06). No es código.
└── scripts/
    ├── build-solver.ps1          # Empaqueta el solver con PyInstaller para Windows.
    └── check-offline.ps1         # Verifica que no queda ningún CDN, fuente externa ni llamada de red.
```

### `apps/desktop/src/` — Frontend React

Responsabilidad: **dibujar y editar**. Nada más. No calcula el horario, no valida el modelo completo (solo la validación en caliente de una celda con los datos que ya tiene).

```text
src/
├── main.tsx                 # Montaje. Sin lógica de negocio.
├── App.tsx                  # Layout: barra lateral + barra superior + vista activa. Sin lógica de negocio.
├── app/
│   ├── router.tsx           # Qué pantalla se muestra (Inicio, Horarios, Datos, Importar, Generar, Exportar).
│   └── store.ts             # Estado global con Zustand: versión activa, grupo seleccionado, vista.
├── features/
│   ├── horarios/            # Pantalla Horarios: cuadrícula 5×8, paleta inferior, panel de detalle, KPIs.
│   │   ├── HorarioGrid.tsx  # La cuadrícula. Recibe celdas, dibuja colores. No resuelve nada.
│   │   ├── Palette.tsx      # Fichas de asignaturas sin colocar (arrastrar / clic).
│   │   ├── DetailPanel.tsx  # Panel de detalle de la celda seleccionada (zona 6 de aSc).
│   │   └── kpis.ts          # Cálculo de KPIs en cliente SOLO para mostrar; el solver es la autoridad.
│   ├── datos/               # CRUD de grupos, asignaturas, docentes, encuentros.
│   ├── disponibilidad/      # Editor de la cuadrícula 5×8 por docente y por asignatura (máscara F_e).
│   ├── importar/            # Subida de archivo, vista previa, mapeo de columnas, informe.
│   ├── generar/             # Parámetros, progreso, conflictos y gap.
│   └── exportar/            # Diálogo de formato y destino.
├── components/
│   ├── ui/                  # Componentes genéricos estilo shadcn/ui: botones, diálogos, tablas.
│   ├── GrupoBadge.tsx       # Etiqueta de grupo con su color. Sin lógica.
│   └── ColorPicker.tsx      # Selector de color de docente/asignatura.
├── lib/
│   ├── tauri.ts             # ÚNICO sitio que llama a comandos Tauri (invoke). El resto importa de aquí.
│   ├── colors.ts            # Paleta de colores y asignación del siguiente color libre.
│   └── format.ts            # Formato de horas (08:00–09:00), nombres y fechas. Sin lógica de negocio.
└── styles/
    └── index.css            # Tailwind + tokens de diseño (colores, radios, sombras). Sin CSS por componente.
```

Reglas de esta carpeta:

- Un componente de `features/` **no importa** de otro `features/`. Lo compartido va en `components/` o `lib/`.
- `features/horarios/kpis.ts` es solo para mostrar; si su resultado difiere del del solver, manda el solver.
- Ningún archivo de `src/` importa nada de `solver/` ni de `src-tauri/` directamente. Todo pasa por `lib/tauri.ts`.

### `apps/desktop/src-tauri/` — Backend Tauri (Rust)

Responsabilidad: **puente fino**. Persistir en SQLite, leer/escribir archivos y lanzar el solver. No contiene lógica del modelo.

```text
src-tauri/
├── Cargo.toml               # Dependencias: tauri, rusqlite, serde. Nada de solvers.
├── tauri.conf.json          # Configuración de la ventana y del bundle (duplicada en apps/desktop/, manda esta).
├── src/
│   ├── main.rs              # Arranque: abre la base, registra comandos. Sin lógica de negocio.
│   ├── commands/
│   │   ├── horarios.rs      # get_horario, publicar_version, restaurar_version.
│   │   ├── datos.rs         # CRUD de grupos, asignaturas, docentes, encuentros.
│   │   ├── importar.rs      # Recibe la ruta del archivo y llama al importador Python.
│   │   ├── generar.rs       # Arma el JSON, lanza el solver, guarda la versión resultante.
│   │   └── exportar.rs      # Escribe PDF/.xlsx/.csv en la ruta elegida.
│   ├── db/
│   │   ├── mod.rs           # Apertura de SQLite y migraciones.
│   │   └── schema.sql       # Tablas de 02-datos-entrada.md. Un solo sitio donde vive el esquema.
│   ├── solver_runner.rs     # Lanza el binario Python, le pasa JSON por stdin, lee stdout, controla timeout.
│   └── files.rs             # Diálogos de abrir/guardar y rutas en Windows. Sin lógica de negocio.
└── icons/                   # Icono de la app.
```

Reglas de esta carpeta:

- Cada comando Tauri hace **una** cosa y devuelve un resultado tipado que coincide con `packages/shared-types/schema.json`.
- `db/schema.sql` es el único sitio con `CREATE TABLE`. Las migraciones son archivos numerados, nunca se edita el esquema a mano en otro sitio.
- `solver_runner.rs` no interpreta el contenido del JSON del solver; solo lo transporta y controla el timeout. Si el solver tarda más del límite, lo mata y devuelve el error.

### `solver/` — Solver Python

Responsabilidad: **resolver y validar**. Recibe JSON, devuelve JSON. Sin UI, sin base de datos, sin leer archivos de la app salvo el archivo a importar que se le pasa por ruta.

```text
solver/
├── solver.py          # CLI. Lee JSON por stdin, llama a modelo.py, escribe JSON por stdout.
│                      # Códigos de salida: 0 = solución, 2 = infactible con diagnóstico, 1 = error.
├── modelo.py          # ÚNICO sitio con H1–H4, el objetivo (bloques, huecos, balance) y los KPIs.
│                      # Si una regla cambia, cambia aquí y en 01-modelo-matematico.md, en ningún otro sitio.
├── validacion.py      # Pre-chequeo de factibilidad. Devuelve conflictos exactos, nunca una solución parcial.
├── importador.py      # Parseo .xlsx con openpyxl y .csv propio. Normaliza nombres y encabezados.
│                      # Devuelve {validos, errores_por_fila}. No escribe en la base de datos.
├── exportador.py      # Genera .xlsx/.csv de salida. Solo si la exportación vive aquí (decidir una vez).
├── requirements.txt   # ortools==9.11.*, openpyxl==*. Versiones fijadas, no rangos abiertos.
└── tests/
    ├── test_modelo.py       # Casos pequeños: 1 grupo, 2 asignaturas, cobertura y choques.
    └── test_importador.py   # El ProyectoHorarios.xlsx de ejemplo: 75 encuentros, sin duplicar al re-importar.
```

Reglas de esta carpeta:

- `modelo.py` no importa nada de `apps/` ni de `packages/` salvo los tipos de `packages/shared-types/types.py`.
- El solver nunca escribe archivos salvo que se le pida explícitamente la exportación. Su salida normal es stdout.
- El tiempo límite lo recibe por parámetro; nunca lo fija por dentro.

### `packages/shared-types/` — Tipos compartidos

Responsabilidad: **que React, Rust y Python hablen de lo mismo**. Es la única fuente de verdad de las formas JSON.

- `schema.json`: JSON Schema del contrato de `05-stack-arquitectura.md` (entrada y salida del solver, y formas de grupo/asignatura/docente/encuentro).
- `types.ts` y `types.py`: generados o escritos a mano **desde** `schema.json`. Si cambia el contrato, cambia primero `schema.json` y luego los dos tipos. Nunca al revés.
- Nada de lógica aquí. Solo tipos.

### `docs/ide-context/` — Contexto

Responsabilidad: **decisiones**. Los `.md` de este proyecto (README + 00 a 06). Si el código y un `.md` contradicen, manda el `.md` y se corrige el código, no al revés sin avisar al usuario.

### `scripts/` — Construcción y verificación

- `build-solver.ps1`: empaqueta el solver con PyInstaller para Windows. Es el único sitio que sabe cómo se construye el binario del solver.
- `check-offline.ps1`: verifica que no queda ningún CDN, fuente externa ni llamada de red en la app. Se corre antes de cada entrega (Fase 7 de `06-plan-implementacion.md`).

## Datos (SQLite, tablas según 02-datos-entrada.md)

`grupos, asignaturas, docentes, encuentros, disponibilidad, horario_versiones, celdas, bloqueos_celda (pins)`. El esquema vive solo en `apps/desktop/src-tauri/src/db/schema.sql`. Cada versión guarda su entrada + su solución, para comparar, restaurar y deshacer. No hay actividades PTC.

Ubicación en Windows: base de datos en `%APPDATA%/Horarios/horarios.db` (o carpeta elegida por el usuario). El instalador nunca borra ese archivo al actualizar.

## Contrato solver (JSON por stdin/stdout o HTTP en loopback)

Entrada (del frontend/Rust al solver):

```json
{
  "encuentros": [{"id": "IT2iD.01.A-FISICA", "grupo": "IT2iD.01.A",
                  "asignatura": "FÍSICA", "docente": "ALI SANTIAGO LOPEZ ZUNUN",
                  "horas": 6, "slots_permitidos": [[1,1],[1,2]]}],
  "pesos": {"bloque_1h": 1000, "bloque_3h": 300, "hueco": 100, "balance": 20},
  "pins": [{"encuentro": "…", "dia": 1, "hora": 1}],
  "time_limit_seconds": 180
}
```

Salida (del solver):

```json
{
  "estado": "OPTIMAL | FEASIBLE",
  "gap": 0.03,
  "celdas": [{"encuentro": "…", "dia": 1, "hora": 1}],
  "kpis": {"pct_bloques_2h": 0.88, "huecos_grupo": 0.7, "sueltas_evitables": 2},
  "violaciones_blandas": [{"tipo": "bloque_3h", "encuentro": "…", "dia": 2}]
}
```

Si el problema es infactible, la salida es el diagnóstico (`{estado: "INFEASIBLE", conflictos: [...]}`), nunca una solución parcial silenciosa. Las formas exactas de este JSON viven en `packages/shared-types/schema.json`.

## Dónde va cada cosa (tabla de decisión rápida)

| Quiero poner… | Va en… | No va en… |
|---|---|---|
| Un botón nuevo en Horarios | `apps/desktop/src/features/horarios/` | `src-tauri/`, `solver/` |
| Una regla de bloques o huecos | `solver/modelo.py` (+ su `.md`) | React, Rust |
| Un `CREATE TABLE` nuevo | `apps/desktop/src-tauri/src/db/schema.sql` (+ migración) | React, Python |
| Un tipo que usan React y Python | `packages/shared-types/schema.json` primero | Definirlo dos veces por separado |
| Parseo de un `.xlsx` | `solver/importador.py` | React |
| Lanzar el solver con timeout | `apps/desktop/src-tauri/src/solver_runner.rs` | React |
| Un color nuevo en la paleta | `apps/desktop/src/lib/colors.ts` | `solver/` |
| Una decisión de producto | `docs/ide-context/` (el `.md` que corresponda) | Solo en código |
