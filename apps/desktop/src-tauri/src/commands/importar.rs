use std::collections::{BTreeSet, HashMap, HashSet};
use std::io::Write;
use std::process::Stdio;

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::commands::datos::{generate_id, next_free_color, normalize_text, parse_periodos_json};
use crate::db::DbState;
use crate::files::build_python_tool_command;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ImportInspectRequest {
    pub ruta: String,
    pub tipo: String,
    pub hoja: Option<String>,
    pub hoja_encuentros: Option<String>,
    pub hoja_disponibilidad: Option<String>,
    pub mapeos: Option<HashMap<String, HashMap<String, Option<String>>>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ImportErrorFila {
    pub hoja: String,
    pub fila: i32,
    pub campo: String,
    pub mensaje: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ImportHojaPreview {
    pub tipo_hoja: String,
    pub hoja: String,
    pub columnas_archivo: Vec<String>,
    pub mapeo: HashMap<String, Option<String>>,
    pub campos_requeridos: Vec<String>,
    pub campos_opcionales: Vec<String>,
    pub filas_leidas: i32,
    pub filas_validas: i32,
    pub errores: Vec<ImportErrorFila>,
    pub muestra: Vec<serde_json::Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ImportResumenEntidades {
    pub grupos: i32,
    pub asignaturas: i32,
    pub docentes: i32,
    pub encuentros: i32,
    pub docentes_sin_disponibilidad: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ImportPreviewResult {
    pub ok: bool,
    pub ruta: String,
    pub formato: String,
    pub codificacion: Option<String>,
    pub separador: Option<String>,
    pub hojas_disponibles: Vec<String>,
    pub hojas_preview: Vec<ImportHojaPreview>,
    pub resumen_entidades: ImportResumenEntidades,
    pub errores_bloqueantes: Vec<String>,
    pub advertencias: Vec<String>,
    pub tiene_errores_bloqueantes: bool,
}

#[derive(Debug, Clone, Deserialize)]
struct ImportGrupoRecord {
    id: String,
    programa: String,
    periodo: String,
    letra: String,
}

#[derive(Debug, Clone, Deserialize)]
struct ImportAsignaturaRecord {
    nombre: String,
    nombre_norm: String,
    periodos: Vec<i32>,
    color: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
struct ImportSlotRecord {
    dia: i32,
    hora: i32,
    disponible: bool,
}

#[derive(Debug, Clone, Deserialize)]
struct ImportDocenteRecord {
    nombre: String,
    nombre_norm: String,
    contrato: String,
    correo: Option<String>,
    color: Option<String>,
    comentarios: Option<String>,
    slots: Option<Vec<ImportSlotRecord>>,
}

#[derive(Debug, Clone, Deserialize)]
struct ImportEncuentroRecord {
    grupo_id: String,
    asignatura_norm: String,
    docente_norm: String,
    horas: i32,
    #[serde(default)]
    es_tutoria: bool,
    #[serde(default)]
    grupo_acoplado_id: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
struct ImportRegistrosBundle {
    grupos: Vec<ImportGrupoRecord>,
    asignaturas: Vec<ImportAsignaturaRecord>,
    docentes: Vec<ImportDocenteRecord>,
    encuentros: Vec<ImportEncuentroRecord>,
}

#[derive(Debug, Clone, Deserialize)]
struct ImportadorFullResponse {
    ok: bool,
    ruta: String,
    formato: String,
    codificacion: Option<String>,
    separador: Option<String>,
    hojas_disponibles: Vec<String>,
    hojas_preview: Vec<ImportHojaPreview>,
    resumen_entidades: ImportResumenEntidades,
    errores_bloqueantes: Vec<String>,
    advertencias: Vec<String>,
    tiene_errores_bloqueantes: bool,
    registros: ImportRegistrosBundle,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq, Eq)]
pub struct ImportEntityStats {
    pub nuevos: i32,
    pub actualizados: i32,
    pub sin_cambios: i32,
    pub eliminados: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ImportExecuteReport {
    pub grupos: ImportEntityStats,
    pub asignaturas: ImportEntityStats,
    pub docentes: ImportEntityStats,
    pub encuentros: ImportEntityStats,
    pub disponibilidades_actualizadas: i32,
    pub docentes_pendientes: Vec<String>,
    pub advertencias: Vec<String>,
}

fn call_importador_python(payload: &serde_json::Value) -> Result<String, String> {
    let mut cmd = build_python_tool_command(Some("--importador"), "importador.py")?;
    cmd.stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("No se pudo ejecutar el importador local: {e}"))?;

    if let Some(mut stdin) = child.stdin.take() {
        let json_bytes = serde_json::to_vec(payload).map_err(|e| e.to_string())?;
        stdin
            .write_all(&json_bytes)
            .map_err(|e| format!("Error al enviar JSON al importador: {e}"))?;
    }

    let output = child
        .wait_with_output()
        .map_err(|e| format!("Error al esperar el importador Python: {e}"))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        let stdout = String::from_utf8_lossy(&output.stdout);
        return Err(format!("El importador devolvió un error: {stderr} {stdout}"));
    }

    String::from_utf8(output.stdout).map_err(|e| format!("Salida UTF-8 inválida del importador: {e}"))
}

fn invoke_inspect(request: &ImportInspectRequest) -> Result<ImportadorFullResponse, String> {
    let payload = serde_json::json!({
        "accion": "inspect",
        "ruta": request.ruta,
        "tipo": request.tipo,
        "hoja": request.hoja,
        "hoja_encuentros": request.hoja_encuentros,
        "hoja_disponibilidad": request.hoja_disponibilidad,
        "mapeos": request.mapeos,
    });
    let raw_out = call_importador_python(&payload)?;
    serde_json::from_str::<ImportadorFullResponse>(&raw_out)
        .map_err(|e| format!("Respuesta JSON inválida del importador: {e}"))
}

fn apply_import_to_db(
    conn: &Connection,
    registros: &ImportRegistrosBundle,
    docentes_sin_disp: &[String],
    advertencias: &[String],
) -> Result<ImportExecuteReport, String> {
    let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;

    let mut grupos_stats = ImportEntityStats::default();
    let mut asigs_stats = ImportEntityStats::default();
    let mut docs_stats = ImportEntityStats::default();
    let mut encs_stats = ImportEntityStats::default();
    let mut disp_updated = 0_i32;

    // 1. Grupos (upsert por id = PE.Periodo.Letra)
    let mut existing_grupos: HashSet<String> = {
        let mut stmt = tx
            .prepare("SELECT id FROM grupos")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| r.get::<_, String>(0))
            .map_err(|e| e.to_string())?;
        rows.collect::<Result<HashSet<_>, _>>()
            .map_err(|e| e.to_string())?
    };

    for g in &registros.grupos {
        if existing_grupos.contains(&g.id) {
            grupos_stats.sin_cambios += 1;
        } else {
            tx.execute(
                "INSERT INTO grupos (id, programa, periodo, letra) VALUES (?1, ?2, ?3, ?4)",
                params![&g.id, &g.programa, &g.periodo, &g.letra],
            )
            .map_err(|e| e.to_string())?;
            existing_grupos.insert(g.id.clone());
            grupos_stats.nuevos += 1;
        }
    }

    // 2. Asignaturas (clave por nombre normalizado)
    struct ExistingAsig {
        id: String,
        color: String,
        periodos: Vec<i32>,
    }
    let mut asig_by_norm: HashMap<String, ExistingAsig> = HashMap::new();
    let mut used_asig_colors: Vec<String> = Vec::new();
    {
        let mut stmt = tx
            .prepare("SELECT id, nombre, color, periodos FROM asignaturas")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, String>(3)?,
                ))
            })
            .map_err(|e| e.to_string())?;
        for row in rows {
            let (id, nombre, color, per_raw) = row.map_err(|e| e.to_string())?;
            used_asig_colors.push(color.clone());
            let norm = normalize_text(&nombre);
            asig_by_norm.insert(
                norm,
                ExistingAsig {
                    id,
                    color,
                    periodos: parse_periodos_json(&per_raw),
                },
            );
        }
    }

    for a in &registros.asignaturas {
        if let Some(cur) = asig_by_norm.get_mut(&a.nombre_norm) {
            let mut merged: BTreeSet<i32> = cur.periodos.iter().copied().collect();
            for &p in &a.periodos {
                merged.insert(p);
            }
            let merged_vec: Vec<i32> = merged.into_iter().collect();
            let new_color = a
                .color
                .as_deref()
                .map(str::trim)
                .filter(|c| !c.is_empty())
                .map(str::to_ascii_uppercase)
                .unwrap_or_else(|| cur.color.clone());

            if merged_vec != cur.periodos || new_color != cur.color {
                let per_json = serde_json::to_string(&merged_vec).map_err(|e| e.to_string())?;
                tx.execute(
                    "UPDATE asignaturas SET color = ?1, periodos = ?2 WHERE id = ?3",
                    params![&new_color, &per_json, &cur.id],
                )
                .map_err(|e| e.to_string())?;
                cur.periodos = merged_vec;
                cur.color = new_color;
                asigs_stats.actualizados += 1;
            } else {
                asigs_stats.sin_cambios += 1;
            }
        } else {
            let id = generate_id("asig");
            let color = a
                .color
                .as_deref()
                .map(str::trim)
                .filter(|c| !c.is_empty())
                .map(str::to_ascii_uppercase)
                .unwrap_or_else(|| next_free_color(&used_asig_colors));
            used_asig_colors.push(color.clone());
            let mut per_set: BTreeSet<i32> = a.periodos.iter().copied().collect();
            if per_set.is_empty() {
                per_set.insert(1);
            }
            let per_vec: Vec<i32> = per_set.into_iter().collect();
            let per_json = serde_json::to_string(&per_vec).map_err(|e| e.to_string())?;

            tx.execute(
                "INSERT INTO asignaturas (id, nombre, color, periodos) VALUES (?1, ?2, ?3, ?4)",
                params![&id, &a.nombre, &color, &per_json],
            )
            .map_err(|e| e.to_string())?;
            asig_by_norm.insert(
                a.nombre_norm.clone(),
                ExistingAsig {
                    id,
                    color,
                    periodos: per_vec,
                },
            );
            asigs_stats.nuevos += 1;
        }
    }

    // 3. Docentes (clave por nombre_normalizado) + disponibilidad 5x8
    struct ExistingDoc {
        id: String,
        nombre: String,
        contrato: String,
        correo: Option<String>,
        color: String,
        comentarios: Option<String>,
    }
    let mut doc_by_norm: HashMap<String, ExistingDoc> = HashMap::new();
    let mut used_doc_colors: Vec<String> = Vec::new();
    {
        let mut stmt = tx
            .prepare("SELECT id, nombre, nombre_normalizado, contrato, correo, color, comentarios FROM docentes")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, String>(3)?,
                    r.get::<_, Option<String>>(4)?,
                    r.get::<_, String>(5)?,
                    r.get::<_, Option<String>>(6)?,
                ))
            })
            .map_err(|e| e.to_string())?;
        for row in rows {
            let (id, nombre, norm, contrato, correo, color, comentarios) =
                row.map_err(|e| e.to_string())?;
            used_doc_colors.push(color.clone());
            doc_by_norm.insert(
                norm,
                ExistingDoc {
                    id,
                    nombre,
                    contrato,
                    correo,
                    color,
                    comentarios,
                },
            );
        }
    }

    let mut pendientes_set: BTreeSet<String> = docentes_sin_disp.iter().cloned().collect();

    for d in &registros.docentes {
        let doc_id = if let Some(cur) = doc_by_norm.get_mut(&d.nombre_norm) {
            let new_correo = d.correo.clone().or_else(|| cur.correo.clone());
            let new_comentarios = d.comentarios.clone().or_else(|| cur.comentarios.clone());
            let new_color = d
                .color
                .as_deref()
                .map(str::trim)
                .filter(|c| !c.is_empty())
                .map(str::to_ascii_uppercase)
                .unwrap_or_else(|| cur.color.clone());
            let new_contrato = if d.contrato == "PTC" || cur.contrato != "PTC" {
                d.contrato.clone()
            } else {
                cur.contrato.clone()
            };

            let changed = new_correo != cur.correo
                || new_comentarios != cur.comentarios
                || new_color != cur.color
                || new_contrato != cur.contrato;

            if changed {
                tx.execute(
                    "UPDATE docentes SET contrato = ?1, correo = ?2, color = ?3, comentarios = ?4 WHERE id = ?5",
                    params![&new_contrato, &new_correo, &new_color, &new_comentarios, &cur.id],
                )
                .map_err(|e| e.to_string())?;
                cur.contrato = new_contrato;
                cur.correo = new_correo;
                cur.color = new_color;
                cur.comentarios = new_comentarios;
                docs_stats.actualizados += 1;
            } else {
                docs_stats.sin_cambios += 1;
            }
            cur.id.clone()
        } else {
            let id = generate_id("doc");
            let color = d
                .color
                .as_deref()
                .map(str::trim)
                .filter(|c| !c.is_empty())
                .map(str::to_ascii_uppercase)
                .unwrap_or_else(|| next_free_color(&used_doc_colors));
            used_doc_colors.push(color.clone());
            let contrato = if d.contrato == "PTC" { "PTC" } else { "PA" };

            tx.execute(
                "INSERT INTO docentes (id, nombre, nombre_normalizado, contrato, correo, color, comentarios)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                params![
                    &id,
                    &d.nombre,
                    &d.nombre_norm,
                    contrato,
                    &d.correo,
                    &color,
                    &d.comentarios
                ],
            )
            .map_err(|e| e.to_string())?;
            doc_by_norm.insert(
                d.nombre_norm.clone(),
                ExistingDoc {
                    id: id.clone(),
                    nombre: d.nombre.clone(),
                    contrato: contrato.to_string(),
                    correo: d.correo.clone(),
                    color,
                    comentarios: d.comentarios.clone(),
                },
            );
            docs_stats.nuevos += 1;
            id
        };

        if let Some(slots) = &d.slots {
            let mut disp_stmt = tx
                .prepare(
                    "INSERT INTO disponibilidad (entidad_tipo, entidad_id, dia, hora, disponible)
                     VALUES ('docente', ?1, ?2, ?3, ?4)
                     ON CONFLICT (entidad_tipo, entidad_id, dia, hora)
                     DO UPDATE SET disponible = excluded.disponible",
                )
                .map_err(|e| e.to_string())?;
            for s in slots {
                disp_stmt
                    .execute(params![&doc_id, s.dia, s.hora, if s.disponible { 1 } else { 0 }])
                    .map_err(|e| e.to_string())?;
            }
            disp_updated += 1;
            pendientes_set.remove(&d.nombre);
        } else {
            let existing_slots: i32 = tx
                .query_row(
                    "SELECT COUNT(*) FROM disponibilidad WHERE entidad_tipo = 'docente' AND entidad_id = ?1 AND disponible = 1",
                    params![&doc_id],
                    |r| r.get(0),
                )
                .map_err(|e| e.to_string())?;
            if existing_slots == 0 {
                pendientes_set.insert(d.nombre.clone());
            } else {
                pendientes_set.remove(&d.nombre);
            }
        }
    }

    // 4. Encuentros (clave única: grupo_id + asignatura_id)
    struct ExistingEnc {
        id: String,
        docente_id: String,
        horas: i32,
        es_tutoria: bool,
        grupo_acoplado_id: Option<String>,
    }
    let mut enc_by_key: HashMap<(String, String), ExistingEnc> = HashMap::new();
    {
        let mut stmt = tx
            .prepare("SELECT id, grupo_id, asignatura_id, docente_id, horas_semanales, es_tutoria, grupo_acoplado_id FROM encuentros")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, String>(3)?,
                    r.get::<_, i32>(4)?,
                    r.get::<_, bool>(5)?,
                    r.get::<_, Option<String>>(6)?,
                ))
            })
            .map_err(|e| e.to_string())?;
        for row in rows {
            let (id, gid, aid, did, horas, es_tutoria, grupo_acoplado_id) = row.map_err(|e| e.to_string())?;
            enc_by_key.insert(
                (gid, aid),
                ExistingEnc {
                    id,
                    docente_id: did,
                    horas,
                    es_tutoria,
                    grupo_acoplado_id,
                },
            );
        }
    }

    for e in &registros.encuentros {
        let asig = asig_by_norm.get(&e.asignatura_norm).ok_or_else(|| {
            format!(
                "No se resolvió la asignatura '{}' durante la importación.",
                e.asignatura_norm
            )
        })?;
        let doc = doc_by_norm.get(&e.docente_norm).ok_or_else(|| {
            format!(
                "No se resolvió el docente '{}' durante la importación.",
                e.docente_norm
            )
        })?;

        if let Some(host_id) = e.grupo_acoplado_id.as_deref() {
            let host_periodo: Option<String> = tx
                .query_row(
                    "SELECT periodo FROM grupos WHERE id = ?1",
                    params![host_id],
                    |r| r.get(0),
                )
                .optional()
                .map_err(|err| err.to_string())?;
            let host_periodo = host_periodo.ok_or_else(|| {
                format!("No se encontró el grupo anfitrión '{host_id}' de la materia '{}'.", e.asignatura_norm)
            })?;
            let source_periodo: Option<String> = tx
                .query_row(
                    "SELECT periodo FROM grupos WHERE id = ?1",
                    params![&e.grupo_id],
                    |r| r.get(0),
                )
                .optional()
                .map_err(|err| err.to_string())?;
            let source_periodo = source_periodo.ok_or_else(|| {
                format!("No se encontró el grupo de origen '{}' al importar el acoplamiento.", e.grupo_id)
            })?;
            if host_id == e.grupo_id.as_str()
                || source_periodo.trim().parse::<i32>().ok()
                    == host_periodo.trim().parse::<i32>().ok()
            {
                return Err(format!(
                    "El grupo anfitrión '{host_id}' debe ser distinto del grupo de origen '{}' y pertenecer a otro periodo.",
                    e.grupo_id
                ));
            }
        }

        let key = (e.grupo_id.clone(), asig.id.clone());
        if let Some(cur) = enc_by_key.get_mut(&key) {
            if cur.docente_id != doc.id
                || cur.horas != e.horas
                || cur.es_tutoria != e.es_tutoria
                || cur.grupo_acoplado_id != e.grupo_acoplado_id
            {
                tx.execute(
                    "UPDATE encuentros SET docente_id = ?1, horas_semanales = ?2, es_tutoria = ?3, grupo_acoplado_id = ?4 WHERE id = ?5",
                    params![&doc.id, e.horas, e.es_tutoria, e.grupo_acoplado_id.as_deref(), &cur.id],
                )
                .map_err(|err| err.to_string())?;
                cur.docente_id = doc.id.clone();
                cur.horas = e.horas;
                cur.es_tutoria = e.es_tutoria;
                cur.grupo_acoplado_id = e.grupo_acoplado_id.clone();
                encs_stats.actualizados += 1;
            } else {
                encs_stats.sin_cambios += 1;
            }
        } else {
            let id = generate_id("enc");
            tx.execute(
                "INSERT INTO encuentros (id, grupo_id, asignatura_id, docente_id, horas_semanales, es_tutoria, grupo_acoplado_id)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                params![&id, &e.grupo_id, &asig.id, &doc.id, e.horas, e.es_tutoria, e.grupo_acoplado_id.as_deref()],
            )
            .map_err(|err| err.to_string())?;
            enc_by_key.insert(
                key,
                ExistingEnc {
                    id,
                    docente_id: doc.id.clone(),
                    horas: e.horas,
                    es_tutoria: e.es_tutoria,
                    grupo_acoplado_id: e.grupo_acoplado_id.clone(),
                },
            );
            encs_stats.nuevos += 1;
        }
    }

    // Validar que ningún grupo en DB supere 40 h tras la importación
    {
        let mut stmt = tx
            .prepare(
                "SELECT grupo_id, COALESCE(SUM(horas_semanales), 0) AS total
                 FROM encuentros
                 GROUP BY grupo_id
                 HAVING total > 40",
            )
            .map_err(|e| e.to_string())?;
        let mut rows = stmt.query([]).map_err(|e| e.to_string())?;
        if let Some(row) = rows.next().map_err(|e| e.to_string())? {
            let gid: String = row.get(0).map_err(|e| e.to_string())?;
            let total: i32 = row.get(1).map_err(|e| e.to_string())?;
            return Err(format!(
                "Importación cancelada: el grupo '{gid}' alcanzaría {total} horas semanales (máximo permitido: 40 h)."
            ));
        }
    }

    tx.commit().map_err(|e| e.to_string())?;

    let _ = &asig_by_norm;
    let _ = doc_by_norm.values().map(|d| &d.nombre).count();

    Ok(ImportExecuteReport {
        grupos: grupos_stats,
        asignaturas: asigs_stats,
        docentes: docs_stats,
        encuentros: encs_stats,
        disponibilidades_actualizadas: disp_updated,
        docentes_pendientes: pendientes_set.into_iter().collect(),
        advertencias: advertencias.to_vec(),
    })
}

#[tauri::command]
pub async fn preview_importacion(
    request: ImportInspectRequest,
) -> Result<ImportPreviewResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let full = invoke_inspect(&request)?;
        Ok(ImportPreviewResult {
            ok: full.ok,
            ruta: full.ruta,
            formato: full.formato,
            codificacion: full.codificacion,
            separador: full.separador,
            hojas_disponibles: full.hojas_disponibles,
            hojas_preview: full.hojas_preview,
            resumen_entidades: full.resumen_entidades,
            errores_bloqueantes: full.errores_bloqueantes,
            advertencias: full.advertencias,
            tiene_errores_bloqueantes: full.tiene_errores_bloqueantes,
        })
    })
    .await
    .map_err(|e| format!("Error al ejecutar la vista previa: {e}"))?
}

#[cfg(test)]
pub(crate) fn import_file_sync_db(
    conn: &Connection,
    request: &ImportInspectRequest,
) -> Result<ImportExecuteReport, String> {
    let full = invoke_inspect(request)?;
    if full.tiene_errores_bloqueantes {
        return Err(format!(
            "No se puede importar porque existen errores bloqueantes: {}",
            full.errores_bloqueantes.join(" | ")
        ));
    }
    apply_import_to_db(
        conn,
        &full.registros,
        &full.resumen_entidades.docentes_sin_disponibilidad,
        &full.advertencias,
    )
}

#[tauri::command]
pub async fn ejecutar_importacion(
    state: State<'_, DbState>,
    request: ImportInspectRequest,
) -> Result<ImportExecuteReport, String> {
    let full = tauri::async_runtime::spawn_blocking(move || invoke_inspect(&request))
        .await
        .map_err(|e| format!("Error al validar el archivo antes de importar: {e}"))??;

    if full.tiene_errores_bloqueantes {
        return Err(format!(
            "No se puede importar porque existen errores bloqueantes: {}",
            full.errores_bloqueantes.join(" | ")
        ));
    }

    let conn = state
        .conn
        .lock()
        .map_err(|_| "Error interno de bloqueo SQLite".to_string())?;
    apply_import_to_db(
        &conn,
        &full.registros,
        &full.resumen_entidades.docentes_sin_disponibilidad,
        &full.advertencias,
    )
}

#[tauri::command]
pub async fn generar_plantilla_importacion(
    tipo: String,
    formato: String,
    ruta_destino: String,
) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let payload = serde_json::json!({
            "accion": "template",
            "tipo": tipo,
            "formato": formato,
            "ruta_destino": ruta_destino,
        });
        let raw = call_importador_python(&payload)?;
        let parsed: serde_json::Value = serde_json::from_str(&raw)
            .map_err(|e| format!("Respuesta JSON inválida al generar plantilla: {e}"))?;
        if !parsed.get("ok").and_then(|v| v.as_bool()).unwrap_or(false) {
            let msg = parsed
                .get("error")
                .and_then(|v| v.as_str())
                .unwrap_or("Error al generar la plantilla.");
            return Err(msg.to_string());
        }
        Ok(parsed
            .get("ruta")
            .and_then(|v| v.as_str())
            .unwrap_or_default()
            .to_string())
    })
    .await
    .map_err(|e| format!("Error al generar plantilla: {e}"))?
}

#[cfg(test)]
mod tests {
    use super::*;

    fn setup_mem_db() -> Connection {
        let conn = Connection::open_in_memory().expect("in-memory sqlite");
        conn.execute_batch("PRAGMA foreign_keys = ON;").unwrap();
        conn.execute_batch(include_str!("../db/schema.sql")).unwrap();
        conn
    }

    fn build_75_bundle(with_missing_doc_disp: bool) -> ImportRegistrosBundle {
        let mut grupos = Vec::new();
        for i in 0..7 {
            grupos.push(ImportGrupoRecord {
                id: format!("IT2iD.01.{}", (b'A' + i) as char),
                programa: "IT2iD".into(),
                periodo: "01".into(),
                letra: format!("{}", (b'A' + i) as char),
            });
            grupos.push(ImportGrupoRecord {
                id: format!("IT2iD.04.{}", (b'A' + i) as char),
                programa: "IT2iD".into(),
                periodo: "04".into(),
                letra: format!("{}", (b'A' + i) as char),
            });
        }
        for i in 0..6 {
            grupos.push(ImportGrupoRecord {
                id: format!("IT2iD.07.{}", (b'A' + i) as char),
                programa: "IT2iD".into(),
                periodo: "07".into(),
                letra: format!("{}", (b'A' + i) as char),
            });
        }
        assert_eq!(grupos.len(), 20);

        let mut asignaturas = Vec::new();
        for i in 1..=10 {
            asignaturas.push(ImportAsignaturaRecord {
                nombre: format!("Materia Base {i:02}"),
                nombre_norm: format!("MATERIA BASE {i:02}"),
                periodos: vec![1],
                color: None,
            });
        }
        for i in 1..=9 {
            asignaturas.push(ImportAsignaturaRecord {
                nombre: format!("Materia Media {i:02}"),
                nombre_norm: format!("MATERIA MEDIA {i:02}"),
                periodos: vec![4],
                color: None,
            });
            asignaturas.push(ImportAsignaturaRecord {
                nombre: format!("Materia Alta {i:02}"),
                nombre_norm: format!("MATERIA ALTA {i:02}"),
                periodos: vec![7],
                color: None,
            });
        }
        assert_eq!(asignaturas.len(), 28);

        let all_slots: Vec<ImportSlotRecord> = (1..=5)
            .flat_map(|dia| {
                (1..=8).map(move |hora| ImportSlotRecord {
                    dia,
                    hora,
                    disponible: dia <= 4,
                })
            })
            .collect();

        let mut docentes = Vec::new();
        for i in 1..=19 {
            let slots = if with_missing_doc_disp && i == 19 {
                None
            } else {
                Some(all_slots.clone())
            };
            docentes.push(ImportDocenteRecord {
                nombre: format!("Docente {i:02}"),
                nombre_norm: format!("DOCENTE {i:02}"),
                contrato: if i % 2 == 0 { "PTC".into() } else { "PA".into() },
                correo: Some(format!("doc{i}@uni.edu")),
                color: None,
                comentarios: Some("Comentario informativo".into()),
                slots,
            });
        }
        assert_eq!(docentes.len(), 19);

        let mut encuentros = Vec::new();
        let mut doc_i = 0_usize;
        for (g_idx, g) in grupos.iter().enumerate() {
            let pool: Vec<&ImportAsignaturaRecord> = asignaturas
                .iter()
                .filter(|a| a.periodos[0].to_string() == g.periodo.trim_start_matches('0'))
                .collect();
            let count = if g_idx < 15 { 4 } else { 3 };
            for j in 0..count {
                let a = pool[(g_idx * 3 + j) % pool.len()];
                let d = &docentes[doc_i % docentes.len()];
                encuentros.push(ImportEncuentroRecord {
                    grupo_id: g.id.clone(),
                    asignatura_norm: a.nombre_norm.clone(),
                    docente_norm: d.nombre_norm.clone(),
                    horas: if j == 0 { 5 } else { 4 },
                    es_tutoria: false,
                    grupo_acoplado_id: None,
                });
                doc_i += 1;
            }
        }
        assert_eq!(encuentros.len(), 75);

        ImportRegistrosBundle {
            grupos,
            asignaturas,
            docentes,
            encuentros,
        }
    }

    #[test]
    fn importar_75_encuentros_y_reimportar_sin_duplicados() {
        let conn = setup_mem_db();
        let bundle = build_75_bundle(false);

        let rep1 = apply_import_to_db(&conn, &bundle, &[], &[]).unwrap();
        assert_eq!(rep1.grupos.nuevos, 20);
        assert_eq!(rep1.asignaturas.nuevos, 28);
        assert_eq!(rep1.docentes.nuevos, 19);
        assert_eq!(rep1.encuentros.nuevos, 75);
        assert_eq!(rep1.disponibilidades_actualizadas, 19);
        assert!(rep1.docentes_pendientes.is_empty());

        // Re-importar exactamente lo mismo: cero duplicados y todo sin cambios
        let rep2 = apply_import_to_db(&conn, &bundle, &[], &[]).unwrap();
        assert_eq!(rep2.grupos.nuevos, 0);
        assert_eq!(rep2.grupos.sin_cambios, 20);
        assert_eq!(rep2.asignaturas.nuevos, 0);
        assert_eq!(rep2.asignaturas.sin_cambios, 28);
        assert_eq!(rep2.docentes.nuevos, 0);
        assert_eq!(rep2.docentes.sin_cambios, 19);
        assert_eq!(rep2.encuentros.nuevos, 0);
        assert_eq!(rep2.encuentros.actualizados, 0);
        assert_eq!(rep2.encuentros.sin_cambios, 75);

        let count_enc: i32 = conn
            .query_row("SELECT COUNT(*) FROM encuentros", [], |r| r.get(0))
            .unwrap();
        assert_eq!(count_enc, 75);

        // Modificar 1 encuentro y re-importar: actualiza exactamente 1
        let mut bundle_upd = bundle;
        bundle_upd.encuentros[0].horas = 6;
        let rep3 = apply_import_to_db(&conn, &bundle_upd, &[], &[]).unwrap();
        assert_eq!(rep3.encuentros.actualizados, 1);
        assert_eq!(rep3.encuentros.sin_cambios, 74);
    }

    #[test]
    fn docente_sin_disponibilidad_se_crea_con_cero_slots_y_queda_pendiente() {
        let conn = setup_mem_db();
        let bundle = build_75_bundle(true);
        let rep = apply_import_to_db(
            &conn,
            &bundle,
            &["Docente 19".to_string()],
            &[],
        )
        .unwrap();

        assert_eq!(rep.docentes_pendientes, vec!["Docente 19".to_string()]);
        let slots_doc19: i32 = conn
            .query_row(
                "SELECT COUNT(*) FROM disponibilidad d
                 JOIN docentes doc ON doc.id = d.entidad_id
                 WHERE d.entidad_tipo = 'docente'
                   AND doc.nombre_normalizado = 'DOCENTE 19'
                   AND d.disponible = 1",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(slots_doc19, 0);
    }
}
