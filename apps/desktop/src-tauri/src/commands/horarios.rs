use std::collections::{BTreeSet, HashMap};

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::commands::datos::{generate_id, list_encuentros_db, parse_periodos_json, EncuentroView};
use crate::commands::generar::{
    get_celdas_version_db, list_versiones_db, load_availability_set, CeldaVersion,
    HorarioVersionResumen,
};
use crate::db::DbState;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BloqueoCelda {
    pub id: i64,
    pub version_id: Option<String>,
    pub encuentro_id: String,
    pub dia: i32,
    pub hora: i32,
    pub tipo: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HorarioContextoVersion {
    pub version: HorarioVersionResumen,
    pub celdas: Vec<CeldaVersion>,
    pub bloqueos: Vec<BloqueoCelda>,
    pub mascaras_fe: HashMap<String, Vec<[i32; 2]>>,
    pub encuentros: Vec<EncuentroView>,
}

fn ensure_version_borrador(conn: &Connection, version_id: &str) -> Result<String, String> {
    let estado: Option<String> = conn
        .query_row(
            "SELECT estado FROM horario_versiones WHERE id = ?1",
            params![version_id],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?;

    let estado = estado.ok_or_else(|| format!("No se encontró la versión '{version_id}'."))?;
    if estado != "borrador" {
        return Err(format!(
            "La versión está en estado '{estado}' y es de solo lectura. Crea o restaura un borrador para editar."
        ));
    }
    Ok(estado)
}

fn validate_slot_coords(dia: i32, hora: i32) -> Result<(), String> {
    if !(1..=5).contains(&dia) || !(1..=8).contains(&hora) {
        return Err(format!(
            "Slot inválido (día={dia}, hora={hora}). Debe ser Lun–Vie (1–5) y hora 1–8."
        ));
    }
    Ok(())
}

fn check_slot_allowed_fe(
    conn: &Connection,
    encuentro_id: &str,
    dia: i32,
    hora: i32,
) -> Result<(String, String, String, String, String, i32), String> {
    let row: Option<(String, String, String, String, String, String, String, i32)> = conn
        .query_row(
            "SELECT e.grupo_id, g.periodo, e.asignatura_id, a.nombre, a.periodos,
                    e.docente_id, d.nombre, e.horas_semanales
             FROM encuentros e
             JOIN grupos g ON g.id = e.grupo_id
             JOIN asignaturas a ON a.id = e.asignatura_id
             JOIN docentes d ON d.id = e.docente_id
             WHERE e.id = ?1",
            params![encuentro_id],
            |r| {
                Ok((
                    r.get(0)?,
                    r.get(1)?,
                    r.get(2)?,
                    r.get(3)?,
                    r.get(4)?,
                    r.get(5)?,
                    r.get(6)?,
                    r.get(7)?,
                ))
            },
        )
        .optional()
        .map_err(|e| e.to_string())?;

    let (grupo_id, grupo_per, asig_id, asig_nombre, periodos_raw, doc_id, doc_nombre, horas_req) =
        row.ok_or_else(|| format!("No se encontró el encuentro '{encuentro_id}'."))?;

    let asig_periodos = parse_periodos_json(&periodos_raw);
    let grp_per_num = grupo_per.trim().parse::<i32>().unwrap_or(-1);
    if !asig_periodos.contains(&grp_per_num) {
        return Err(format!(
            "H4: '{asig_nombre}' no corresponde al periodo del grupo {grupo_id}."
        ));
    }

    let d_set = load_availability_set(conn, "docente", &doc_id, false)?;
    if !d_set.contains(&(dia, hora)) {
        return Err(format!(
            "H4 (disponibilidad): el docente {doc_nombre} no está disponible en día {dia}, hora {hora}."
        ));
    }

    let a_set = load_availability_set(conn, "asignatura", &asig_id, true)?;
    if !a_set.contains(&(dia, hora)) {
        return Err(format!(
            "H4 (disponibilidad): la asignatura {asig_nombre} no está permitida en día {dia}, hora {hora}."
        ));
    }

    let g_set = load_availability_set(conn, "grupo", &grupo_id, true)?;
    if !g_set.contains(&(dia, hora)) {
        return Err(format!(
            "H4 (disponibilidad): el grupo {grupo_id} no está disponible en día {dia}, hora {hora}."
        ));
    }

    Ok((grupo_id, asig_id, asig_nombre, doc_id, doc_nombre, horas_req))
}

fn check_target_slot_conflicts(
    conn: &Connection,
    version_id: &str,
    encuentro_id: &str,
    grupo_id: &str,
    asig_nombre: &str,
    doc_id: &str,
    doc_nombre: &str,
    dia: i32,
    hora: i32,
    ignore_source: Option<(i32, i32)>,
) -> Result<(), String> {
    // Bloqueo prohibido para ese encuentro
    let is_prohibited: Option<i64> = conn
        .query_row(
            "SELECT id FROM bloqueos_celda
             WHERE version_id = ?1 AND encuentro_id = ?2 AND dia = ?3 AND hora = ?4 AND tipo = 'prohibido'",
            params![version_id, encuentro_id, dia, hora],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?;
    if is_prohibited.is_some() {
        return Err(format!(
            "Slot bloqueado (x[e,t]=0): '{asig_nombre}' tiene prohibido el día {dia}, hora {hora}."
        ));
    }

    // H2: choque de grupo en destino
    let mut g_stmt = conn
        .prepare(
            "SELECT c.encuentro_id, a.nombre
             FROM celdas c
             JOIN encuentros e ON e.id = c.encuentro_id
             JOIN asignaturas a ON a.id = e.asignatura_id
             WHERE c.version_id = ?1 AND e.grupo_id = ?2 AND c.dia = ?3 AND c.hora = ?4",
        )
        .map_err(|e| e.to_string())?;
    let g_rows = g_stmt
        .query_map(params![version_id, grupo_id, dia, hora], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
        })
        .map_err(|e| e.to_string())?;

    for row in g_rows {
        let (other_enc, other_asig) = row.map_err(|e| e.to_string())?;
        if ignore_source == Some((dia, hora)) && other_enc == encuentro_id {
            continue;
        }
        return Err(format!(
            "H2 (choque de grupo): {grupo_id} ya tiene '{other_asig}' en día {dia}, hora {hora}."
        ));
    }

    // H3: choque de docente en destino
    let mut d_stmt = conn
        .prepare(
            "SELECT c.encuentro_id, e.grupo_id, a.nombre
             FROM celdas c
             JOIN encuentros e ON e.id = c.encuentro_id
             JOIN asignaturas a ON a.id = e.asignatura_id
             WHERE c.version_id = ?1 AND e.docente_id = ?2 AND c.dia = ?3 AND c.hora = ?4",
        )
        .map_err(|e| e.to_string())?;
    let d_rows = d_stmt
        .query_map(params![version_id, doc_id, dia, hora], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
            ))
        })
        .map_err(|e| e.to_string())?;

    for row in d_rows {
        let (other_enc, other_grp, other_asig) = row.map_err(|e| e.to_string())?;
        if ignore_source == Some((dia, hora)) && other_enc == encuentro_id {
            continue;
        }
        return Err(format!(
            "H3 (choque de docente): {doc_nombre} ya imparte '{other_asig}' al grupo {other_grp} en día {dia}, hora {hora}."
        ));
    }

    let host_id: Option<String> = conn
        .query_row(
            "SELECT grupo_acoplado_id FROM encuentros WHERE id = ?1",
            params![encuentro_id],
            |r| r.get(0),
        )
        .map_err(|e| e.to_string())?;

    if let Some(host_id) = host_id.as_deref() {
        let host_class: Option<String> = conn
            .query_row(
                "SELECT a.nombre
                 FROM celdas c JOIN encuentros e ON e.id = c.encuentro_id
                 JOIN asignaturas a ON a.id = e.asignatura_id
                 WHERE c.version_id = ?1 AND e.grupo_id = ?2 AND c.dia = ?3 AND c.hora = ?4
                 LIMIT 1",
                params![version_id, host_id, dia, hora],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?;
        if let Some(subject) = host_class {
            return Err(format!(
                "H12 (acoplamiento): el grupo anfitrión {host_id} ya tiene '{subject}' en día {dia}, hora {hora}."
            ));
        }

        let other_coupled: Option<(String, String)> = conn
            .query_row(
                "SELECT e.id, a.nombre
                 FROM celdas c JOIN encuentros e ON e.id = c.encuentro_id
                 JOIN asignaturas a ON a.id = e.asignatura_id
                 WHERE c.version_id = ?1 AND e.grupo_acoplado_id = ?2
                   AND c.dia = ?3 AND c.hora = ?4 AND e.id <> ?5
                 LIMIT 1",
                params![version_id, host_id, dia, hora, encuentro_id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()
            .map_err(|e| e.to_string())?;
        if let Some((_, subject)) = other_coupled {
            return Err(format!(
                "H12 (acoplamiento): otra clase acoplada a {host_id} ya ocupa el día {dia}, hora {hora} ('{subject}')."
            ));
        }
    }

    let hosted_class: Option<(String, String)> = conn
        .query_row(
            "SELECT e.grupo_acoplado_id, a.nombre
             FROM celdas c JOIN encuentros e ON e.id = c.encuentro_id
             JOIN asignaturas a ON a.id = e.asignatura_id
             WHERE c.version_id = ?1 AND e.grupo_acoplado_id = ?2
               AND c.dia = ?3 AND c.hora = ?4 AND e.id <> ?5
             LIMIT 1",
            params![version_id, grupo_id, dia, hora, encuentro_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()
        .map_err(|e| e.to_string())?;
    if let Some((host, subject)) = hosted_class {
        return Err(format!(
            "H12 (acoplamiento): {grupo_id} es anfitrión de '{subject}' acoplada a {host} en día {dia}, hora {hora}."
        ));
    }

    let remove_slot = ignore_source.filter(|(source_day, _)| *source_day == dia);
    validate_group_day_tutoria(
        conn,
        version_id,
        grupo_id,
        dia,
        remove_slot.map(|_| encuentro_id),
        remove_slot.map(|(_, source_hour)| source_hour),
        Some((encuentro_id, hora)),
    )?;

    Ok(())
}

fn validate_group_day_tutoria(
    conn: &Connection,
    version_id: &str,
    grupo_id: &str,
    dia: i32,
    removed_encuentro: Option<&str>,
    removed_hora: Option<i32>,
    added: Option<(&str, i32)>,
) -> Result<(), String> {
    let mut stmt = conn
        .prepare(
            "SELECT c.hora, e.id, e.es_tutoria
             FROM celdas c JOIN encuentros e ON e.id = c.encuentro_id
             WHERE c.version_id = ?1 AND e.grupo_id = ?2 AND c.dia = ?3",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![version_id, grupo_id, dia], |r| {
            Ok((r.get::<_, i32>(0)?, r.get::<_, String>(1)?, r.get::<_, bool>(2)?))
        })
        .map_err(|e| e.to_string())?;
    let mut classes = Vec::new();
    for row in rows {
        let (hour, id, is_tutoria) = row.map_err(|e| e.to_string())?;
        if removed_encuentro == Some(id.as_str()) && removed_hora == Some(hour) {
            continue;
        }
        classes.push((hour, id, is_tutoria));
    }
    drop(stmt);
    if let Some((id, hour)) = added {
        let is_tutoria: bool = conn
            .query_row(
                "SELECT es_tutoria FROM encuentros WHERE id = ?1",
                params![id],
                |r| r.get(0),
            )
            .map_err(|e| e.to_string())?;
        classes.push((hour, id.to_string(), is_tutoria));
    }

    for (hour, id, is_tutoria) in &classes {
        if !is_tutoria {
            continue;
        }
        let has_before = classes.iter().any(|(other_hour, other_id, _)| {
            other_id != id && other_hour < hour
        });
        let has_after = classes.iter().any(|(other_hour, other_id, _)| {
            other_id != id && other_hour > hour
        });
        if !has_before || !has_after {
            return Err("La tutoría no puede ser la primera ni la última clase del día".to_string());
        }
    }
    Ok(())
}

pub fn get_horario_version_db(
    conn: &Connection,
    version_id: &str,
) -> Result<HorarioContextoVersion, String> {
    let versiones = list_versiones_db(conn)?;
    let version = versiones
        .into_iter()
        .find(|v| v.id == version_id)
        .ok_or_else(|| format!("No se encontró la versión '{version_id}'."))?;

    let celdas = get_celdas_version_db(conn, version_id)?;
    let encuentros = list_encuentros_db(conn, None)?;

    let mut b_stmt = conn
        .prepare(
            "SELECT id, version_id, encuentro_id, dia, hora, tipo
             FROM bloqueos_celda
             WHERE version_id = ?1 OR version_id IS NULL
             ORDER BY id",
        )
        .map_err(|e| e.to_string())?;
    let bloqueos = b_stmt
        .query_map(params![version_id], |r| {
            Ok(BloqueoCelda {
                id: r.get(0)?,
                version_id: r.get(1)?,
                encuentro_id: r.get(2)?,
                dia: r.get(3)?,
                hora: r.get(4)?,
                tipo: r.get(5)?,
            })
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;

    let mut doc_cache: HashMap<String, BTreeSet<(i32, i32)>> = HashMap::new();
    let mut asig_cache: HashMap<String, BTreeSet<(i32, i32)>> = HashMap::new();
    let mut grp_cache: HashMap<String, BTreeSet<(i32, i32)>> = HashMap::new();
    let mut mascaras_fe: HashMap<String, Vec<[i32; 2]>> = HashMap::new();

    for e in &encuentros {
        if !doc_cache.contains_key(&e.docente_id) {
            doc_cache.insert(
                e.docente_id.clone(),
                load_availability_set(conn, "docente", &e.docente_id, false)?,
            );
        }
        if !asig_cache.contains_key(&e.asignatura_id) {
            asig_cache.insert(
                e.asignatura_id.clone(),
                load_availability_set(conn, "asignatura", &e.asignatura_id, true)?,
            );
        }
        if !grp_cache.contains_key(&e.grupo_id) {
            grp_cache.insert(
                e.grupo_id.clone(),
                load_availability_set(conn, "grupo", &e.grupo_id, true)?,
            );
        }
        let d_set = &doc_cache[&e.docente_id];
        let a_set = &asig_cache[&e.asignatura_id];
        let g_set = &grp_cache[&e.grupo_id];
        let mask: Vec<[i32; 2]> = d_set
            .iter()
            .filter(|s| a_set.contains(s) && g_set.contains(s))
            .map(|&(d, h)| [d, h])
            .collect();
        mascaras_fe.insert(e.id.clone(), mask);
    }

    Ok(HorarioContextoVersion {
        version,
        celdas,
        bloqueos,
        mascaras_fe,
        encuentros,
    })
}

pub fn crear_borrador_vacio_db(
    conn: &Connection,
    nombre: Option<String>,
) -> Result<HorarioVersionResumen, String> {
    let count_existing: i32 = conn
        .query_row("SELECT COUNT(*) FROM horario_versiones", [], |r| r.get(0))
        .map_err(|e| e.to_string())?;
    let clean_name = nombre
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .unwrap_or_else(|| format!("Borrador manual #{}", count_existing + 1));
    let id = generate_id("ver");

    conn.execute(
        "INSERT INTO horario_versiones (id, nombre, estado) VALUES (?1, ?2, 'borrador')",
        params![&id, &clean_name],
    )
    .map_err(|e| e.to_string())?;

    list_versiones_db(conn)?
        .into_iter()
        .find(|v| v.id == id)
        .ok_or_else(|| "No se pudo leer el borrador recién creado.".to_string())
}

pub fn colocar_celda_db(
    conn: &Connection,
    version_id: &str,
    encuentro_id: &str,
    dia: i32,
    hora: i32,
) -> Result<HorarioContextoVersion, String> {
    ensure_version_borrador(conn, version_id)?;
    validate_slot_coords(dia, hora)?;

    let (grupo_id, _, asig_nombre, doc_id, doc_nombre, horas_req) =
        check_slot_allowed_fe(conn, encuentro_id, dia, hora)?;

    let placed_count: i32 = conn
        .query_row(
            "SELECT COUNT(*) FROM celdas WHERE version_id = ?1 AND encuentro_id = ?2",
            params![version_id, encuentro_id],
            |r| r.get(0),
        )
        .map_err(|e| e.to_string())?;
    if placed_count >= horas_req {
        return Err(format!(
            "H1 (cobertura): '{asig_nombre}' de {grupo_id} ya tiene colocadas sus {horas_req} h semanales."
        ));
    }

    check_target_slot_conflicts(
        conn,
        version_id,
        encuentro_id,
        &grupo_id,
        &asig_nombre,
        &doc_id,
        &doc_nombre,
        dia,
        hora,
        None,
    )?;

    conn.execute(
        "INSERT INTO celdas (version_id, encuentro_id, dia, hora) VALUES (?1, ?2, ?3, ?4)",
        params![version_id, encuentro_id, dia, hora],
    )
    .map_err(|e| e.to_string())?;

    get_horario_version_db(conn, version_id)
}

pub fn mover_celda_db(
    conn: &Connection,
    version_id: &str,
    encuentro_id: &str,
    from_dia: i32,
    from_hora: i32,
    to_dia: i32,
    to_hora: i32,
) -> Result<HorarioContextoVersion, String> {
    ensure_version_borrador(conn, version_id)?;
    validate_slot_coords(from_dia, from_hora)?;
    validate_slot_coords(to_dia, to_hora)?;

    if from_dia == to_dia && from_hora == to_hora {
        return get_horario_version_db(conn, version_id);
    }

    let source_exists: Option<i64> = conn
        .query_row(
            "SELECT id FROM celdas
             WHERE version_id = ?1 AND encuentro_id = ?2 AND dia = ?3 AND hora = ?4",
            params![version_id, encuentro_id, from_dia, from_hora],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?;
    if source_exists.is_none() {
        return Err("No se encontró la celda de origen para mover.".to_string());
    }

    let is_pinned: Option<i64> = conn
        .query_row(
            "SELECT id FROM bloqueos_celda
             WHERE version_id = ?1 AND encuentro_id = ?2 AND dia = ?3 AND hora = ?4 AND tipo = 'pin'",
            params![version_id, encuentro_id, from_dia, from_hora],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?;
    if is_pinned.is_some() {
        return Err(
            "La celda está fijada (pin). Quita el pin antes de moverla a otro horario."
                .to_string(),
        );
    }

    let (grupo_id, _, asig_nombre, doc_id, doc_nombre, _) =
        check_slot_allowed_fe(conn, encuentro_id, to_dia, to_hora)?;

    check_target_slot_conflicts(
        conn,
        version_id,
        encuentro_id,
        &grupo_id,
        &asig_nombre,
        &doc_id,
        &doc_nombre,
        to_dia,
        to_hora,
        Some((from_dia, from_hora)),
    )?;

    if from_dia != to_dia {
        validate_group_day_tutoria(
            conn,
            version_id,
            &grupo_id,
            from_dia,
            Some(encuentro_id),
            Some(from_hora),
            None,
        )?;
    }

    conn.execute(
        "UPDATE celdas SET dia = ?1, hora = ?2
         WHERE version_id = ?3 AND encuentro_id = ?4 AND dia = ?5 AND hora = ?6",
        params![to_dia, to_hora, version_id, encuentro_id, from_dia, from_hora],
    )
    .map_err(|e| e.to_string())?;

    get_horario_version_db(conn, version_id)
}

pub fn quitar_celda_db(
    conn: &Connection,
    version_id: &str,
    encuentro_id: &str,
    dia: i32,
    hora: i32,
) -> Result<HorarioContextoVersion, String> {
    ensure_version_borrador(conn, version_id)?;
    validate_slot_coords(dia, hora)?;

    let grupo_id: Option<String> = conn
        .query_row(
            "SELECT grupo_id FROM encuentros WHERE id = ?1",
            params![encuentro_id],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?;
    let grupo_id = grupo_id.ok_or_else(|| format!("No se encontró el encuentro '{encuentro_id}'."))?;
    validate_group_day_tutoria(
        conn,
        version_id,
        &grupo_id,
        dia,
        Some(encuentro_id),
        Some(hora),
        None,
    )?;

    let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
    let affected = tx
        .execute(
            "DELETE FROM celdas
             WHERE version_id = ?1 AND encuentro_id = ?2 AND dia = ?3 AND hora = ?4",
            params![version_id, encuentro_id, dia, hora],
        )
        .map_err(|e| e.to_string())?;
    if affected == 0 {
        return Err("No se encontró la celda seleccionada para quitar.".to_string());
    }
    tx.execute(
        "DELETE FROM bloqueos_celda
         WHERE version_id = ?1 AND encuentro_id = ?2 AND dia = ?3 AND hora = ?4 AND tipo = 'pin'",
        params![version_id, encuentro_id, dia, hora],
    )
    .map_err(|e| e.to_string())?;
    tx.commit().map_err(|e| e.to_string())?;

    get_horario_version_db(conn, version_id)
}

pub fn set_bloqueo_celda_db(
    conn: &Connection,
    version_id: &str,
    encuentro_id: &str,
    dia: i32,
    hora: i32,
    tipo: Option<String>,
) -> Result<HorarioContextoVersion, String> {
    ensure_version_borrador(conn, version_id)?;
    validate_slot_coords(dia, hora)?;

    match tipo.as_deref() {
        None => {
            conn.execute(
                "DELETE FROM bloqueos_celda
                 WHERE version_id = ?1 AND encuentro_id = ?2 AND dia = ?3 AND hora = ?4",
                params![version_id, encuentro_id, dia, hora],
            )
            .map_err(|e| e.to_string())?;
        }
        Some("pin") => {
            check_slot_allowed_fe(conn, encuentro_id, dia, hora)?;
            let occupied: Option<i64> = conn
                .query_row(
                    "SELECT id FROM celdas
                     WHERE version_id = ?1 AND encuentro_id = ?2 AND dia = ?3 AND hora = ?4",
                    params![version_id, encuentro_id, dia, hora],
                    |r| r.get(0),
                )
                .optional()
                .map_err(|e| e.to_string())?;
            if occupied.is_none() {
                return Err(
                    "Solo puedes fijar (pin) una celda que ya esté colocada en ese horario."
                        .to_string(),
                );
            }
            conn.execute(
                "INSERT INTO bloqueos_celda (version_id, encuentro_id, dia, hora, tipo)
                 VALUES (?1, ?2, ?3, ?4, 'pin')
                 ON CONFLICT (version_id, encuentro_id, dia, hora)
                 DO UPDATE SET tipo = 'pin'",
                params![version_id, encuentro_id, dia, hora],
            )
            .map_err(|e| e.to_string())?;
        }
        Some("prohibido") => {
            let occupied: Option<i64> = conn
                .query_row(
                    "SELECT id FROM celdas
                     WHERE version_id = ?1 AND encuentro_id = ?2 AND dia = ?3 AND hora = ?4",
                    params![version_id, encuentro_id, dia, hora],
                    |r| r.get(0),
                )
                .optional()
                .map_err(|e| e.to_string())?;
            if occupied.is_some() {
                return Err(
                    "Quita primero la clase de ese horario antes de bloquear el slot para este encuentro."
                        .to_string(),
                );
            }
            conn.execute(
                "INSERT INTO bloqueos_celda (version_id, encuentro_id, dia, hora, tipo)
                 VALUES (?1, ?2, ?3, ?4, 'prohibido')
                 ON CONFLICT (version_id, encuentro_id, dia, hora)
                 DO UPDATE SET tipo = 'prohibido'",
                params![version_id, encuentro_id, dia, hora],
            )
            .map_err(|e| e.to_string())?;
        }
        Some(other) => {
            return Err(format!(
                "Tipo de bloqueo inválido '{other}'. Debe ser 'pin', 'prohibido' o null."
            ));
        }
    }

    get_horario_version_db(conn, version_id)
}

pub fn publicar_version_db(
    conn: &Connection,
    version_id: &str,
) -> Result<HorarioVersionResumen, String> {
    let exists: Option<String> = conn
        .query_row(
            "SELECT estado FROM horario_versiones WHERE id = ?1",
            params![version_id],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?;
    if exists.is_none() {
        return Err(format!("No se encontró la versión '{version_id}'."));
    }

    let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
    tx.execute(
        "UPDATE horario_versiones SET estado = 'archivada' WHERE estado = 'publicada' AND id <> ?1",
        params![version_id],
    )
    .map_err(|e| e.to_string())?;
    tx.execute(
        "UPDATE horario_versiones SET estado = 'publicada' WHERE id = ?1",
        params![version_id],
    )
    .map_err(|e| e.to_string())?;
    tx.commit().map_err(|e| e.to_string())?;

    list_versiones_db(conn)?
        .into_iter()
        .find(|v| v.id == version_id)
        .ok_or_else(|| "No se encontró la versión tras publicar.".to_string())
}

pub fn restaurar_version_db(
    conn: &Connection,
    version_id: &str,
    nombre_nuevo: Option<String>,
) -> Result<HorarioVersionResumen, String> {
    let row: Option<(String, Option<String>, Option<String>, Option<f64>, Option<String>, Option<String>)> = conn
        .query_row(
            "SELECT nombre, entrada_snapshot_json, solver_estado, gap, kpis_json, violaciones_json
             FROM horario_versiones
             WHERE id = ?1",
            params![version_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?)),
        )
        .optional()
        .map_err(|e| e.to_string())?;

    let (orig_name, snap, solver_estado, gap, kpis_json, viol_json) =
        row.ok_or_else(|| format!("No se encontró la versión '{version_id}'."))?;

    let new_name = nombre_nuevo
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .unwrap_or_else(|| format!("Restaurada de {orig_name}"));
    let new_id = generate_id("ver");

    let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
    tx.execute(
        "INSERT INTO horario_versiones
            (id, nombre, estado, entrada_snapshot_json, solver_estado, gap, kpis_json, violaciones_json)
         VALUES (?1, ?2, 'borrador', ?3, ?4, ?5, ?6, ?7)",
        params![&new_id, &new_name, &snap, &solver_estado, &gap, &kpis_json, &viol_json],
    )
    .map_err(|e| e.to_string())?;

    tx.execute(
        "INSERT INTO celdas (version_id, encuentro_id, dia, hora)
         SELECT ?1, encuentro_id, dia, hora FROM celdas WHERE version_id = ?2",
        params![&new_id, version_id],
    )
    .map_err(|e| e.to_string())?;

    tx.execute(
        "INSERT INTO bloqueos_celda (version_id, encuentro_id, dia, hora, tipo)
         SELECT ?1, encuentro_id, dia, hora, tipo FROM bloqueos_celda WHERE version_id = ?2",
        params![&new_id, version_id],
    )
    .map_err(|e| e.to_string())?;

    tx.commit().map_err(|e| e.to_string())?;

    list_versiones_db(conn)?
        .into_iter()
        .find(|v| v.id == new_id)
        .ok_or_else(|| "No se pudo leer la versión restaurada.".to_string())
}

// ---------- Comandos Tauri ----------

pub fn delete_horario_version_db(conn: &Connection, version_id: &str) -> Result<(), String> {
    let deleted = conn
        .execute(
            "DELETE FROM horario_versiones WHERE id = ?1",
            params![version_id],
        )
        .map_err(|e| e.to_string())?;
    if deleted == 0 {
        return Err(format!("No se encontró la versión '{version_id}'."));
    }
    Ok(())
}

#[tauri::command]
pub fn delete_horario_version(state: State<DbState>, version_id: String) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    delete_horario_version_db(&conn, &version_id)
}

#[tauri::command]
pub fn get_horario_version(
    state: State<DbState>,
    version_id: String,
) -> Result<HorarioContextoVersion, String> {
    let conn = state.conn.lock().map_err(|_| "Error interno de bloqueo SQLite".to_string())?;
    get_horario_version_db(&conn, &version_id)
}

#[tauri::command]
pub fn crear_borrador_vacio(
    state: State<DbState>,
    nombre: Option<String>,
) -> Result<HorarioVersionResumen, String> {
    let conn = state.conn.lock().map_err(|_| "Error interno de bloqueo SQLite".to_string())?;
    crear_borrador_vacio_db(&conn, nombre)
}

#[tauri::command]
pub fn colocar_celda(
    state: State<DbState>,
    version_id: String,
    encuentro_id: String,
    dia: i32,
    hora: i32,
) -> Result<HorarioContextoVersion, String> {
    let conn = state.conn.lock().map_err(|_| "Error interno de bloqueo SQLite".to_string())?;
    colocar_celda_db(&conn, &version_id, &encuentro_id, dia, hora)
}

#[tauri::command]
pub fn mover_celda(
    state: State<DbState>,
    version_id: String,
    encuentro_id: String,
    from_dia: i32,
    from_hora: i32,
    to_dia: i32,
    to_hora: i32,
) -> Result<HorarioContextoVersion, String> {
    let conn = state.conn.lock().map_err(|_| "Error interno de bloqueo SQLite".to_string())?;
    mover_celda_db(
        &conn,
        &version_id,
        &encuentro_id,
        from_dia,
        from_hora,
        to_dia,
        to_hora,
    )
}

#[tauri::command]
pub fn quitar_celda(
    state: State<DbState>,
    version_id: String,
    encuentro_id: String,
    dia: i32,
    hora: i32,
) -> Result<HorarioContextoVersion, String> {
    let conn = state.conn.lock().map_err(|_| "Error interno de bloqueo SQLite".to_string())?;
    quitar_celda_db(&conn, &version_id, &encuentro_id, dia, hora)
}

#[tauri::command]
pub fn set_bloqueo_celda(
    state: State<DbState>,
    version_id: String,
    encuentro_id: String,
    dia: i32,
    hora: i32,
    tipo: Option<String>,
) -> Result<HorarioContextoVersion, String> {
    let conn = state.conn.lock().map_err(|_| "Error interno de bloqueo SQLite".to_string())?;
    set_bloqueo_celda_db(&conn, &version_id, &encuentro_id, dia, hora, tipo)
}

#[tauri::command]
pub fn publicar_version(
    state: State<DbState>,
    version_id: String,
) -> Result<HorarioVersionResumen, String> {
    let conn = state.conn.lock().map_err(|_| "Error interno de bloqueo SQLite".to_string())?;
    publicar_version_db(&conn, &version_id)
}

#[tauri::command]
pub fn restaurar_version(
    state: State<DbState>,
    version_id: String,
    nombre_nuevo: Option<String>,
) -> Result<HorarioVersionResumen, String> {
    let conn = state.conn.lock().map_err(|_| "Error interno de bloqueo SQLite".to_string())?;
    restaurar_version_db(&conn, &version_id, nombre_nuevo)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::commands::datos::{
        create_asignatura_db, create_docente_db, create_encuentro_db, create_grupo_db,
        save_disponibilidad_db, AsignaturaInput, DisponibilidadSlot, DocenteInput, EncuentroInput,
        GrupoInput,
    };
    use crate::commands::generar::{build_solver_input_from_db, GenerarParams};

    fn setup_mem_db() -> Connection {
        let conn = Connection::open_in_memory().expect("in-memory sqlite");
        conn.execute_batch("PRAGMA foreign_keys = ON;").unwrap();
        conn.execute_batch(include_str!("../db/schema.sql")).unwrap();
        conn
    }

    fn all_slots(val: bool) -> Vec<DisponibilidadSlot> {
        (1..=5)
            .flat_map(|dia| {
                (1..=8).map(move |hora| DisponibilidadSlot {
                    dia,
                    hora,
                    disponible: val,
                })
            })
            .collect()
    }

    #[test]
    fn edicion_valida_h2_h3_h4_prohibidos_y_publicar_no_sobrescribe() {
        let conn = setup_mem_db();
        let g1 = create_grupo_db(
            &conn,
            GrupoInput {
                programa: "IT2iD".into(),
                periodo: "01".into(),
                letra: "A".into(),
            },
        )
        .unwrap();
        let g2 = create_grupo_db(
            &conn,
            GrupoInput {
                programa: "IT2iD".into(),
                periodo: "01".into(),
                letra: "B".into(),
            },
        )
        .unwrap();

        let a1 = create_asignatura_db(
            &conn,
            AsignaturaInput {
                nombre: "Física".into(),
                color: None,
                periodos: vec![1],
            },
        )
        .unwrap();
        let a2 = create_asignatura_db(
            &conn,
            AsignaturaInput {
                nombre: "Matemáticas".into(),
                color: None,
                periodos: vec![1],
            },
        )
        .unwrap();

        let d1 = create_docente_db(
            &conn,
            DocenteInput {
                nombre: "Docente Uno".into(),
                contrato: "PTC".into(),
                correo: None,
                color: None,
                comentarios: None,
            },
        )
        .unwrap();
        let d2 = create_docente_db(
            &conn,
            DocenteInput {
                nombre: "Docente Dos".into(),
                contrato: "PA".into(),
                correo: None,
                color: None,
                comentarios: None,
            },
        )
        .unwrap();

        // Docente 1 disponible solo en días 1..4 (día 5 no disponible para probar H4)
        let d1_slots: Vec<DisponibilidadSlot> = (1..=5)
            .flat_map(|dia| {
                (1..=8).map(move |hora| DisponibilidadSlot {
                    dia,
                    hora,
                    disponible: dia <= 4,
                })
            })
            .collect();
        save_disponibilidad_db(&conn, "docente", &d1.id, d1_slots).unwrap();
        save_disponibilidad_db(&conn, "docente", &d2.id, all_slots(true)).unwrap();

        let e_g1_fis = create_encuentro_db(
            &conn,
            EncuentroInput {
                grupo_id: g1.id.clone(),
                asignatura_id: a1.id.clone(),
                docente_id: d1.id.clone(),
                horas_semanales: 4,
                es_tutoria: false,
                grupo_acoplado_id: None,
                forzar_periodo: None,
            },
        )
        .unwrap();
        let e_g1_mat = create_encuentro_db(
            &conn,
            EncuentroInput {
                grupo_id: g1.id.clone(),
                asignatura_id: a2.id.clone(),
                docente_id: d2.id.clone(),
                horas_semanales: 4,
                es_tutoria: false,
                grupo_acoplado_id: None,
                forzar_periodo: None,
            },
        )
        .unwrap();
        let e_g2_fis = create_encuentro_db(
            &conn,
            EncuentroInput {
                grupo_id: g2.id,
                asignatura_id: a1.id,
                docente_id: d1.id,
                horas_semanales: 4,
                es_tutoria: false,
                grupo_acoplado_id: None,
                forzar_periodo: None,
            },
        )
        .unwrap();

        let borrador = crear_borrador_vacio_db(&conn, Some("Borrador test".into())).unwrap();

        colocar_celda_db(&conn, &borrador.id, &e_g1_fis.id, 1, 1).unwrap();
        colocar_celda_db(&conn, &borrador.id, &e_g1_mat.id, 1, 2).unwrap();
        colocar_celda_db(&conn, &borrador.id, &e_g2_fis.id, 2, 1).unwrap();

        // H2 choque de grupo
        let err_h2 = mover_celda_db(&conn, &borrador.id, &e_g1_fis.id, 1, 1, 1, 2).unwrap_err();
        assert!(err_h2.contains("H2"));

        // H3 choque de docente
        let err_h3 = mover_celda_db(&conn, &borrador.id, &e_g1_fis.id, 1, 1, 2, 1).unwrap_err();
        assert!(err_h3.contains("H3"));

        // H4 fuera de disponibilidad (día 5)
        let err_h4 = mover_celda_db(&conn, &borrador.id, &e_g1_fis.id, 1, 1, 5, 1).unwrap_err();
        assert!(err_h4.contains("H4"));

        // Bloquear slot (prohibido) y probar rechazo
        set_bloqueo_celda_db(
            &conn,
            &borrador.id,
            &e_g1_fis.id,
            3,
            3,
            Some("prohibido".into()),
        )
        .unwrap();
        let err_proh = mover_celda_db(&conn, &borrador.id, &e_g1_fis.id, 1, 1, 3, 3).unwrap_err();
        assert!(err_proh.contains("bloqueado"));

        // Fijar pin en (1,1), verificar que mover falla con pin y que SolverInput lo incluye
        set_bloqueo_celda_db(&conn, &borrador.id, &e_g1_fis.id, 1, 1, Some("pin".into())).unwrap();
        let err_pin = mover_celda_db(&conn, &borrador.id, &e_g1_fis.id, 1, 1, 3, 1).unwrap_err();
        assert!(err_pin.contains("fijada"));

        let solver_in = build_solver_input_from_db(
            &conn,
            &GenerarParams {
                source_version_id: Some(borrador.id.clone()),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(solver_in.pins.len(), 1);
        assert_eq!(solver_in.pins[0].encuentro, e_g1_fis.id);
        assert_eq!((solver_in.pins[0].dia, solver_in.pins[0].hora), (1, 1));
        assert_eq!(solver_in.prohibidos.len(), 1);

        // Publicar impide editar directamente
        let pub_ver = publicar_version_db(&conn, &borrador.id).unwrap();
        assert_eq!(pub_ver.estado, "publicada");
        let err_pub = quitar_celda_db(&conn, &borrador.id, &e_g1_fis.id, 1, 1).unwrap_err();
        assert!(err_pub.contains("solo lectura"));

        // Restaurar crea un borrador editable nuevo con sus celdas y pins intactos
        let restored = restaurar_version_db(&conn, &borrador.id, None).unwrap();
        assert_eq!(restored.estado, "borrador");
        assert_eq!(restored.total_celdas, 3);
        let ctx = get_horario_version_db(&conn, &restored.id).unwrap();
        assert_eq!(ctx.bloqueos.len(), 2);
    }
}
