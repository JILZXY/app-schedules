use std::collections::{BTreeSet, HashMap, HashSet};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::db::DbState;

/// Misma paleta que apps/desktop/src/lib/colors.ts.
const COLOR_PALETTE: &[&str] = &[
    "#05B2DC", "#E8AA14", "#9FD356", "#F07167", "#B69AF4",
    "#62C8A5", "#F28A4B", "#E974A6", "#7FA7F5", "#C9C85D",
];

static ID_SEQ: AtomicU64 = AtomicU64::new(1);

pub(crate) fn generate_id(prefix: &str) -> String {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let seq = ID_SEQ.fetch_add(1, Ordering::Relaxed);
    format!("{prefix}_{nanos:x}_{seq}")
}

pub(crate) fn normalize_text(raw: &str) -> String {
    let collapsed = raw.split_whitespace().collect::<Vec<_>>().join(" ");
    collapsed
        .chars()
        .map(|ch| match ch {
            'á' | 'à' | 'ä' | 'â' | 'Á' | 'À' | 'Ä' | 'Â' => 'A',
            'é' | 'è' | 'ë' | 'ê' | 'É' | 'È' | 'Ë' | 'Ê' => 'E',
            'í' | 'ì' | 'ï' | 'î' | 'Í' | 'Ì' | 'Ï' | 'Î' => 'I',
            'ó' | 'ò' | 'ö' | 'ô' | 'Ó' | 'Ò' | 'Ö' | 'Ô' => 'O',
            'ú' | 'ù' | 'ü' | 'û' | 'Ú' | 'Ù' | 'Ü' | 'Û' => 'U',
            'ñ' | 'Ñ' => 'N',
            _ => ch.to_ascii_uppercase(),
        })
        .collect()
}

fn normalize_periodo(raw: &str) -> Result<(String, i32), String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("El periodo es obligatorio.".to_string());
    }
    let num = trimmed
        .parse::<i32>()
        .map_err(|_| format!("El periodo '{trimmed}' debe ser un número entero positivo (ej. 01, 04, 07)."))?;
    if num < 1 || num > 99 {
        return Err("El periodo debe estar entre 1 y 99.".to_string());
    }
    Ok((format!("{num:02}"), num))
}

fn clean_periodos(periodos: &[i32]) -> Result<Vec<i32>, String> {
    let mut set = BTreeSet::new();
    for &p in periodos {
        if p < 1 || p > 99 {
            return Err(format!("Periodo inválido: {p}. Debe estar entre 1 y 99."));
        }
        set.insert(p);
    }
    if set.is_empty() {
        return Err("Selecciona al menos un periodo en el que se imparte la asignatura.".to_string());
    }
    Ok(set.into_iter().collect())
}

pub(crate) fn next_free_color(used_colors: &[String]) -> String {
    let used_upper: HashSet<String> = used_colors
        .iter()
        .map(|c| c.trim().to_ascii_uppercase())
        .collect();
    for &candidate in COLOR_PALETTE {
        if !used_upper.contains(candidate) {
            return candidate.to_string();
        }
    }
    let idx = used_colors.len() % COLOR_PALETTE.len();
    COLOR_PALETTE[idx].to_string()
}

fn validate_color_or_auto(color: Option<&str>, used_colors: &[String]) -> String {
    match color.map(str::trim).filter(|c| !c.is_empty()) {
        Some(c) => c.to_ascii_uppercase(),
        None => next_free_color(used_colors),
    }
}

pub(crate) fn parse_periodos_json(raw: &str) -> Vec<i32> {
    serde_json::from_str::<Vec<i32>>(raw).unwrap_or_default()
}

fn map_sqlite_err(err: rusqlite::Error) -> String {
    err.to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GrupoView {
    pub id: String,
    pub programa: String,
    pub periodo: String,
    pub letra: String,
    pub carga_total: i32,
    pub num_encuentros: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GrupoInput {
    pub programa: String,
    pub periodo: String,
    pub letra: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AsignaturaView {
    pub id: String,
    pub nombre: String,
    pub color: String,
    pub periodos: Vec<i32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AsignaturaInput {
    pub nombre: String,
    pub color: Option<String>,
    pub periodos: Vec<i32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DocenteView {
    pub id: String,
    pub nombre: String,
    pub contrato: String,
    pub correo: Option<String>,
    pub color: String,
    pub comentarios: Option<String>,
    pub carga_asignada: i32,
    pub slots_disponibles: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DocenteInput {
    pub nombre: String,
    pub contrato: String,
    pub correo: Option<String>,
    pub color: Option<String>,
    pub comentarios: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EncuentroView {
    pub id: String,
    pub grupo_id: String,
    pub grupo_periodo: String,
    pub asignatura_id: String,
    pub asignatura_nombre: String,
    pub asignatura_color: String,
    pub asignatura_periodos: Vec<i32>,
    pub docente_id: String,
    pub docente_nombre: String,
    pub docente_color: String,
    pub horas_semanales: i32,
    pub es_tutoria: bool,
    pub grupo_acoplado_id: Option<String>,
    pub periodo_valido: bool,
    pub slots_factibles: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EncuentroInput {
    pub grupo_id: String,
    pub asignatura_id: String,
    pub docente_id: String,
    pub horas_semanales: i32,
    #[serde(default)]
    pub es_tutoria: bool,
    #[serde(default)]
    pub grupo_acoplado_id: Option<String>,
    pub forzar_periodo: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct DisponibilidadSlot {
    pub dia: i32,
    pub hora: i32,
    pub disponible: bool,
}

fn default_disponibilidad_for_tipo(entidad_tipo: &str) -> Result<bool, String> {
    match entidad_tipo {
        "docente" => Ok(false),
        "asignatura" | "grupo" => Ok(true),
        _ => Err(format!(
            "Tipo de entidad inválido '{entidad_tipo}'. Use 'docente', 'asignatura' o 'grupo'."
        )),
    }
}

fn load_disponibilidad_map(
    conn: &Connection,
    entidad_tipo: &str,
    entidad_id: &str,
) -> Result<HashMap<(i32, i32), bool>, String> {
    let default_val = default_disponibilidad_for_tipo(entidad_tipo)?;
    let mut map = HashMap::with_capacity(40);
    for dia in 1..=5 {
        for hora in 1..=8 {
            map.insert((dia, hora), default_val);
        }
    }

    let mut stmt = conn
        .prepare(
            "SELECT dia, hora, disponible
             FROM disponibilidad
             WHERE entidad_tipo = ?1 AND entidad_id = ?2",
        )
        .map_err(map_sqlite_err)?;

    let rows = stmt
        .query_map(params![entidad_tipo, entidad_id], |row| {
            Ok((row.get::<_, i32>(0)?, row.get::<_, i32>(1)?, row.get::<_, i32>(2)?))
        })
        .map_err(map_sqlite_err)?;

    for row in rows {
        let (dia, hora, disp) = row.map_err(map_sqlite_err)?;
        if (1..=5).contains(&dia) && (1..=8).contains(&hora) {
            map.insert((dia, hora), disp == 1);
        }
    }

    Ok(map)
}

fn map_to_slots(map: &HashMap<(i32, i32), bool>) -> Vec<DisponibilidadSlot> {
    let mut out = Vec::with_capacity(40);
    for dia in 1..=5 {
        for hora in 1..=8 {
            out.push(DisponibilidadSlot {
                dia,
                hora,
                disponible: *map.get(&(dia, hora)).unwrap_or(&false),
            });
        }
    }
    out
}

fn compute_mascara_slots(
    conn: &Connection,
    docente_id: &str,
    asignatura_id: &str,
    grupo_id: &str,
) -> Result<Vec<DisponibilidadSlot>, String> {
    let doc_map = load_disponibilidad_map(conn, "docente", docente_id)?;
    let asig_map = load_disponibilidad_map(conn, "asignatura", asignatura_id)?;
    let grp_map = load_disponibilidad_map(conn, "grupo", grupo_id)?;

    let mut out = Vec::with_capacity(40);
    for dia in 1..=5 {
        for hora in 1..=8 {
            let key = (dia, hora);
            let allowed = *doc_map.get(&key).unwrap_or(&false)
                && *asig_map.get(&key).unwrap_or(&true)
                && *grp_map.get(&key).unwrap_or(&true);
            out.push(DisponibilidadSlot {
                dia,
                hora,
                disponible: allowed,
            });
        }
    }
    Ok(out)
}

// ---------- Lógica pura sobre &Connection ----------

pub fn list_grupos_db(conn: &Connection, periodo: Option<String>) -> Result<Vec<GrupoView>, String> {
    let filter_periodo = match periodo.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        Some(p) => Some(normalize_periodo(p)?.0),
        None => None,
    };

    let mut stmt = conn
        .prepare(
            "SELECT g.id, g.programa, g.periodo, g.letra,
                    COALESCE(SUM(e.horas_semanales), 0) AS carga_total,
                    COUNT(e.id) AS num_encuentros
             FROM grupos g
             LEFT JOIN encuentros e ON e.grupo_id = g.id
             WHERE (?1 IS NULL OR g.periodo = ?1)
             GROUP BY g.id, g.programa, g.periodo, g.letra
             ORDER BY g.programa, g.periodo, g.letra",
        )
        .map_err(map_sqlite_err)?;

    let rows = stmt
        .query_map(params![filter_periodo], |row| {
            Ok(GrupoView {
                id: row.get(0)?,
                programa: row.get(1)?,
                periodo: row.get(2)?,
                letra: row.get(3)?,
                carga_total: row.get(4)?,
                num_encuentros: row.get(5)?,
            })
        })
        .map_err(map_sqlite_err)?;

    let mut out = Vec::new();
    for r in rows {
        out.push(r.map_err(map_sqlite_err)?);
    }
    Ok(out)
}

pub fn create_grupo_db(conn: &Connection, input: GrupoInput) -> Result<GrupoView, String> {
    let programa = input.programa.trim().to_string();
    let letra = input.letra.trim().to_ascii_uppercase();
    let (periodo, _) = normalize_periodo(&input.periodo)?;

    if programa.is_empty() {
        return Err("El programa educativo (PE) es obligatorio.".to_string());
    }
    if letra.is_empty() {
        return Err("La letra del grupo es obligatoria.".to_string());
    }

    let id = format!("{programa}.{periodo}.{letra}");
    let exists: Option<String> = conn
        .query_row("SELECT id FROM grupos WHERE id = ?1", params![&id], |r| r.get(0))
        .optional()
        .map_err(map_sqlite_err)?;
    if exists.is_some() {
        return Err(format!("Ya existe el grupo '{id}'."));
    }

    conn.execute(
        "INSERT INTO grupos (id, programa, periodo, letra) VALUES (?1, ?2, ?3, ?4)",
        params![&id, &programa, &periodo, &letra],
    )
    .map_err(map_sqlite_err)?;

    Ok(GrupoView {
        id,
        programa,
        periodo,
        letra,
        carga_total: 0,
        num_encuentros: 0,
    })
}

pub fn update_grupo_db(conn: &Connection, id: &str, input: GrupoInput) -> Result<GrupoView, String> {
    let programa = input.programa.trim().to_string();
    let letra = input.letra.trim().to_ascii_uppercase();
    let (periodo, _) = normalize_periodo(&input.periodo)?;

    if programa.is_empty() {
        return Err("El programa educativo (PE) es obligatorio.".to_string());
    }
    if letra.is_empty() {
        return Err("La letra del grupo es obligatoria.".to_string());
    }

    let exists: Option<String> = conn
        .query_row("SELECT id FROM grupos WHERE id = ?1", params![id], |r| r.get(0))
        .optional()
        .map_err(map_sqlite_err)?;
    if exists.is_none() {
        return Err(format!("No se encontró el grupo '{id}'."));
    }

    let new_id = format!("{programa}.{periodo}.{letra}");
    if new_id != id {
        let collision: Option<String> = conn
            .query_row("SELECT id FROM grupos WHERE id = ?1", params![&new_id], |r| r.get(0))
            .optional()
            .map_err(map_sqlite_err)?;
        if collision.is_some() {
            return Err(format!("Ya existe otro grupo con identificador '{new_id}'."));
        }
    }

    let tx = conn.unchecked_transaction().map_err(map_sqlite_err)?;
    tx.execute_batch("PRAGMA defer_foreign_keys = ON;")
        .map_err(map_sqlite_err)?;

    tx.execute(
        "UPDATE grupos SET id = ?1, programa = ?2, periodo = ?3, letra = ?4 WHERE id = ?5",
        params![&new_id, &programa, &periodo, &letra, id],
    )
    .map_err(map_sqlite_err)?;

    if new_id != id {
        tx.execute(
            "UPDATE encuentros SET grupo_id = ?1 WHERE grupo_id = ?2",
            params![&new_id, id],
        )
        .map_err(map_sqlite_err)?;
        tx.execute(
            "UPDATE disponibilidad SET entidad_id = ?1 WHERE entidad_tipo = 'grupo' AND entidad_id = ?2",
            params![&new_id, id],
        )
        .map_err(map_sqlite_err)?;
    }

    tx.commit().map_err(map_sqlite_err)?;

    let (carga_total, num_encuentros): (i32, i32) = conn
        .query_row(
            "SELECT COALESCE(SUM(horas_semanales), 0), COUNT(id) FROM encuentros WHERE grupo_id = ?1",
            params![&new_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .map_err(map_sqlite_err)?;

    Ok(GrupoView {
        id: new_id,
        programa,
        periodo,
        letra,
        carga_total,
        num_encuentros,
    })
}

pub fn delete_grupo_db(conn: &Connection, id: &str) -> Result<(), String> {
    let tx = conn.unchecked_transaction().map_err(map_sqlite_err)?;
    tx.execute(
        "DELETE FROM disponibilidad WHERE entidad_tipo = 'grupo' AND entidad_id = ?1",
        params![id],
    )
    .map_err(map_sqlite_err)?;
    let affected = tx
        .execute("DELETE FROM grupos WHERE id = ?1", params![id])
        .map_err(map_sqlite_err)?;
    if affected == 0 {
        return Err(format!("No se encontró el grupo '{id}'."));
    }
    tx.commit().map_err(map_sqlite_err)?;
    Ok(())
}

pub fn list_asignaturas_db(
    conn: &Connection,
    periodo: Option<i32>,
) -> Result<Vec<AsignaturaView>, String> {
    let mut stmt = conn
        .prepare("SELECT id, nombre, color, periodos FROM asignaturas ORDER BY nombre")
        .map_err(map_sqlite_err)?;

    let rows = stmt
        .query_map([], |row| {
            let periodos_raw: String = row.get(3)?;
            Ok(AsignaturaView {
                id: row.get(0)?,
                nombre: row.get(1)?,
                color: row.get(2)?,
                periodos: parse_periodos_json(&periodos_raw),
            })
        })
        .map_err(map_sqlite_err)?;

    let mut out = Vec::new();
    for r in rows {
        let item = r.map_err(map_sqlite_err)?;
        if let Some(p) = periodo {
            if !item.periodos.contains(&p) {
                continue;
            }
        }
        out.push(item);
    }
    Ok(out)
}

pub fn create_asignatura_db(
    conn: &Connection,
    input: AsignaturaInput,
) -> Result<AsignaturaView, String> {
    let nombre = input.nombre.split_whitespace().collect::<Vec<_>>().join(" ");
    if nombre.is_empty() {
        return Err("El nombre de la asignatura es obligatorio.".to_string());
    }
    let periodos = clean_periodos(&input.periodos)?;

    let target_norm = normalize_text(&nombre);
    let mut existing_stmt = conn
        .prepare("SELECT nombre, color FROM asignaturas")
        .map_err(map_sqlite_err)?;
    let existing = existing_stmt
        .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
        .map_err(map_sqlite_err)?;

    let mut used_colors = Vec::new();
    for row in existing {
        let (existing_name, existing_color) = row.map_err(map_sqlite_err)?;
        if normalize_text(&existing_name) == target_norm {
            return Err(format!("Ya existe una asignatura llamada '{existing_name}'."));
        }
        used_colors.push(existing_color);
    }

    let color = validate_color_or_auto(input.color.as_deref(), &used_colors);
    let id = generate_id("asig");
    let periodos_json = serde_json::to_string(&periodos).map_err(|e| e.to_string())?;

    conn.execute(
        "INSERT INTO asignaturas (id, nombre, color, periodos) VALUES (?1, ?2, ?3, ?4)",
        params![&id, &nombre, &color, &periodos_json],
    )
    .map_err(map_sqlite_err)?;

    Ok(AsignaturaView {
        id,
        nombre,
        color,
        periodos,
    })
}

pub fn update_asignatura_db(
    conn: &Connection,
    id: &str,
    input: AsignaturaInput,
) -> Result<AsignaturaView, String> {
    let nombre = input.nombre.split_whitespace().collect::<Vec<_>>().join(" ");
    if nombre.is_empty() {
        return Err("El nombre de la asignatura es obligatorio.".to_string());
    }
    let periodos = clean_periodos(&input.periodos)?;

    let current_color: Option<String> = conn
        .query_row("SELECT color FROM asignaturas WHERE id = ?1", params![id], |r| r.get(0))
        .optional()
        .map_err(map_sqlite_err)?;
    let current_color = current_color.ok_or_else(|| format!("No se encontró la asignatura '{id}'."))?;

    let target_norm = normalize_text(&nombre);
    let mut existing_stmt = conn
        .prepare("SELECT id, nombre FROM asignaturas WHERE id <> ?1")
        .map_err(map_sqlite_err)?;
    let others = existing_stmt
        .query_map(params![id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
        .map_err(map_sqlite_err)?;
    for row in others {
        let (_, other_name) = row.map_err(map_sqlite_err)?;
        if normalize_text(&other_name) == target_norm {
            return Err(format!("Ya existe otra asignatura llamada '{other_name}'."));
        }
    }

    let color = input
        .color
        .as_deref()
        .map(str::trim)
        .filter(|c| !c.is_empty())
        .map(|c| c.to_ascii_uppercase())
        .unwrap_or(current_color);

    let periodos_json = serde_json::to_string(&periodos).map_err(|e| e.to_string())?;
    conn.execute(
        "UPDATE asignaturas SET nombre = ?1, color = ?2, periodos = ?3 WHERE id = ?4",
        params![&nombre, &color, &periodos_json, id],
    )
    .map_err(map_sqlite_err)?;

    Ok(AsignaturaView {
        id: id.to_string(),
        nombre,
        color,
        periodos,
    })
}

pub fn delete_asignatura_db(conn: &Connection, id: &str) -> Result<(), String> {
    let tx = conn.unchecked_transaction().map_err(map_sqlite_err)?;
    tx.execute(
        "DELETE FROM disponibilidad WHERE entidad_tipo = 'asignatura' AND entidad_id = ?1",
        params![id],
    )
    .map_err(map_sqlite_err)?;
    let affected = tx
        .execute("DELETE FROM asignaturas WHERE id = ?1", params![id])
        .map_err(map_sqlite_err)?;
    if affected == 0 {
        return Err(format!("No se encontró la asignatura '{id}'."));
    }
    tx.commit().map_err(map_sqlite_err)?;
    Ok(())
}

pub fn list_docentes_db(conn: &Connection) -> Result<Vec<DocenteView>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT d.id, d.nombre, d.contrato, d.correo, d.color, d.comentarios,
                    COALESCE((SELECT SUM(e.horas_semanales) FROM encuentros e WHERE e.docente_id = d.id), 0) AS carga_asignada,
                    COALESCE((SELECT COUNT(*) FROM disponibilidad disp
                              WHERE disp.entidad_tipo = 'docente'
                                AND disp.entidad_id = d.id
                                AND disp.disponible = 1), 0) AS slots_disponibles
             FROM docentes d
             ORDER BY d.nombre",
        )
        .map_err(map_sqlite_err)?;

    let rows = stmt
        .query_map([], |row| {
            Ok(DocenteView {
                id: row.get(0)?,
                nombre: row.get(1)?,
                contrato: row.get(2)?,
                correo: row.get(3)?,
                color: row.get(4)?,
                comentarios: row.get(5)?,
                carga_asignada: row.get(6)?,
                slots_disponibles: row.get(7)?,
            })
        })
        .map_err(map_sqlite_err)?;

    let mut out = Vec::new();
    for r in rows {
        out.push(r.map_err(map_sqlite_err)?);
    }
    Ok(out)
}

pub fn create_docente_db(conn: &Connection, input: DocenteInput) -> Result<DocenteView, String> {
    let nombre = input.nombre.split_whitespace().collect::<Vec<_>>().join(" ");
    if nombre.is_empty() {
        return Err("El nombre del docente es obligatorio.".to_string());
    }
    let contrato = input.contrato.trim().to_ascii_uppercase();
    if contrato != "PTC" && contrato != "PA" {
        return Err("El contrato debe ser 'PTC' o 'PA'.".to_string());
    }
    let nombre_norm = normalize_text(&nombre);

    let duplicate: Option<String> = conn
        .query_row(
            "SELECT nombre FROM docentes WHERE nombre_normalizado = ?1",
            params![&nombre_norm],
            |r| r.get(0),
        )
        .optional()
        .map_err(map_sqlite_err)?;
    if let Some(existing_name) = duplicate {
        return Err(format!("Ya existe un docente registrado como '{existing_name}'."));
    }

    let mut colors_stmt = conn
        .prepare("SELECT color FROM docentes")
        .map_err(map_sqlite_err)?;
    let used_colors: Vec<String> = colors_stmt
        .query_map([], |r| r.get(0))
        .map_err(map_sqlite_err)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(map_sqlite_err)?;

    let color = validate_color_or_auto(input.color.as_deref(), &used_colors);
    let correo = input.correo.map(|s| s.trim().to_string()).filter(|s| !s.is_empty());
    let comentarios = input
        .comentarios
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    let id = generate_id("doc");

    conn.execute(
        "INSERT INTO docentes (id, nombre, nombre_normalizado, contrato, correo, color, comentarios)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![&id, &nombre, &nombre_norm, &contrato, &correo, &color, &comentarios],
    )
    .map_err(map_sqlite_err)?;

    Ok(DocenteView {
        id,
        nombre,
        contrato,
        correo,
        color,
        comentarios,
        carga_asignada: 0,
        slots_disponibles: 0,
    })
}

pub fn update_docente_db(
    conn: &Connection,
    id: &str,
    input: DocenteInput,
) -> Result<DocenteView, String> {
    let nombre = input.nombre.split_whitespace().collect::<Vec<_>>().join(" ");
    if nombre.is_empty() {
        return Err("El nombre del docente es obligatorio.".to_string());
    }
    let contrato = input.contrato.trim().to_ascii_uppercase();
    if contrato != "PTC" && contrato != "PA" {
        return Err("El contrato debe ser 'PTC' o 'PA'.".to_string());
    }
    let nombre_norm = normalize_text(&nombre);

    let current_color: Option<String> = conn
        .query_row("SELECT color FROM docentes WHERE id = ?1", params![id], |r| r.get(0))
        .optional()
        .map_err(map_sqlite_err)?;
    let current_color = current_color.ok_or_else(|| format!("No se encontró el docente '{id}'."))?;

    let duplicate: Option<String> = conn
        .query_row(
            "SELECT nombre FROM docentes WHERE nombre_normalizado = ?1 AND id <> ?2",
            params![&nombre_norm, id],
            |r| r.get(0),
        )
        .optional()
        .map_err(map_sqlite_err)?;
    if let Some(other_name) = duplicate {
        return Err(format!("Ya existe otro docente registrado como '{other_name}'."));
    }

    let color = input
        .color
        .as_deref()
        .map(str::trim)
        .filter(|c| !c.is_empty())
        .map(|c| c.to_ascii_uppercase())
        .unwrap_or(current_color);
    let correo = input.correo.map(|s| s.trim().to_string()).filter(|s| !s.is_empty());
    let comentarios = input
        .comentarios
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());

    conn.execute(
        "UPDATE docentes
         SET nombre = ?1, nombre_normalizado = ?2, contrato = ?3, correo = ?4, color = ?5, comentarios = ?6
         WHERE id = ?7",
        params![&nombre, &nombre_norm, &contrato, &correo, &color, &comentarios, id],
    )
    .map_err(map_sqlite_err)?;

    let (carga_asignada, slots_disponibles): (i32, i32) = conn
        .query_row(
            "SELECT
                COALESCE((SELECT SUM(e.horas_semanales) FROM encuentros e WHERE e.docente_id = ?1), 0),
                COALESCE((SELECT COUNT(*) FROM disponibilidad disp WHERE disp.entidad_tipo = 'docente' AND disp.entidad_id = ?1 AND disp.disponible = 1), 0)",
            params![id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .map_err(map_sqlite_err)?;

    Ok(DocenteView {
        id: id.to_string(),
        nombre,
        contrato,
        correo,
        color,
        comentarios,
        carga_asignada,
        slots_disponibles,
    })
}

pub fn delete_docente_db(conn: &Connection, id: &str) -> Result<(), String> {
    let assigned_count: i32 = conn
        .query_row(
            "SELECT COUNT(*) FROM encuentros WHERE docente_id = ?1",
            params![id],
            |r| r.get(0),
        )
        .map_err(map_sqlite_err)?;
    if assigned_count > 0 {
        return Err(format!(
            "No se puede eliminar al docente porque tiene {assigned_count} encuentro(s) asignado(s). Reasígnalos o elimínalos primero."
        ));
    }

    let tx = conn.unchecked_transaction().map_err(map_sqlite_err)?;
    tx.execute(
        "DELETE FROM disponibilidad WHERE entidad_tipo = 'docente' AND entidad_id = ?1",
        params![id],
    )
    .map_err(map_sqlite_err)?;
    let affected = tx
        .execute("DELETE FROM docentes WHERE id = ?1", params![id])
        .map_err(map_sqlite_err)?;
    if affected == 0 {
        return Err(format!("No se encontró el docente '{id}'."));
    }
    tx.commit().map_err(map_sqlite_err)?;
    Ok(())
}

fn validate_encuentro_business_rules(
    conn: &Connection,
    exclude_id: Option<&str>,
    input: &EncuentroInput,
) -> Result<(String, String, Vec<i32>, bool), String> {
    if !(1..=8).contains(&input.horas_semanales) {
        return Err("Las horas semanales del encuentro deben estar entre 1 y 8.".to_string());
    }

    let grupo_periodo: Option<String> = conn
        .query_row(
            "SELECT periodo FROM grupos WHERE id = ?1",
            params![&input.grupo_id],
            |r| r.get(0),
        )
        .optional()
        .map_err(map_sqlite_err)?;
    let grupo_periodo =
        grupo_periodo.ok_or_else(|| format!("No se encontró el grupo '{}'.", input.grupo_id))?;

    if let Some(host_id) = input
        .grupo_acoplado_id
        .as_deref()
        .map(str::trim)
        .filter(|id| !id.is_empty())
    {
        let host_periodo: Option<String> = conn
            .query_row(
                "SELECT periodo FROM grupos WHERE id = ?1",
                params![host_id],
                |r| r.get(0),
            )
            .optional()
            .map_err(map_sqlite_err)?;
        let host_periodo = host_periodo
            .ok_or_else(|| format!("No se encontró el grupo anfitrión '{host_id}'."))?;
        if host_id == input.grupo_id.as_str() {
            return Err("El grupo anfitrión debe ser distinto del grupo de origen.".to_string());
        }
        if normalize_periodo(&host_periodo)?.1 == normalize_periodo(&grupo_periodo)?.1 {
            return Err("El grupo anfitrión debe pertenecer a otro periodo.".to_string());
        }
    }

    let asig_row: Option<(String, String)> = conn
        .query_row(
            "SELECT nombre, periodos FROM asignaturas WHERE id = ?1",
            params![&input.asignatura_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()
        .map_err(map_sqlite_err)?;
    let (asig_nombre, periodos_raw) = asig_row
        .ok_or_else(|| format!("No se encontró la asignatura '{}'.", input.asignatura_id))?;
    let asig_periodos = parse_periodos_json(&periodos_raw);

    let doc_exists: Option<String> = conn
        .query_row(
            "SELECT id FROM docentes WHERE id = ?1",
            params![&input.docente_id],
            |r| r.get(0),
        )
        .optional()
        .map_err(map_sqlite_err)?;
    if doc_exists.is_none() {
        return Err(format!("No se encontró el docente '{}'.", input.docente_id));
    }

    let dup: Option<String> = conn
        .query_row(
            "SELECT id FROM encuentros
             WHERE grupo_id = ?1 AND asignatura_id = ?2 AND (?3 IS NULL OR id <> ?3)",
            params![&input.grupo_id, &input.asignatura_id, exclude_id],
            |r| r.get(0),
        )
        .optional()
        .map_err(map_sqlite_err)?;
    if dup.is_some() {
        return Err(format!(
            "El grupo '{}' ya tiene asignada la asignatura '{asig_nombre}'.",
            input.grupo_id
        ));
    }

    let current_group_hours: i32 = conn
        .query_row(
            "SELECT COALESCE(SUM(horas_semanales), 0)
             FROM encuentros
             WHERE grupo_id = ?1 AND (?2 IS NULL OR id <> ?2)",
            params![&input.grupo_id, exclude_id],
            |r| r.get(0),
        )
        .map_err(map_sqlite_err)?;
    let new_total = current_group_hours + input.horas_semanales;
    if new_total > 40 {
        return Err(format!(
            "El grupo '{}' superaría el límite semanal de 40 h ({new_total} h).",
            input.grupo_id
        ));
    }

    let (_, grp_periodo_num) = normalize_periodo(&grupo_periodo)?;
    let periodo_valido = asig_periodos.contains(&grp_periodo_num);
    if !periodo_valido && input.forzar_periodo != Some(true) {
        return Err(format!(
            "No corresponde al periodo: '{asig_nombre}' se imparte en periodo(s) {:?}, pero el grupo '{}' es del periodo {grupo_periodo}.",
            asig_periodos, input.grupo_id
        ));
    }

    Ok((grupo_periodo, asig_nombre, asig_periodos, periodo_valido))
}

fn fetch_encuentro_view(conn: &Connection, id: &str) -> Result<EncuentroView, String> {
    let row = conn
        .query_row(
            "SELECT e.id, e.grupo_id, g.periodo,
                    e.asignatura_id, a.nombre, a.color, a.periodos,
                    e.docente_id, d.nombre, d.color,
                    e.horas_semanales, e.es_tutoria, e.grupo_acoplado_id
             FROM encuentros e
             JOIN grupos g ON g.id = e.grupo_id
             JOIN asignaturas a ON a.id = e.asignatura_id
             JOIN docentes d ON d.id = e.docente_id
             WHERE e.id = ?1",
            params![id],
            |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, String>(3)?,
                    r.get::<_, String>(4)?,
                    r.get::<_, String>(5)?,
                    r.get::<_, String>(6)?,
                    r.get::<_, String>(7)?,
                    r.get::<_, String>(8)?,
                    r.get::<_, String>(9)?,
                    r.get::<_, i32>(10)?,
                    r.get::<_, bool>(11)?,
                    r.get::<_, Option<String>>(12)?,
                ))
            },
        )
        .map_err(map_sqlite_err)?;

    let (
        enc_id,
        grupo_id,
        grupo_periodo,
        asignatura_id,
        asignatura_nombre,
        asignatura_color,
        periodos_raw,
        docente_id,
        docente_nombre,
        docente_color,
        horas_semanales,
        es_tutoria,
        grupo_acoplado_id,
    ) = row;
    let asignatura_periodos = parse_periodos_json(&periodos_raw);
    let (_, grp_periodo_num) = normalize_periodo(&grupo_periodo)?;
    let periodo_valido = asignatura_periodos.contains(&grp_periodo_num);
    let mascara = compute_mascara_slots(conn, &docente_id, &asignatura_id, &grupo_id)?;
    let slots_factibles = mascara.iter().filter(|s| s.disponible).count() as i32;

    Ok(EncuentroView {
        id: enc_id,
        grupo_id,
        grupo_periodo,
        asignatura_id,
        asignatura_nombre,
        asignatura_color,
        asignatura_periodos,
        docente_id,
        docente_nombre,
        docente_color,
        horas_semanales,
        es_tutoria,
        grupo_acoplado_id,
        periodo_valido,
        slots_factibles,
    })
}

pub fn list_encuentros_db(
    conn: &Connection,
    grupo_id: Option<String>,
) -> Result<Vec<EncuentroView>, String> {
    let filter = grupo_id
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string);

    let mut stmt = conn
        .prepare(
            "SELECT e.id
             FROM encuentros e
             JOIN grupos g ON g.id = e.grupo_id
             JOIN asignaturas a ON a.id = e.asignatura_id
             WHERE (?1 IS NULL OR e.grupo_id = ?1)
             ORDER BY g.id, a.nombre",
        )
        .map_err(map_sqlite_err)?;

    let ids: Vec<String> = stmt
        .query_map(params![filter], |r| r.get(0))
        .map_err(map_sqlite_err)?
        .collect::<Result<Vec<_>, _>>()
        .map_err(map_sqlite_err)?;

    let mut out = Vec::with_capacity(ids.len());
    for id in ids {
        out.push(fetch_encuentro_view(conn, &id)?);
    }
    Ok(out)
}

pub fn create_encuentro_db(
    conn: &Connection,
    input: EncuentroInput,
) -> Result<EncuentroView, String> {
    validate_encuentro_business_rules(conn, None, &input)?;
    let id = generate_id("enc");
    conn.execute(
        "INSERT INTO encuentros (id, grupo_id, asignatura_id, docente_id, horas_semanales, es_tutoria, grupo_acoplado_id)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![
            &id,
            &input.grupo_id,
            &input.asignatura_id,
            &input.docente_id,
            input.horas_semanales,
            input.es_tutoria,
            input.grupo_acoplado_id.as_deref()
        ],
    )
    .map_err(map_sqlite_err)?;

    fetch_encuentro_view(conn, &id)
}

pub fn update_encuentro_db(
    conn: &Connection,
    id: &str,
    input: EncuentroInput,
) -> Result<EncuentroView, String> {
    let exists: Option<String> = conn
        .query_row("SELECT id FROM encuentros WHERE id = ?1", params![id], |r| r.get(0))
        .optional()
        .map_err(map_sqlite_err)?;
    if exists.is_none() {
        return Err(format!("No se encontró el encuentro '{id}'."));
    }

    validate_encuentro_business_rules(conn, Some(id), &input)?;
    conn.execute(
        "UPDATE encuentros
         SET grupo_id = ?1, asignatura_id = ?2, docente_id = ?3, horas_semanales = ?4,
             es_tutoria = ?5, grupo_acoplado_id = ?6
         WHERE id = ?7",
        params![
            &input.grupo_id,
            &input.asignatura_id,
            &input.docente_id,
            input.horas_semanales,
            input.es_tutoria,
            input.grupo_acoplado_id.as_deref(),
            id
        ],
    )
    .map_err(map_sqlite_err)?;

    fetch_encuentro_view(conn, id)
}

pub fn delete_encuentro_db(conn: &Connection, id: &str) -> Result<(), String> {
    let affected = conn
        .execute("DELETE FROM encuentros WHERE id = ?1", params![id])
        .map_err(map_sqlite_err)?;
    if affected == 0 {
        return Err(format!("No se encontró el encuentro '{id}'."));
    }
    Ok(())
}

pub fn bulk_delete_db(conn: &Connection, apartado: &str) -> Result<u64, String> {
    let (count_sql, delete_sql) = match apartado {
        "docentes" => ("SELECT COUNT(*) FROM docentes", "DELETE FROM encuentros WHERE docente_id IN (SELECT id FROM docentes); DELETE FROM disponibilidad WHERE entidad_tipo IN ('docente', 'encuentro'); DELETE FROM docentes;"),
        "asignaturas" => ("SELECT COUNT(*) FROM asignaturas", "DELETE FROM encuentros WHERE asignatura_id IN (SELECT id FROM asignaturas); DELETE FROM disponibilidad WHERE entidad_tipo IN ('asignatura', 'encuentro'); DELETE FROM asignaturas;"),
        "grupos" => ("SELECT COUNT(*) FROM grupos", "DELETE FROM encuentros WHERE grupo_id IN (SELECT id FROM grupos); DELETE FROM disponibilidad WHERE entidad_tipo IN ('grupo', 'encuentro'); DELETE FROM grupos;"),
        "encuentros" => ("SELECT COUNT(*) FROM encuentros", "DELETE FROM disponibilidad WHERE entidad_tipo = 'encuentro'; DELETE FROM encuentros;"),
        "disponibilidad" => ("SELECT COUNT(*) FROM disponibilidad", "DELETE FROM disponibilidad;"),
        "versiones" => ("SELECT COUNT(*) FROM horario_versiones", "DELETE FROM horario_versiones;"),
        "global" => ("SELECT (SELECT COUNT(*) FROM grupos) + (SELECT COUNT(*) FROM asignaturas) + (SELECT COUNT(*) FROM docentes) + (SELECT COUNT(*) FROM encuentros) + (SELECT COUNT(*) FROM disponibilidad) + (SELECT COUNT(*) FROM horario_versiones)", "DELETE FROM disponibilidad; DELETE FROM bloqueos_celda; DELETE FROM celdas; DELETE FROM encuentros; DELETE FROM grupos; DELETE FROM asignaturas; DELETE FROM docentes; DELETE FROM horario_versiones;"),
        _ => return Err(format!("Apartado de borrado desconocido: {apartado}")),
    };
    let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;
    let count = tx.query_row(count_sql, [], |row| row.get::<_, u64>(0)).map_err(|e| e.to_string())?;
    tx.execute_batch(delete_sql).map_err(|e| e.to_string())?;
    tx.commit().map_err(|e| e.to_string())?;
    Ok(count)
}

#[tauri::command]
pub fn bulk_delete_count(state: State<DbState>, apartado: String) -> Result<u64, String> {
    let sql = match apartado.as_str() {
        "docentes" => "SELECT COUNT(*) FROM docentes",
        "asignaturas" => "SELECT COUNT(*) FROM asignaturas",
        "grupos" => "SELECT COUNT(*) FROM grupos",
        "encuentros" => "SELECT COUNT(*) FROM encuentros",
        "disponibilidad" => "SELECT COUNT(*) FROM disponibilidad",
        "versiones" => "SELECT COUNT(*) FROM horario_versiones",
        "global" => "SELECT (SELECT COUNT(*) FROM grupos) + (SELECT COUNT(*) FROM asignaturas) + (SELECT COUNT(*) FROM docentes) + (SELECT COUNT(*) FROM encuentros) + (SELECT COUNT(*) FROM disponibilidad) + (SELECT COUNT(*) FROM horario_versiones)",
        _ => return Err(format!("Apartado de borrado desconocido: {apartado}")),
    };
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    conn.query_row(sql, [], |row| row.get(0)).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn bulk_delete(state: State<DbState>, apartado: String) -> Result<u64, String> {
    let conn = state.conn.lock().map_err(|e| e.to_string())?;
    bulk_delete_db(&conn, &apartado)
}

pub fn get_disponibilidad_db(
    conn: &Connection,
    entidad_tipo: &str,
    entidad_id: &str,
) -> Result<Vec<DisponibilidadSlot>, String> {
    let map = load_disponibilidad_map(conn, entidad_tipo, entidad_id)?;
    Ok(map_to_slots(&map))
}

pub fn save_disponibilidad_db(
    conn: &Connection,
    entidad_tipo: &str,
    entidad_id: &str,
    slots: Vec<DisponibilidadSlot>,
) -> Result<Vec<DisponibilidadSlot>, String> {
    default_disponibilidad_for_tipo(entidad_tipo)?;
    if entidad_id.trim().is_empty() {
        return Err("El identificador de la entidad es obligatorio.".to_string());
    }

    for slot in &slots {
        if !(1..=5).contains(&slot.dia) || !(1..=8).contains(&slot.hora) {
            return Err(format!(
                "Slot fuera de rango (día={}, hora={}). Debe ser día 1..5 y hora 1..8.",
                slot.dia, slot.hora
            ));
        }
    }

    let tx = conn.unchecked_transaction().map_err(map_sqlite_err)?;
    {
        let mut stmt = tx
            .prepare(
                "INSERT INTO disponibilidad (entidad_tipo, entidad_id, dia, hora, disponible)
                 VALUES (?1, ?2, ?3, ?4, ?5)
                 ON CONFLICT (entidad_tipo, entidad_id, dia, hora)
                 DO UPDATE SET disponible = excluded.disponible",
            )
            .map_err(map_sqlite_err)?;

        for slot in &slots {
            let disp_int = if slot.disponible { 1 } else { 0 };
            stmt.execute(params![
                entidad_tipo,
                entidad_id,
                slot.dia,
                slot.hora,
                disp_int
            ])
            .map_err(map_sqlite_err)?;
        }
    }
    tx.commit().map_err(map_sqlite_err)?;

    get_disponibilidad_db(conn, entidad_tipo, entidad_id)
}

pub fn get_mascara_encuentro_db(
    conn: &Connection,
    encuentro_id: &str,
) -> Result<Vec<DisponibilidadSlot>, String> {
    let row: Option<(String, String, String)> = conn
        .query_row(
            "SELECT docente_id, asignatura_id, grupo_id FROM encuentros WHERE id = ?1",
            params![encuentro_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()
        .map_err(map_sqlite_err)?;

    let (docente_id, asignatura_id, grupo_id) =
        row.ok_or_else(|| format!("No se encontró el encuentro '{encuentro_id}'."))?;

    compute_mascara_slots(conn, &docente_id, &asignatura_id, &grupo_id)
}

// ---------- Comandos Tauri ----------

#[tauri::command]
pub fn list_grupos(state: State<DbState>, periodo: Option<String>) -> Result<Vec<GrupoView>, String> {
    let conn = state.conn.lock().map_err(|_| "Error interno de bloqueo SQLite".to_string())?;
    list_grupos_db(&conn, periodo)
}

#[tauri::command]
pub fn create_grupo(state: State<DbState>, input: GrupoInput) -> Result<GrupoView, String> {
    let conn = state.conn.lock().map_err(|_| "Error interno de bloqueo SQLite".to_string())?;
    create_grupo_db(&conn, input)
}

#[tauri::command]
pub fn update_grupo(
    state: State<DbState>,
    id: String,
    input: GrupoInput,
) -> Result<GrupoView, String> {
    let conn = state.conn.lock().map_err(|_| "Error interno de bloqueo SQLite".to_string())?;
    update_grupo_db(&conn, &id, input)
}

#[tauri::command]
pub fn delete_grupo(state: State<DbState>, id: String) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|_| "Error interno de bloqueo SQLite".to_string())?;
    delete_grupo_db(&conn, &id)
}

#[tauri::command]
pub fn list_asignaturas(
    state: State<DbState>,
    periodo: Option<i32>,
) -> Result<Vec<AsignaturaView>, String> {
    let conn = state.conn.lock().map_err(|_| "Error interno de bloqueo SQLite".to_string())?;
    list_asignaturas_db(&conn, periodo)
}

#[tauri::command]
pub fn create_asignatura(
    state: State<DbState>,
    input: AsignaturaInput,
) -> Result<AsignaturaView, String> {
    let conn = state.conn.lock().map_err(|_| "Error interno de bloqueo SQLite".to_string())?;
    create_asignatura_db(&conn, input)
}

#[tauri::command]
pub fn update_asignatura(
    state: State<DbState>,
    id: String,
    input: AsignaturaInput,
) -> Result<AsignaturaView, String> {
    let conn = state.conn.lock().map_err(|_| "Error interno de bloqueo SQLite".to_string())?;
    update_asignatura_db(&conn, &id, input)
}

#[tauri::command]
pub fn delete_asignatura(state: State<DbState>, id: String) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|_| "Error interno de bloqueo SQLite".to_string())?;
    delete_asignatura_db(&conn, &id)
}

#[tauri::command]
pub fn list_docentes(state: State<DbState>) -> Result<Vec<DocenteView>, String> {
    let conn = state.conn.lock().map_err(|_| "Error interno de bloqueo SQLite".to_string())?;
    list_docentes_db(&conn)
}

#[tauri::command]
pub fn create_docente(state: State<DbState>, input: DocenteInput) -> Result<DocenteView, String> {
    let conn = state.conn.lock().map_err(|_| "Error interno de bloqueo SQLite".to_string())?;
    create_docente_db(&conn, input)
}

#[tauri::command]
pub fn update_docente(
    state: State<DbState>,
    id: String,
    input: DocenteInput,
) -> Result<DocenteView, String> {
    let conn = state.conn.lock().map_err(|_| "Error interno de bloqueo SQLite".to_string())?;
    update_docente_db(&conn, &id, input)
}

#[tauri::command]
pub fn delete_docente(state: State<DbState>, id: String) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|_| "Error interno de bloqueo SQLite".to_string())?;
    delete_docente_db(&conn, &id)
}

#[tauri::command]
pub fn list_encuentros(
    state: State<DbState>,
    grupo_id: Option<String>,
) -> Result<Vec<EncuentroView>, String> {
    let conn = state.conn.lock().map_err(|_| "Error interno de bloqueo SQLite".to_string())?;
    list_encuentros_db(&conn, grupo_id)
}

#[tauri::command]
pub fn create_encuentro(
    state: State<DbState>,
    input: EncuentroInput,
) -> Result<EncuentroView, String> {
    let conn = state.conn.lock().map_err(|_| "Error interno de bloqueo SQLite".to_string())?;
    create_encuentro_db(&conn, input)
}

#[tauri::command]
pub fn update_encuentro(
    state: State<DbState>,
    id: String,
    input: EncuentroInput,
) -> Result<EncuentroView, String> {
    let conn = state.conn.lock().map_err(|_| "Error interno de bloqueo SQLite".to_string())?;
    update_encuentro_db(&conn, &id, input)
}

#[tauri::command]
pub fn delete_encuentro(state: State<DbState>, id: String) -> Result<(), String> {
    let conn = state.conn.lock().map_err(|_| "Error interno de bloqueo SQLite".to_string())?;
    delete_encuentro_db(&conn, &id)
}

#[tauri::command]
pub fn get_disponibilidad(
    state: State<DbState>,
    entidad_tipo: String,
    entidad_id: String,
) -> Result<Vec<DisponibilidadSlot>, String> {
    let conn = state.conn.lock().map_err(|_| "Error interno de bloqueo SQLite".to_string())?;
    get_disponibilidad_db(&conn, &entidad_tipo, &entidad_id)
}

#[tauri::command]
pub fn save_disponibilidad(
    state: State<DbState>,
    entidad_tipo: String,
    entidad_id: String,
    slots: Vec<DisponibilidadSlot>,
) -> Result<Vec<DisponibilidadSlot>, String> {
    let conn = state.conn.lock().map_err(|_| "Error interno de bloqueo SQLite".to_string())?;
    save_disponibilidad_db(&conn, &entidad_tipo, &entidad_id, slots)
}

#[tauri::command]
pub fn get_mascara_encuentro(
    state: State<DbState>,
    encuentro_id: String,
) -> Result<Vec<DisponibilidadSlot>, String> {
    let conn = state.conn.lock().map_err(|_| "Error interno de bloqueo SQLite".to_string())?;
    get_mascara_encuentro_db(&conn, &encuentro_id)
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

    fn all_slots(disponible: bool) -> Vec<DisponibilidadSlot> {
        let mut slots = Vec::with_capacity(40);
        for dia in 1..=5 {
            for hora in 1..=8 {
                slots.push(DisponibilidadSlot {
                    dia,
                    hora,
                    disponible,
                });
            }
        }
        slots
    }

    #[test]
    fn acepta_grupo_it2id_01_a_con_7_asignaturas_y_35h_y_mascara_fe() {
        let conn = setup_mem_db();

        // 1. Registrar grupo IT2iD.01.A
        let g = create_grupo_db(
            &conn,
            GrupoInput {
                programa: "IT2iD".into(),
                periodo: "1".into(),
                letra: "a".into(),
            },
        )
        .unwrap();
        assert_eq!(g.id, "IT2iD.01.A");
        assert_eq!(g.periodo, "01");

        // 2. Registrar 7 docentes y verificar colores distintos automáticos + comentarios fuera del solver
        let mut docentes = Vec::new();
        for i in 1..=7 {
            let d = create_docente_db(
                &conn,
                DocenteInput {
                    nombre: format!("Docente Prueba {i}"),
                    contrato: if i % 2 == 0 { "PTC".into() } else { "PA".into() },
                    correo: Some(format!("doc{i}@uni.edu")),
                    color: None,
                    comentarios: Some("Prefiere mañanas (solo informativo)".into()),
                },
            )
            .unwrap();
            docentes.push(d);
        }
        let unique_doc_colors: HashSet<String> =
            docentes.iter().map(|d| d.color.clone()).collect();
        assert_eq!(unique_doc_colors.len(), 7);

        // Marcar disponibilidad 5x8 del primer docente (solo Lun-Jue, horas 1..6 = 24 slots)
        let mut doc1_slots = all_slots(false);
        for s in &mut doc1_slots {
            if s.dia <= 4 && s.hora <= 6 {
                s.disponible = true;
            }
        }
        save_disponibilidad_db(&conn, "docente", &docentes[0].id, doc1_slots).unwrap();

        // Resto de docentes disponibles toda la semana
        for d in docentes.iter().skip(1) {
            save_disponibilidad_db(&conn, "docente", &d.id, all_slots(true)).unwrap();
        }

        // 3. Registrar 7 asignaturas del periodo 1 sumando 35 horas: 7+6+5+5+4+4+4 = 35
        let cargas = [
            ("Fundamentos Matemáticos", 7),
            ("Física", 6),
            ("Inglés 1", 5),
            ("Algoritmos", 5),
            ("Expresión Oral", 4),
            ("Valores del Ser", 4),
            ("Introducción a TI", 4),
        ];

        let mut asigs = Vec::new();
        for (nombre, _) in cargas {
            let a = create_asignatura_db(
                &conn,
                AsignaturaInput {
                    nombre: nombre.into(),
                    color: None,
                    periodos: vec![1],
                },
            )
            .unwrap();
            asigs.push(a);
        }

        // Restringir la materia 0 (Fundamentos Matemáticos) a horas 1..4 (20 slots) -> intersección con doc1 (Lun-Jue 1..6) = 4*4 = 16 slots
        let mut asig0_slots = all_slots(false);
        for s in &mut asig0_slots {
            if s.hora <= 4 {
                s.disponible = true;
            }
        }
        save_disponibilidad_db(&conn, "asignatura", &asigs[0].id, asig0_slots).unwrap();

        // 4. Crear los 7 encuentros
        let mut encuentros = Vec::new();
        for (idx, (_, horas)) in cargas.iter().enumerate() {
            let enc = create_encuentro_db(
                &conn,
                EncuentroInput {
                    grupo_id: g.id.clone(),
                    asignatura_id: asigs[idx].id.clone(),
                    docente_id: docentes[idx].id.clone(),
                    horas_semanales: *horas,
                    es_tutoria: false,
                    grupo_acoplado_id: None,
                    forzar_periodo: None,
                },
            )
            .unwrap();
            assert!(enc.periodo_valido);
            encuentros.push(enc);
        }

        // Verificar 35 horas totales del grupo
        let grupos = list_grupos_db(&conn, Some("01".into())).unwrap();
        assert_eq!(grupos.len(), 1);
        assert_eq!(grupos[0].carga_total, 35);
        assert_eq!(grupos[0].num_encuentros, 7);

        // Verificar intersección F_e para el primer encuentro (4 días * 4 horas = 16 slots)
        let mascara = get_mascara_encuentro_db(&conn, &encuentros[0].id).unwrap();
        let count_allowed = mascara.iter().filter(|s| s.disponible).count();
        assert_eq!(count_allowed, 16);
    }

    #[test]
    fn rechaza_encuentro_de_otro_periodo_sin_confirmacion_y_filtra_por_periodo() {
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
        let _g4 = create_grupo_db(
            &conn,
            GrupoInput {
                programa: "IT2iD".into(),
                periodo: "04".into(),
                letra: "A".into(),
            },
        )
        .unwrap();

        let a7 = create_asignatura_db(
            &conn,
            AsignaturaInput {
                nombre: "Seguridad Informática".into(),
                color: None,
                periodos: vec![7],
            },
        )
        .unwrap();
        let d = create_docente_db(
            &conn,
            DocenteInput {
                nombre: "Ali Santiago".into(),
                contrato: "PTC".into(),
                correo: None,
                color: None,
                comentarios: None,
            },
        )
        .unwrap();

        let err = create_encuentro_db(
            &conn,
            EncuentroInput {
                grupo_id: g1.id.clone(),
                asignatura_id: a7.id.clone(),
                docente_id: d.id.clone(),
                horas_semanales: 6,
                es_tutoria: false,
                grupo_acoplado_id: None,
                forzar_periodo: None,
            },
        )
        .unwrap_err();
        assert!(err.contains("No corresponde al periodo"));

        // Filtros por periodo
        assert_eq!(list_grupos_db(&conn, Some("04".into())).unwrap().len(), 1);
        assert_eq!(list_asignaturas_db(&conn, Some(7)).unwrap().len(), 1);
        assert_eq!(list_asignaturas_db(&conn, Some(1)).unwrap().len(), 0);
    }

    #[test]
    fn crud_edicion_y_borrado_funciona_completo() {
        let conn = setup_mem_db();
        let g = create_grupo_db(
            &conn,
            GrupoInput {
                programa: "IT2iD".into(),
                periodo: "01".into(),
                letra: "B".into(),
            },
        )
        .unwrap();
        let g_upd = update_grupo_db(
            &conn,
            &g.id,
            GrupoInput {
                programa: "IT2iD".into(),
                periodo: "01".into(),
                letra: "C".into(),
            },
        )
        .unwrap();
        assert_eq!(g_upd.id, "IT2iD.01.C");

        let a = create_asignatura_db(
            &conn,
            AsignaturaInput {
                nombre: "Física".into(),
                color: None,
                periodos: vec![1],
            },
        )
        .unwrap();
        let a_upd = update_asignatura_db(
            &conn,
            &a.id,
            AsignaturaInput {
                nombre: "Física Aplicada".into(),
                color: Some("#FEF3C7".into()),
                periodos: vec![1, 4],
            },
        )
        .unwrap();
        assert_eq!(a_upd.nombre, "Física Aplicada");
        assert_eq!(a_upd.periodos, vec![1, 4]);

        let d = create_docente_db(
            &conn,
            DocenteInput {
                nombre: "María López".into(),
                contrato: "PA".into(),
                correo: None,
                color: None,
                comentarios: None,
            },
        )
        .unwrap();
        let d_upd = update_docente_db(
            &conn,
            &d.id,
            DocenteInput {
                nombre: "María López García".into(),
                contrato: "PTC".into(),
                correo: Some("maria@uni.edu".into()),
                color: Some("#DBEAFE".into()),
                comentarios: Some("Disponible tarde".into()),
            },
        )
        .unwrap();
        assert_eq!(d_upd.contrato, "PTC");

        delete_grupo_db(&conn, &g_upd.id).unwrap();
        delete_asignatura_db(&conn, &a_upd.id).unwrap();
        delete_docente_db(&conn, &d_upd.id).unwrap();
    }
}
