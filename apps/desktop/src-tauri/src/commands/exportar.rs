use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};
use std::io::Write;
use std::process::Stdio;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::commands::datos::{
    list_asignaturas_db, list_docentes_db, list_encuentros_db, list_grupos_db, GrupoView,
};
use crate::commands::generar::{
    get_celdas_version_db, list_versiones_db, load_availability_set, HorarioVersionResumen,
};
use crate::db::DbState;
#[cfg(windows)]
use crate::files::CREATE_NO_WINDOW;
use crate::files::resolve_solver_paths;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExportRequest {
    pub version_id: Option<String>,
    pub agrupacion: String,
    pub formato: String,
    pub ruta: String,
    pub entidad_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExportResult {
    pub ok: bool,
    pub ruta: String,
    pub formato: String,
    pub agrupacion: String,
    pub paginas_o_hojas: i32,
    pub total_celdas: i32,
    pub mensaje: String,
}

#[derive(Debug, Clone, Serialize)]
struct ExportCellPayload {
    dia: i32,
    bloque: i32,
    asignatura: String,
    docente: String,
    grupo: String,
    color: String,
    fija: bool,
}

#[derive(Debug, Clone, Serialize)]
struct ExportMatrixPayload {
    id: String,
    titulo: String,
    subtitulo: String,
    total_horas: usize,
    celdas: Vec<ExportCellPayload>,
}

#[derive(Debug, Clone, Serialize)]
struct ExportEncuentroRow {
    pe: String,
    periodo: String,
    grupo_letra: String,
    asignatura: String,
    docente: String,
    horas_semanales: i32,
    contrato: String,
}

#[derive(Debug, Clone, Serialize)]
struct ExportDocenteDispRow {
    nombre: String,
    correo: String,
    dias: Vec<String>,
    hd: i32,
    ha: i32,
    holgura: i32,
    comentarios: String,
}

fn format_availability_days(slots: &BTreeSet<(i32, i32)>) -> Vec<String> {
    (1..=5)
        .map(|dia| {
            slots
                .iter()
                .filter(|&&(d, _)| d == dia)
                .map(|&(_, bloque)| {
                    let start_h = 7 + bloque;
                    let end_h = 8 + bloque;
                    format!("{start_h:02} - {end_h:02}")
                })
                .collect::<Vec<_>>()
                .join(", ")
        })
        .collect()
}

fn resolve_target_version(
    conn: &Connection,
    requested_id: Option<&str>,
) -> Result<HorarioVersionResumen, String> {
    let versiones = list_versiones_db(conn)?;
    if versiones.is_empty() {
        return Err(
            "No hay versiones de horario generadas todavía. Genera un horario antes de exportar."
                .to_string(),
        );
    }

    if let Some(vid) = requested_id.map(str::trim).filter(|s| !s.is_empty()) {
        return versiones
            .into_iter()
            .find(|v| v.id == vid)
            .ok_or_else(|| format!("No se encontró la versión '{vid}'."));
    }

    if let Some(pub_ver) = versiones.iter().find(|v| v.estado == "publicada").cloned() {
        return Ok(pub_ver);
    }

    Ok(versiones.into_iter().next().unwrap())
}

fn load_pinned_slots(conn: &Connection, version_id: &str) -> Result<HashSet<(String, i32, i32)>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT encuentro_id, dia, hora
             FROM bloqueos_celda
             WHERE tipo = 'pin' AND (version_id = ?1 OR version_id IS NULL)",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![version_id], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, i32>(1)?, r.get::<_, i32>(2)?))
        })
        .map_err(|e| e.to_string())?;
    let mut set = HashSet::new();
    for r in rows {
        set.insert(r.map_err(|e| e.to_string())?);
    }
    Ok(set)
}

pub fn build_export_payload_db(
    conn: &Connection,
    req: &ExportRequest,
) -> Result<serde_json::Value, String> {
    let agrupacion = req.agrupacion.trim().to_ascii_lowercase();
    let formato = req.formato.trim().to_ascii_lowercase();
    let filter_id = req
        .entidad_id
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty());

    if !matches!(
        agrupacion.as_str(),
        "grupo" | "docente" | "asignatura" | "encuentros"
    ) {
        return Err(format!("Agrupación no válida: '{}'.", req.agrupacion));
    }
    if !matches!(formato.as_str(), "pdf" | "xlsx" | "csv") {
        return Err(format!("Formato de exportación no válido: '{}'.", req.formato));
    }
    if req.ruta.trim().is_empty() {
        return Err("Selecciona una ruta de archivo válida para guardar.".to_string());
    }

    if agrupacion == "encuentros" {
        let grupos: HashMap<String, GrupoView> = list_grupos_db(conn, None)?
            .into_iter()
            .map(|g| (g.id.clone(), g))
            .collect();
        let docentes = list_docentes_db(conn)?;
        let docentes_by_id: HashMap<String, (String, String)> = docentes
            .iter()
            .map(|d| (d.id.clone(), (d.nombre.clone(), d.contrato.clone())))
            .collect();

        let mut encuentros_list = list_encuentros_db(conn, filter_id.map(str::to_string))?;
        encuentros_list.sort_by(|a, b| {
            a.grupo_id
                .cmp(&b.grupo_id)
                .then(a.asignatura_nombre.cmp(&b.asignatura_nombre))
        });

        let mut enc_rows: Vec<ExportEncuentroRow> = Vec::with_capacity(encuentros_list.len());
        let mut doc_ids_seen = HashSet::new();
        for e in &encuentros_list {
            let grupo = grupos.get(&e.grupo_id);
            let (pe, periodo, letra) = match grupo {
                Some(g) => (g.programa.clone(), g.periodo.clone(), g.letra.clone()),
                None => {
                    let parts: Vec<&str> = e.grupo_id.split('.').collect();
                    (
                        parts.first().copied().unwrap_or("").to_string(),
                        parts.get(1).copied().unwrap_or(&e.grupo_periodo).to_string(),
                        parts.get(2).copied().unwrap_or("").to_string(),
                    )
                }
            };
            let contrato = docentes_by_id
                .get(&e.docente_id)
                .map(|(_, c)| c.clone())
                .unwrap_or_else(|| "PTC".to_string());
            doc_ids_seen.insert(e.docente_id.clone());
            enc_rows.push(ExportEncuentroRow {
                pe,
                periodo,
                grupo_letra: letra,
                asignatura: e.asignatura_nombre.clone(),
                docente: e.docente_nombre.clone(),
                horas_semanales: e.horas_semanales,
                contrato,
            });
        }

        let mut disp_rows: Vec<ExportDocenteDispRow> = Vec::new();
        for d in &docentes {
            if filter_id.is_some() && !doc_ids_seen.contains(&d.id) {
                continue;
            }
            let slots = load_availability_set(conn, "docente", &d.id, false)?;
            let hd = slots.len() as i32;
            let ha = d.carga_asignada;
            disp_rows.push(ExportDocenteDispRow {
                nombre: d.nombre.clone(),
                correo: d.correo.clone().unwrap_or_default(),
                dias: format_availability_days(&slots),
                hd,
                ha,
                holgura: hd - ha,
                comentarios: d.comentarios.clone().unwrap_or_default(),
            });
        }

        return Ok(serde_json::json!({
            "ruta": req.ruta,
            "formato": formato,
            "agrupacion": agrupacion,
            "version_nombre": "Catálogo de encuentros",
            "encuentros": enc_rows,
            "docentes_disponibilidad": disp_rows,
        }));
    }

    let version = resolve_target_version(conn, req.version_id.as_deref())?;
    let celdas = get_celdas_version_db(conn, &version.id)?;
    let pinned = load_pinned_slots(conn, &version.id)?;

    let version_label = format!("{} ({})", version.nombre, version.estado);
    let mut matrices: Vec<ExportMatrixPayload> = Vec::new();

    match agrupacion.as_str() {
        "grupo" => {
            let grupos = list_grupos_db(conn, None)?;
            let mut by_grupo: BTreeMap<String, Vec<ExportCellPayload>> = BTreeMap::new();
            for c in &celdas {
                by_grupo.entry(c.grupo_id.clone()).or_default().push(ExportCellPayload {
                    dia: c.dia,
                    bloque: c.hora,
                    asignatura: c.asignatura_nombre.clone(),
                    docente: c.docente_nombre.clone(),
                    grupo: c.grupo_id.clone(),
                    color: c.asignatura_color.clone(),
                    fija: pinned.contains(&(c.encuentro_id.clone(), c.dia, c.hora)),
                });
            }
            for g in grupos {
                if let Some(fid) = filter_id {
                    if g.id != fid {
                        continue;
                    }
                }
                let list = by_grupo.remove(&g.id).unwrap_or_default();
                if list.is_empty() && filter_id.is_none() {
                    continue;
                }
                let total_horas = list.len();
                matrices.push(ExportMatrixPayload {
                    id: g.id.clone(),
                    titulo: g.id.clone(),
                    subtitulo: format!(
                        "Programa {} · Periodo {} · {} horas asignadas",
                        g.programa, g.periodo, total_horas
                    ),
                    total_horas,
                    celdas: list,
                });
            }
        }
        "docente" => {
            let docentes = list_docentes_db(conn)?;
            let mut by_docente: BTreeMap<String, Vec<ExportCellPayload>> = BTreeMap::new();
            for c in &celdas {
                by_docente.entry(c.docente_id.clone()).or_default().push(ExportCellPayload {
                    dia: c.dia,
                    bloque: c.hora,
                    asignatura: c.asignatura_nombre.clone(),
                    docente: c.docente_nombre.clone(),
                    grupo: c.grupo_id.clone(),
                    color: c.asignatura_color.clone(),
                    fija: pinned.contains(&(c.encuentro_id.clone(), c.dia, c.hora)),
                });
            }
            for d in docentes {
                if let Some(fid) = filter_id {
                    if d.id != fid {
                        continue;
                    }
                }
                let list = by_docente.remove(&d.id).unwrap_or_default();
                if list.is_empty() && filter_id.is_none() {
                    continue;
                }
                let total_horas = list.len();
                matrices.push(ExportMatrixPayload {
                    id: d.id.clone(),
                    titulo: d.nombre.clone(),
                    subtitulo: format!(
                        "Contrato {} · {} horas asignadas ({} disponibles)",
                        d.contrato, total_horas, d.slots_disponibles
                    ),
                    total_horas,
                    celdas: list,
                });
            }
        }
        "asignatura" => {
            let asignaturas = list_asignaturas_db(conn, None)?;
            let mut by_asig: BTreeMap<String, Vec<ExportCellPayload>> = BTreeMap::new();
            for c in &celdas {
                by_asig.entry(c.asignatura_id.clone()).or_default().push(ExportCellPayload {
                    dia: c.dia,
                    bloque: c.hora,
                    asignatura: c.asignatura_nombre.clone(),
                    docente: c.docente_nombre.clone(),
                    grupo: c.grupo_id.clone(),
                    color: c.asignatura_color.clone(),
                    fija: pinned.contains(&(c.encuentro_id.clone(), c.dia, c.hora)),
                });
            }
            for a in asignaturas {
                if let Some(fid) = filter_id {
                    if a.id != fid {
                        continue;
                    }
                }
                let list = by_asig.remove(&a.id).unwrap_or_default();
                if list.is_empty() && filter_id.is_none() {
                    continue;
                }
                let total_horas = list.len();
                let grupos_cnt = list
                    .iter()
                    .map(|c| c.grupo.as_str())
                    .collect::<HashSet<_>>()
                    .len();
                matrices.push(ExportMatrixPayload {
                    id: a.id.clone(),
                    titulo: a.nombre.clone(),
                    subtitulo: format!("{grupos_cnt} grupo(s) · {total_horas} horas totales"),
                    total_horas,
                    celdas: list,
                });
            }
        }
        _ => unreachable!(),
    }

    if matrices.is_empty() {
        return Err(
            "La versión seleccionada no contiene celdas asignadas para la entidad o agrupación indicada."
                .to_string(),
        );
    }

    Ok(serde_json::json!({
        "ruta": req.ruta,
        "formato": formato,
        "agrupacion": agrupacion,
        "version_nombre": version_label,
        "version_creada_en": version.creada_en,
        "matrices": matrices,
    }))
}

fn call_exportador_python(payload: &serde_json::Value) -> Result<ExportResult, String> {
    let (python_exe, solver_dir) = resolve_solver_paths()?;
    let script_path = solver_dir.join("exportador.py");

    let mut cmd = std::process::Command::new(&python_exe);
    cmd.arg(&script_path)
        .env("PYTHONUTF8", "1")
        .env("PYTHONIOENCODING", "utf-8")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("No se pudo ejecutar Python ({}): {e}", python_exe.display()))?;

    if let Some(mut stdin) = child.stdin.take() {
        let json_bytes = serde_json::to_vec(payload).map_err(|e| e.to_string())?;
        stdin
            .write_all(&json_bytes)
            .map_err(|e| format!("Error al enviar datos al exportador: {e}"))?;
    }

    let output = child
        .wait_with_output()
        .map_err(|e| format!("Error al esperar el exportador Python: {e}"))?;

    let stdout_str = String::from_utf8_lossy(&output.stdout).to_string();
    if let Ok(parsed) = serde_json::from_str::<ExportResult>(&stdout_str) {
        if parsed.ok && output.status.success() {
            return Ok(parsed);
        }
        return Err(parsed.mensaje);
    }

    let stderr = String::from_utf8_lossy(&output.stderr);
    Err(format!("El exportador devolvió un error: {stderr} {stdout_str}"))
}

#[tauri::command]
pub async fn exportar_horario(
    state: State<'_, DbState>,
    request: ExportRequest,
) -> Result<ExportResult, String> {
    let payload = {
        let conn = state
            .conn
            .lock()
            .map_err(|_| "Error al acceder a la base de datos.".to_string())?;
        build_export_payload_db(&conn, &request)?
    };

    tauri::async_runtime::spawn_blocking(move || call_exportador_python(&payload))
        .await
        .map_err(|e| format!("Error en tarea de exportación: {e}"))?
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::commands::datos::{
        create_asignatura_db, create_docente_db, create_encuentro_db, create_grupo_db,
        save_disponibilidad_db, AsignaturaInput, DisponibilidadSlot, DocenteInput, EncuentroInput,
        GrupoInput,
    };

    fn setup_mem_db() -> Connection {
        let conn = Connection::open_in_memory().expect("in-memory sqlite");
        conn.execute_batch("PRAGMA foreign_keys = ON;").unwrap();
        conn.execute_batch(include_str!("../db/schema.sql")).unwrap();
        conn
    }

    fn seed_it2id_01a_35h(conn: &Connection) -> String {
        create_grupo_db(
            conn,
            GrupoInput {
                programa: "IT2iD".to_string(),
                periodo: "01".to_string(),
                letra: "A".to_string(),
            },
        )
        .unwrap();

        let doc = create_docente_db(
            conn,
            DocenteInput {
                nombre: "María del Carmen Mijangos".to_string(),
                contrato: "PTC".to_string(),
                correo: Some("mmijangos@uni.edu".to_string()),
                color: None,
                comentarios: Some("Nota informativa".to_string()),
            },
        )
        .unwrap();

        let mut all_slots = Vec::new();
        for dia in 1..=5 {
            for hora in 1..=8 {
                all_slots.push(DisponibilidadSlot {
                    dia,
                    hora,
                    disponible: true,
                });
            }
        }
        save_disponibilidad_db(conn, "docente", &doc.id, all_slots).unwrap();

        let subjects = [
            ("Matemáticas", 7),
            ("Programación", 6),
            ("Inglés", 5),
            ("Física", 5),
            ("Química", 4),
            ("Comunicación", 4),
            ("Tutoría", 4),
        ];

        conn.execute(
            "INSERT INTO horario_versiones (id, nombre, estado)
             VALUES ('v_pub', 'Versión Pública', 'publicada')",
            [],
        )
        .unwrap();

        let mut slot_idx = 0;
        for (name, hrs) in subjects {
            let asig = create_asignatura_db(
                conn,
                AsignaturaInput {
                    nombre: name.to_string(),
                    color: None,
                    periodos: vec![1],
                },
            )
            .unwrap();
            let enc = create_encuentro_db(
                conn,
                EncuentroInput {
                    grupo_id: "IT2iD.01.A".to_string(),
                    asignatura_id: asig.id.clone(),
                    docente_id: doc.id.clone(),
                    horas_semanales: hrs,
                    forzar_periodo: None,
                },
            )
            .unwrap();
            for _ in 0..hrs {
                let dia = (slot_idx / 7) + 1;
                let hora = (slot_idx % 7) + 1;
                conn.execute(
                    "INSERT INTO celdas (version_id, encuentro_id, dia, hora)
                     VALUES ('v_pub', ?1, ?2, ?3)",
                    params![enc.id, dia, hora],
                )
                .unwrap();
                if slot_idx == 0 {
                    conn.execute(
                        "INSERT INTO bloqueos_celda (version_id, encuentro_id, dia, hora, tipo)
                         VALUES ('v_pub', ?1, ?2, ?3, 'pin')",
                        params![enc.id, dia, hora],
                    )
                    .unwrap();
                }
                slot_idx += 1;
            }
        }
        doc.id
    }

    #[test]
    fn build_export_payload_grupo_35h_y_encuentros_ciclo_cerrado() {
        let conn = setup_mem_db();
        let doc_id = seed_it2id_01a_35h(&conn);

        let payload_grp = build_export_payload_db(
            &conn,
            &ExportRequest {
                version_id: None,
                agrupacion: "grupo".to_string(),
                formato: "pdf".to_string(),
                ruta: "salida.pdf".to_string(),
                entidad_id: Some("IT2iD.01.A".to_string()),
            },
        )
        .unwrap();
        let matrices = payload_grp["matrices"].as_array().unwrap();
        assert_eq!(matrices.len(), 1);
        assert_eq!(matrices[0]["titulo"], "IT2iD.01.A");
        assert_eq!(matrices[0]["total_horas"], 35);
        let celdas = matrices[0]["celdas"].as_array().unwrap();
        assert_eq!(celdas.len(), 35);
        assert_eq!(celdas[0]["fija"], true);

        let payload_doc = build_export_payload_db(
            &conn,
            &ExportRequest {
                version_id: Some("v_pub".to_string()),
                agrupacion: "docente".to_string(),
                formato: "xlsx".to_string(),
                ruta: "docente.xlsx".to_string(),
                entidad_id: Some(doc_id),
            },
        )
        .unwrap();
        assert_eq!(payload_doc["matrices"][0]["total_horas"], 35);

        let payload_enc = build_export_payload_db(
            &conn,
            &ExportRequest {
                version_id: None,
                agrupacion: "encuentros".to_string(),
                formato: "xlsx".to_string(),
                ruta: "catalogo.xlsx".to_string(),
                entidad_id: None,
            },
        )
        .unwrap();
        assert_eq!(payload_enc["encuentros"].as_array().unwrap().len(), 7);
        let disp = payload_enc["docentes_disponibilidad"].as_array().unwrap();
        assert_eq!(disp.len(), 1);
        assert_eq!(disp[0]["hd"], 40);
        assert_eq!(disp[0]["ha"], 35);
        assert_eq!(disp[0]["holgura"], 5);
        assert!(disp[0]["dias"][0].as_str().unwrap().contains("08 - 09"));
    }
}
