use std::fs;
use std::path::{Path, PathBuf};

use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::commands::datos::bulk_delete_db;
use crate::commands::exportar::{
    build_export_payload_db, call_exportador_python, ExportRequest, ExportResult,
};
use crate::commands::generar::{list_versiones_db, HorarioVersionResumen};
use crate::commands::horarios::{
    crear_borrador_vacio_db, get_horario_version_db, restaurar_version_db,
    HorarioContextoVersion,
};
use crate::db::DbState;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ArchivoResumen {
    pub id: String,
    pub fecha_archivo: String,
    pub grupos: i64,
    pub encuentros: i64,
    pub horas: i64,
    pub version_publicada: Option<HorarioVersionResumen>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ArchivoDetalle {
    pub archivo: ArchivoResumen,
    pub horario: Option<HorarioContextoVersion>,
}

fn normalizar_id(raw: &str) -> Result<String, String> {
    let parts: Vec<_> = raw.trim().split('-').collect();
    if parts.len() != 2 || parts[0].len() != 4 {
        return Err("Usa el formato AAAA-C, por ejemplo 2026-1.".to_string());
    }
    let year = parts[0]
        .parse::<u32>()
        .map_err(|_| "El año debe tener cuatro dígitos.".to_string())?;
    let quarter = parts[1]
        .parse::<u8>()
        .map_err(|_| "El cuatrimestre debe ser 1, 2 o 3.".to_string())?;
    if !(1000..=9999).contains(&year) || !(1..=3).contains(&quarter) {
        return Err("El nombre debe incluir un año y cuatrimestre 1, 2 o 3.".to_string());
    }
    Ok(format!("{year}-{quarter}"))
}

fn archive_dir(state: &DbState) -> Result<PathBuf, String> {
    let base = state
        .path
        .parent()
        .ok_or_else(|| "No se encontró la carpeta de datos de la app.".to_string())?;
    Ok(base.join("Archivos"))
}

fn archive_path(conn: &Connection, id: &str) -> Result<PathBuf, String> {
    conn.query_row(
        "SELECT ruta_db FROM archivos_cuatrimestre WHERE id = ?1",
        params![id],
        |row| row.get::<_, String>(0),
    )
    .map(PathBuf::from)
    .map_err(|_| format!("No se encontró el archivo {id}."))
}

fn read_archivo(conn: &Connection, id: &str) -> Result<ArchivoResumen, String> {
    conn.query_row(
        "SELECT a.id, a.fecha_archivo, a.grupos, a.encuentros, a.horas,
                a.version_publicada_json
         FROM archivos_cuatrimestre a WHERE a.id = ?1",
        params![id],
        |row| {
            let published_raw: Option<String> = row.get(5)?;
            Ok(ArchivoResumen {
                id: row.get(0)?,
                fecha_archivo: row.get(1)?,
                grupos: row.get(2)?,
                encuentros: row.get(3)?,
                horas: row.get(4)?,
                version_publicada: published_raw
                    .as_deref()
                    .and_then(|raw| serde_json::from_str(raw).ok()),
            })
        },
    )
    .map_err(|e| e.to_string())
}

fn create_snapshot(conn: &Connection, path: &Path) -> Result<(), String> {
    let result = (|| {
        let destination = path.to_string_lossy().replace('\'', "''");
        conn.execute_batch(&format!("VACUUM INTO '{destination}'"))
            .map_err(|e| format!("No se pudo guardar la copia del cuatrimestre: {e}"))?;
        let snapshot = Connection::open(path).map_err(|e| e.to_string())?;
        let check: String = snapshot
            .query_row("PRAGMA quick_check", [], |row| row.get(0))
            .map_err(|e| e.to_string())?;
        if check != "ok" {
            return Err(format!("La copia no superó la verificación de SQLite: {check}"));
        }
        Ok(())
    })();
    if result.is_err() {
        let _ = fs::remove_file(path);
    }
    result
}

#[tauri::command]
pub fn list_archivos(state: State<DbState>) -> Result<Vec<ArchivoResumen>, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare("SELECT id FROM archivos_cuatrimestre ORDER BY fecha_archivo DESC, id DESC")
        .map_err(|e| e.to_string())?;
    let ids = stmt
        .query_map([], |row| row.get::<_, String>(0))
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    ids.iter().map(|id| read_archivo(&conn, id)).collect()
}

#[tauri::command]
pub fn archivar_cuatrimestre(
    state: State<DbState>,
    nombre: String,
) -> Result<ArchivoResumen, String> {
    let id = normalizar_id(&nombre)?;
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let exists: bool = conn
        .query_row(
            "SELECT EXISTS(SELECT 1 FROM archivos_cuatrimestre WHERE id = ?1)",
            params![&id],
            |row| row.get(0),
        )
        .map_err(|e| e.to_string())?;
    if exists {
        return Err(format!("El cuatrimestre {id} ya está archivado."));
    }

    let dir = archive_dir(&state)?;
    fs::create_dir_all(&dir).map_err(|e| format!("No se pudo preparar Archivos: {e}"))?;
    let snapshot_path = dir.join(format!("{id}.sqlite"));
    if snapshot_path.exists() {
        return Err(format!("Ya existe un archivo local llamado {id}."));
    }
    let versiones = list_versiones_db(&conn)?;
    let publicada = versiones.iter().find(|v| v.estado == "publicada").cloned();
    let grupos: i64 = conn
        .query_row("SELECT COUNT(*) FROM grupos", [], |row| row.get(0))
        .map_err(|e| e.to_string())?;
    let encuentros: i64 = conn
        .query_row("SELECT COUNT(*) FROM encuentros", [], |row| row.get(0))
        .map_err(|e| e.to_string())?;
    let horas: i64 = conn
        .query_row("SELECT COALESCE(SUM(horas_semanales), 0) FROM encuentros", [], |row| row.get(0))
        .map_err(|e| e.to_string())?;
    let published_json = publicada
        .as_ref()
        .map(serde_json::to_string)
        .transpose()
        .map_err(|e| e.to_string())?;
    create_snapshot(&conn, &snapshot_path)?;
    let insert_result = conn.execute(
        "INSERT INTO archivos_cuatrimestre
            (id, ruta_db, grupos, encuentros, horas, version_publicada_id, version_publicada_json)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![
            &id,
            snapshot_path.to_string_lossy().as_ref(),
            grupos,
            encuentros,
            horas,
            publicada.as_ref().map(|v| v.id.as_str()),
            published_json,
        ],
    );
    if let Err(error) = insert_result {
        let _ = fs::remove_file(&snapshot_path);
        return Err(error.to_string());
    }
    read_archivo(&conn, &id)
}

#[tauri::command]
pub fn limpiar_activo_archivado(
    state: State<DbState>,
    archivo_id: String,
) -> Result<u64, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let path = archive_path(&conn, &archivo_id)?;
    if !path.is_file() {
        return Err(format!("No se encontró la copia local de {archivo_id}; no se limpió el periodo activo."));
    }
    let snapshot = Connection::open(&path).map_err(|e| e.to_string())?;
    let check: String = snapshot
        .query_row("PRAGMA quick_check", [], |row| row.get(0))
        .map_err(|e| e.to_string())?;
    if check != "ok" {
        return Err(format!("La copia de {archivo_id} no pasó la verificación; no se limpió el periodo activo."));
    }
    bulk_delete_db(&conn, "global")
}

#[tauri::command]
pub fn get_archivo_detalle(
    state: State<DbState>,
    archivo_id: String,
) -> Result<ArchivoDetalle, String> {
    let (summary, path) = {
        let conn = state.conn.lock().map_err(|e| e.to_string())?;
        (read_archivo(&conn, &archivo_id)?, archive_path(&conn, &archivo_id)?)
    };
    let archived = Connection::open(path).map_err(|e| format!("No se pudo abrir {archivo_id}: {e}"))?;
    let version_id = summary
        .version_publicada
        .as_ref()
        .map(|version| version.id.clone())
        .or_else(|| list_versiones_db(&archived).ok()?.first().map(|v| v.id.clone()));
    let horario = version_id
        .as_deref()
        .map(|id| get_horario_version_db(&archived, id))
        .transpose()?;
    Ok(ArchivoDetalle { archivo: summary, horario })
}

#[tauri::command]
pub fn restaurar_archivo(
    state: State<DbState>,
    archivo_id: String,
) -> Result<HorarioVersionResumen, String> {
    let (path, published_id) = {
        let conn = state.conn.lock().map_err(|e| e.to_string())?;
        let path = archive_path(&conn, &archivo_id)?;
        let archived = Connection::open(&path).map_err(|e| e.to_string())?;
        let versions = list_versiones_db(&archived)?;
        let preferred = read_archivo(&conn, &archivo_id)?
            .version_publicada
            .map(|version| version.id)
            .or_else(|| versions.first().map(|version| version.id.clone()));
        (path, preferred)
    };
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    let active_count: i64 = conn
        .query_row(
            "SELECT (SELECT COUNT(*) FROM grupos) + (SELECT COUNT(*) FROM asignaturas) +
                    (SELECT COUNT(*) FROM docentes) + (SELECT COUNT(*) FROM encuentros) +
                    (SELECT COUNT(*) FROM disponibilidad) + (SELECT COUNT(*) FROM horario_versiones)",
            [],
            |row| row.get(0),
        )
        .map_err(|e| e.to_string())?;
    if active_count != 0 {
        return Err("Para restaurar sin mezclar datos, primero archiva y limpia el periodo activo.".to_string());
    }
    conn.execute("ATTACH DATABASE ?1 AS archivo_origen", params![path.to_string_lossy().as_ref()])
        .map_err(|e| format!("No se pudo abrir el archivo para restaurar: {e}"))?;
    let copy_result = conn.execute_batch(
        "BEGIN IMMEDIATE;
         INSERT INTO main.grupos SELECT * FROM archivo_origen.grupos;
         INSERT INTO main.asignaturas SELECT * FROM archivo_origen.asignaturas;
         INSERT INTO main.docentes SELECT * FROM archivo_origen.docentes;
         INSERT INTO main.encuentros SELECT * FROM archivo_origen.encuentros;
         INSERT INTO main.disponibilidad SELECT * FROM archivo_origen.disponibilidad;
         INSERT INTO main.horario_versiones SELECT * FROM archivo_origen.horario_versiones;
         INSERT INTO main.celdas SELECT * FROM archivo_origen.celdas;
         INSERT INTO main.bloqueos_celda SELECT * FROM archivo_origen.bloqueos_celda;
         COMMIT;",
    );
    if let Err(error) = copy_result {
        let _ = conn.execute_batch("ROLLBACK;");
        let _ = conn.execute_batch("DETACH DATABASE archivo_origen;");
        return Err(format!("No se pudo copiar el archivo al periodo activo: {error}"));
    }
    conn.execute_batch("DETACH DATABASE archivo_origen;")
        .map_err(|e| e.to_string())?;
    match published_id {
        Some(version_id) => restaurar_version_db(
            &conn,
            &version_id,
            Some(format!("Restaurado de {archivo_id}")),
        ),
        None => crear_borrador_vacio_db(&conn, Some(format!("Restaurado de {archivo_id}"))),
    }
}

#[tauri::command]
pub async fn exportar_archivo(
    state: State<'_, DbState>,
    archivo_id: String,
    request: ExportRequest,
) -> Result<ExportResult, String> {
    let path = {
        let conn = state.conn.lock().map_err(|e| e.to_string())?;
        archive_path(&conn, &archivo_id)?
    };
    let archive = Connection::open(path).map_err(|e| format!("No se pudo abrir {archivo_id}: {e}"))?;
    let payload = build_export_payload_db(&archive, &request)?;
    drop(archive);
    tauri::async_runtime::spawn_blocking(move || call_exportador_python(&payload))
        .await
        .map_err(|e| format!("Error en tarea de exportación: {e}"))?
}
