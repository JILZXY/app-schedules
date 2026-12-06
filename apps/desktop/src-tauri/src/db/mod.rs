use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;

use rusqlite::Connection;

fn ensure_encuentros_columns(conn: &Connection) -> rusqlite::Result<()> {
    let mut stmt = conn.prepare("PRAGMA table_info(encuentros)")?;
    let columns: Vec<String> = stmt
        .query_map([], |row| row.get(1))?
        .collect::<Result<_, _>>()?;
    drop(stmt);

    if !columns.iter().any(|name| name == "es_tutoria") {
        conn.execute_batch(
            "ALTER TABLE encuentros ADD COLUMN es_tutoria INTEGER NOT NULL DEFAULT 0 CHECK (es_tutoria IN (0, 1));",
        )?;
    }
    if !columns.iter().any(|name| name == "grupo_acoplado_id") {
        conn.execute_batch(
            "ALTER TABLE encuentros ADD COLUMN grupo_acoplado_id TEXT REFERENCES grupos(id) ON DELETE SET NULL;",
        )?;
    }
    conn.execute_batch(
        "CREATE INDEX IF NOT EXISTS idx_encuentros_grupo_acoplado ON encuentros(grupo_acoplado_id);",
    )?;
    Ok(())
}

pub struct DbState {
    pub path: PathBuf,
    pub conn: Mutex<Connection>,
}

/// Resuelve la ruta local de SQLite en %APPDATA%/Horarios/horarios.db.
pub fn resolve_db_path() -> Result<PathBuf, Box<dyn std::error::Error>> {
    let base_dir = std::env::var_os("APPDATA")
        .map(PathBuf::from)
        .ok_or("No se encontró la variable de entorno APPDATA")?;
    Ok(base_dir.join("Horarios").join("horarios.db"))
}

/// Abre o crea la base de datos local y aplica el esquema inicial.
pub fn init_db() -> Result<DbState, Box<dyn std::error::Error>> {
    let path = resolve_db_path()?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }

    let conn = Connection::open(&path)?;
    conn.execute_batch(
        "PRAGMA foreign_keys = ON;
         PRAGMA journal_mode = WAL;",
    )?;
    conn.execute_batch(include_str!("schema.sql"))?;
    ensure_encuentros_columns(&conn)?;

    Ok(DbState {
        path,
        conn: Mutex::new(conn),
    })
}
