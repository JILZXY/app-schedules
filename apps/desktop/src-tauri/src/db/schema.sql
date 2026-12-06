-- Esquema SQLite local para horarios-app (único sitio con CREATE TABLE).
-- Referencia: 02-datos-entrada.md y 05-stack-arquitectura.md.

CREATE TABLE IF NOT EXISTS grupos (
    id       TEXT PRIMARY KEY,
    programa TEXT NOT NULL CHECK (length(trim(programa)) > 0),
    periodo  TEXT NOT NULL CHECK (length(trim(periodo)) > 0),
    letra    TEXT NOT NULL CHECK (length(trim(letra)) > 0),
    UNIQUE (programa, periodo, letra),
    CHECK (id = programa || '.' || periodo || '.' || letra)
);

CREATE TABLE IF NOT EXISTS asignaturas (
    id       TEXT PRIMARY KEY,
    nombre   TEXT NOT NULL UNIQUE CHECK (length(trim(nombre)) > 0),
    color    TEXT NOT NULL,
    periodos TEXT NOT NULL DEFAULT '[]'
);

CREATE TABLE IF NOT EXISTS docentes (
    id                 TEXT PRIMARY KEY,
    nombre             TEXT NOT NULL CHECK (length(trim(nombre)) > 0),
    nombre_normalizado TEXT NOT NULL UNIQUE,
    contrato           TEXT NOT NULL DEFAULT 'PA' CHECK (contrato IN ('PTC', 'PA')),
    correo             TEXT,
    color              TEXT NOT NULL,
    comentarios        TEXT
);

CREATE TABLE IF NOT EXISTS encuentros (
    id              TEXT PRIMARY KEY,
    grupo_id        TEXT NOT NULL REFERENCES grupos(id) ON DELETE CASCADE,
    asignatura_id   TEXT NOT NULL REFERENCES asignaturas(id) ON DELETE CASCADE,
    docente_id      TEXT NOT NULL REFERENCES docentes(id) ON DELETE RESTRICT,
    horas_semanales INTEGER NOT NULL CHECK (horas_semanales BETWEEN 1 AND 40),
    es_tutoria      INTEGER NOT NULL DEFAULT 0 CHECK (es_tutoria IN (0, 1)),
    grupo_acoplado_id TEXT REFERENCES grupos(id) ON DELETE SET NULL,
    UNIQUE (grupo_id, asignatura_id)
);

CREATE TABLE IF NOT EXISTS disponibilidad (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    entidad_tipo TEXT NOT NULL CHECK (entidad_tipo IN ('docente', 'asignatura', 'grupo', 'encuentro')),
    entidad_id   TEXT NOT NULL,
    dia          INTEGER NOT NULL CHECK (dia BETWEEN 1 AND 5),
    hora         INTEGER NOT NULL CHECK (hora BETWEEN 1 AND 8),
    disponible   INTEGER NOT NULL DEFAULT 1 CHECK (disponible IN (0, 1)),
    UNIQUE (entidad_tipo, entidad_id, dia, hora)
);

CREATE TABLE IF NOT EXISTS horario_versiones (
    id                    TEXT PRIMARY KEY,
    nombre                TEXT NOT NULL,
    estado                TEXT NOT NULL DEFAULT 'borrador' CHECK (estado IN ('borrador', 'publicada', 'archivada')),
    creada_en             TEXT NOT NULL DEFAULT (datetime('now')),
    entrada_snapshot_json TEXT,
    solver_estado         TEXT,
    gap                   REAL,
    kpis_json             TEXT,
    violaciones_json      TEXT,
    notas                 TEXT
);

CREATE TABLE IF NOT EXISTS celdas (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    version_id   TEXT NOT NULL REFERENCES horario_versiones(id) ON DELETE CASCADE,
    encuentro_id TEXT NOT NULL REFERENCES encuentros(id) ON DELETE CASCADE,
    dia          INTEGER NOT NULL CHECK (dia BETWEEN 1 AND 5),
    hora         INTEGER NOT NULL CHECK (hora BETWEEN 1 AND 8),
    UNIQUE (version_id, encuentro_id, dia, hora)
);

CREATE TABLE IF NOT EXISTS bloqueos_celda (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    version_id   TEXT REFERENCES horario_versiones(id) ON DELETE CASCADE,
    encuentro_id TEXT NOT NULL REFERENCES encuentros(id) ON DELETE CASCADE,
    dia          INTEGER NOT NULL CHECK (dia BETWEEN 1 AND 5),
    hora         INTEGER NOT NULL CHECK (hora BETWEEN 1 AND 8),
    tipo         TEXT NOT NULL DEFAULT 'pin' CHECK (tipo IN ('pin', 'prohibido')),
    UNIQUE (version_id, encuentro_id, dia, hora)
);

-- Índice de archivos locales; sobrevive al borrado del periodo activo.
CREATE TABLE IF NOT EXISTS archivos_cuatrimestre (
    id                       TEXT PRIMARY KEY,
    fecha_archivo            TEXT NOT NULL DEFAULT (datetime('now')),
    ruta_db                  TEXT NOT NULL,
    grupos                   INTEGER NOT NULL,
    encuentros               INTEGER NOT NULL,
    horas                    INTEGER NOT NULL,
    version_publicada_id     TEXT,
    version_publicada_json   TEXT
);

CREATE INDEX IF NOT EXISTS idx_encuentros_grupo ON encuentros(grupo_id);
CREATE INDEX IF NOT EXISTS idx_encuentros_docente ON encuentros(docente_id);
CREATE INDEX IF NOT EXISTS idx_disponibilidad_entidad ON disponibilidad(entidad_tipo, entidad_id);
CREATE INDEX IF NOT EXISTS idx_celdas_version ON celdas(version_id);
CREATE INDEX IF NOT EXISTS idx_bloqueos_version ON bloqueos_celda(version_id);
