use std::collections::{BTreeSet, HashMap};

use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::commands::datos::{generate_id, parse_periodos_json};
use crate::db::DbState;
use crate::solver_runner::run_solver_process;

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct SolverPesos {
    pub bloque_1h: Option<i32>,
    pub bloque_3h: Option<i32>,
    pub bloque_4plus: Option<i32>,
    pub hueco: Option<i32>,
    pub hueco_docente: Option<i32>,
    pub balance: Option<i32>,
    pub balance_docente: Option<i32>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct GenerarParams {
    pub nombre_version: Option<String>,
    pub source_version_id: Option<String>,
    pub fase1_time_limit_seconds: Option<i32>,
    pub time_limit_seconds: Option<i32>,
    pub pesos: Option<SolverPesos>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SolverEncuentroInput {
    pub id: String,
    pub grupo: String,
    pub asignatura: String,
    pub docente: String,
    pub horas: i32,
    pub es_tutoria: bool,
    pub grupo_acoplado_id: Option<String>,
    pub slots_permitidos: Vec<[i32; 2]>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SolverPin {
    pub encuentro: String,
    pub dia: i32,
    pub hora: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SolverInput {
    pub encuentros: Vec<SolverEncuentroInput>,
    pub docentes_disponibilidad: HashMap<String, Vec<[i32; 2]>>,
    pub pesos: Option<SolverPesos>,
    pub pins: Vec<SolverPin>,
    pub prohibidos: Vec<SolverPin>,
    pub fase1_time_limit_seconds: i32,
    pub time_limit_seconds: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SolverCelda {
    pub encuentro: String,
    pub dia: i32,
    pub hora: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SolverConflicto {
    pub tipo: String,
    pub entidad: String,
    pub detalle: String,
    pub requerido: Option<i32>,
    pub disponible: Option<i32>,
    pub faltante: Option<i32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SolverKpis {
    pub pct_bloques_2h: f64,
    pub huecos_grupo: f64,
    pub huecos_docente: f64,
    pub sueltas_evitables: i32,
    pub dias_vacios_grupos_completos: i32,
    #[serde(default)]
    pub bloques_divididos_por_dia: i32,
    pub total_horas: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SolverViolacionBlanda {
    pub tipo: String,
    pub encuentro: Option<String>,
    pub grupo: Option<String>,
    pub docente: Option<String>,
    pub dia: Option<i32>,
    pub detalle: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SolverOutput {
    pub estado: String,
    pub gap: f64,
    pub tiempo_segundos: f64,
    pub celdas: Vec<SolverCelda>,
    pub kpis: Option<SolverKpis>,
    pub violaciones_blandas: Vec<SolverViolacionBlanda>,
    pub conflictos: Vec<SolverConflicto>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HorarioVersionResumen {
    pub id: String,
    pub nombre: String,
    pub estado: String,
    pub creada_en: String,
    pub solver_estado: Option<String>,
    pub gap: Option<f64>,
    pub kpis: Option<SolverKpis>,
    pub violaciones_blandas: Vec<SolverViolacionBlanda>,
    pub total_celdas: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GenerarResult {
    pub version: Option<HorarioVersionResumen>,
    pub solver_output: SolverOutput,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CeldaVersion {
    pub encuentro_id: String,
    pub grupo_id: String,
    pub asignatura_id: String,
    pub asignatura_nombre: String,
    pub asignatura_color: String,
    pub docente_id: String,
    pub docente_nombre: String,
    pub docente_color: String,
    pub es_tutoria: bool,
    pub grupo_acoplado_id: Option<String>,
    pub dia: i32,
    pub hora: i32,
}

pub(crate) fn load_availability_set(
    conn: &Connection,
    entidad_tipo: &str,
    entidad_id: &str,
    default_val: bool,
) -> Result<BTreeSet<(i32, i32)>, String> {
    let mut set = BTreeSet::new();
    if default_val {
        for d in 1..=5 {
            for h in 1..=8 {
                set.insert((d, h));
            }
        }
    }

    let mut stmt = conn
        .prepare(
            "SELECT dia, hora, disponible
             FROM disponibilidad
             WHERE entidad_tipo = ?1 AND entidad_id = ?2",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map(params![entidad_tipo, entidad_id], |r| {
            Ok((r.get::<_, i32>(0)?, r.get::<_, i32>(1)?, r.get::<_, i32>(2)?))
        })
        .map_err(|e| e.to_string())?;

    for row in rows {
        let (dia, hora, disp) = row.map_err(|e| e.to_string())?;
        if (1..=5).contains(&dia) && (1..=8).contains(&hora) {
            if disp == 1 {
                set.insert((dia, hora));
            } else {
                set.remove(&(dia, hora));
            }
        }
    }
    Ok(set)
}

pub fn build_solver_input_from_db(
    conn: &Connection,
    params: &GenerarParams,
) -> Result<SolverInput, String> {
    let mut stmt = conn
        .prepare(
            "SELECT e.id, e.grupo_id, g.periodo,
                    e.asignatura_id, a.nombre, a.periodos,
                    e.docente_id, d.nombre,
                    e.horas_semanales, e.es_tutoria, e.grupo_acoplado_id
             FROM encuentros e
             JOIN grupos g ON g.id = e.grupo_id
             JOIN asignaturas a ON a.id = e.asignatura_id
             JOIN docentes d ON d.id = e.docente_id
             ORDER BY g.id, a.nombre",
        )
        .map_err(|e| e.to_string())?;

    let raw_rows = stmt
        .query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, String>(4)?,
                r.get::<_, String>(5)?,
                r.get::<_, String>(6)?,
                r.get::<_, String>(7)?,
                r.get::<_, i32>(8)?,
                r.get::<_, bool>(9)?,
                r.get::<_, Option<String>>(10)?,
            ))
        })
        .map_err(|e| e.to_string())?;

    let mut doc_cache: HashMap<String, BTreeSet<(i32, i32)>> = HashMap::new();
    let mut asig_cache: HashMap<String, BTreeSet<(i32, i32)>> = HashMap::new();
    let mut grp_cache: HashMap<String, BTreeSet<(i32, i32)>> = HashMap::new();

    let mut encuentros = Vec::new();
    let mut docentes_disponibilidad = HashMap::new();

    for row in raw_rows {
        let (enc_id, grupo_id, grupo_periodo, asig_id, asig_nombre, periodos_raw, doc_id, doc_nombre, horas, es_tutoria, grupo_acoplado_id) =
            row.map_err(|e| e.to_string())?;

        let asig_periodos = parse_periodos_json(&periodos_raw);
        let grp_per_num = grupo_periodo.trim().parse::<i32>().unwrap_or(-1);
        if !asig_periodos.contains(&grp_per_num) {
            // Regla de 02-datos-entrada.md: encuentros marcados "No corresponde al periodo" no se colocan
            continue;
        }

        if !doc_cache.contains_key(&doc_id) {
            let set = load_availability_set(conn, "docente", &doc_id, false)?;
            docentes_disponibilidad.insert(
                doc_nombre.clone(),
                set.iter().map(|&(d, h)| [d, h]).collect(),
            );
            doc_cache.insert(doc_id.clone(), set);
        }
        if !asig_cache.contains_key(&asig_id) {
            asig_cache.insert(
                asig_id.clone(),
                load_availability_set(conn, "asignatura", &asig_id, true)?,
            );
        }
        if !grp_cache.contains_key(&grupo_id) {
            grp_cache.insert(
                grupo_id.clone(),
                load_availability_set(conn, "grupo", &grupo_id, true)?,
            );
        }

        let d_set = &doc_cache[&doc_id];
        let a_set = &asig_cache[&asig_id];
        let g_set = &grp_cache[&grupo_id];

        let slots_permitidos: Vec<[i32; 2]> = d_set
            .iter()
            .filter(|slot| a_set.contains(slot) && g_set.contains(slot))
            .map(|&(d, h)| [d, h])
            .collect();

        encuentros.push(SolverEncuentroInput {
            id: enc_id,
            grupo: grupo_id,
            asignatura: asig_nombre,
            docente: doc_nombre,
            horas,
            es_tutoria,
            grupo_acoplado_id,
            slots_permitidos,
        });
    }

    if encuentros.is_empty() {
        return Err(
            "No hay encuentros válidos (compatibles con su periodo) para generar un horario."
                .to_string(),
        );
    }

    // Cargar pins y prohibidos activos (desde source_version_id o del último borrador + globales)
    let target_source: Option<String> = match params
        .source_version_id
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        Some(id) => Some(id.to_string()),
        None => conn
            .query_row(
                "SELECT id FROM horario_versiones WHERE estado = 'borrador' ORDER BY rowid DESC LIMIT 1",
                [],
                |r| r.get(0),
            )
            .ok(),
    };

    let mut pins = Vec::new();
    let mut prohibidos = Vec::new();
    let mut b_stmt = conn
        .prepare(
            "SELECT encuentro_id, dia, hora, tipo
             FROM bloqueos_celda
             WHERE version_id IS NULL OR version_id = ?1",
        )
        .map_err(|e| e.to_string())?;
    let b_rows = b_stmt
        .query_map(params![target_source], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, i32>(1)?,
                r.get::<_, i32>(2)?,
                r.get::<_, String>(3)?,
            ))
        })
        .map_err(|e| e.to_string())?;

    for row in b_rows {
        let (enc_id, dia, hora, tipo) = row.map_err(|e| e.to_string())?;
        let item = SolverPin {
            encuentro: enc_id,
            dia,
            hora,
        };
        if tipo == "pin" {
            pins.push(item);
        } else {
            prohibidos.push(item);
        }
    }

    let fase1 = params.fase1_time_limit_seconds.unwrap_or(30).clamp(5, 180);
    let fase2 = params.time_limit_seconds.unwrap_or(180).clamp(10, 600);

    Ok(SolverInput {
        encuentros,
        docentes_disponibilidad,
        pesos: params.pesos.clone(),
        pins,
        prohibidos,
        fase1_time_limit_seconds: fase1,
        time_limit_seconds: fase2,
    })
}

pub fn save_generated_version_db(
    conn: &Connection,
    params: &GenerarParams,
    solver_input: &SolverInput,
    solver_output: &SolverOutput,
) -> Result<HorarioVersionResumen, String> {
    if solver_output.estado != "OPTIMAL" && solver_output.estado != "FEASIBLE" {
        return Err("No se puede guardar una versión de un resultado infactible o con error.".to_string());
    }

    let count_existing: i32 = conn
        .query_row("SELECT COUNT(*) FROM horario_versiones", [], |r| r.get(0))
        .map_err(|e| e.to_string())?;

    let nombre = params
        .nombre_version
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .unwrap_or_else(|| format!("Borrador #{}", count_existing + 1));

    let version_id = generate_id("ver");
    let snapshot_json = serde_json::to_string(solver_input).map_err(|e| e.to_string())?;
    let kpis_json = serde_json::to_string(&solver_output.kpis).map_err(|e| e.to_string())?;
    let violaciones_json =
        serde_json::to_string(&solver_output.violaciones_blandas).map_err(|e| e.to_string())?;

    let tx = conn.unchecked_transaction().map_err(|e| e.to_string())?;

    // Nunca sobrescribe una versión publicada: siempre inserta un nuevo borrador
    tx.execute(
        "INSERT INTO horario_versiones
            (id, nombre, estado, entrada_snapshot_json, solver_estado, gap, kpis_json, violaciones_json)
         VALUES (?1, ?2, 'borrador', ?3, ?4, ?5, ?6, ?7)",
        params![
            &version_id,
            &nombre,
            &snapshot_json,
            &solver_output.estado,
            solver_output.gap,
            &kpis_json,
            &violaciones_json
        ],
    )
    .map_err(|e| e.to_string())?;

    {
        let mut stmt = tx
            .prepare(
                "INSERT INTO celdas (version_id, encuentro_id, dia, hora) VALUES (?1, ?2, ?3, ?4)",
            )
            .map_err(|e| e.to_string())?;
        for cell in &solver_output.celdas {
            stmt.execute(params![&version_id, &cell.encuentro, cell.dia, cell.hora])
                .map_err(|e| e.to_string())?;
        }
    }

    {
        let mut b_stmt = tx
            .prepare(
                "INSERT OR IGNORE INTO bloqueos_celda (version_id, encuentro_id, dia, hora, tipo)
                 VALUES (?1, ?2, ?3, ?4, ?5)",
            )
            .map_err(|e| e.to_string())?;
        for pin in &solver_input.pins {
            b_stmt
                .execute(params![&version_id, &pin.encuentro, pin.dia, pin.hora, "pin"])
                .map_err(|e| e.to_string())?;
        }
        for proh in &solver_input.prohibidos {
            b_stmt
                .execute(params![
                    &version_id,
                    &proh.encuentro,
                    proh.dia,
                    proh.hora,
                    "prohibido"
                ])
                .map_err(|e| e.to_string())?;
        }
    }

    let creada_en: String = tx
        .query_row(
            "SELECT creada_en FROM horario_versiones WHERE id = ?1",
            params![&version_id],
            |r| r.get(0),
        )
        .map_err(|e| e.to_string())?;

    tx.commit().map_err(|e| e.to_string())?;

    Ok(HorarioVersionResumen {
        id: version_id,
        nombre,
        estado: "borrador".to_string(),
        creada_en,
        solver_estado: Some(solver_output.estado.clone()),
        gap: Some(solver_output.gap),
        kpis: solver_output.kpis.clone(),
        violaciones_blandas: solver_output.violaciones_blandas.clone(),
        total_celdas: solver_output.celdas.len() as i32,
    })
}

pub fn list_versiones_db(conn: &Connection) -> Result<Vec<HorarioVersionResumen>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT v.id, v.nombre, v.estado, v.creada_en, v.solver_estado, v.gap, v.kpis_json, v.violaciones_json,
                    (SELECT COUNT(*) FROM celdas c WHERE c.version_id = v.id) AS total_celdas
             FROM horario_versiones v
             ORDER BY v.rowid DESC",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map([], |r| {
            let kpis_raw: Option<String> = r.get(6)?;
            let kpis = kpis_raw
                .as_deref()
                .and_then(|s| serde_json::from_str::<Option<SolverKpis>>(s).ok().flatten());
            let viol_raw: Option<String> = r.get(7)?;
            let violaciones_blandas = viol_raw
                .as_deref()
                .and_then(|s| serde_json::from_str::<Vec<SolverViolacionBlanda>>(s).ok())
                .unwrap_or_default();
            Ok(HorarioVersionResumen {
                id: r.get(0)?,
                nombre: r.get(1)?,
                estado: r.get(2)?,
                creada_en: r.get(3)?,
                solver_estado: r.get(4)?,
                gap: r.get(5)?,
                kpis,
                violaciones_blandas,
                total_celdas: r.get(8)?,
            })
        })
        .map_err(|e| e.to_string())?;

    let mut out = Vec::new();
    for r in rows {
        out.push(r.map_err(|e| e.to_string())?);
    }
    Ok(out)
}

pub fn get_celdas_version_db(
    conn: &Connection,
    version_id: &str,
) -> Result<Vec<CeldaVersion>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT c.encuentro_id, e.grupo_id,
                    e.asignatura_id, a.nombre, a.color,
                    e.docente_id, d.nombre, d.color,
                    e.es_tutoria, e.grupo_acoplado_id,
                    c.dia, c.hora
             FROM celdas c
             JOIN encuentros e ON e.id = c.encuentro_id
             JOIN asignaturas a ON a.id = e.asignatura_id
             JOIN docentes d ON d.id = e.docente_id
             WHERE c.version_id = ?1
             ORDER BY e.grupo_id, c.dia, c.hora",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map(params![version_id], |r| {
            Ok(CeldaVersion {
                encuentro_id: r.get(0)?,
                grupo_id: r.get(1)?,
                asignatura_id: r.get(2)?,
                asignatura_nombre: r.get(3)?,
                asignatura_color: r.get(4)?,
                docente_id: r.get(5)?,
                docente_nombre: r.get(6)?,
                docente_color: r.get(7)?,
                es_tutoria: r.get(8)?,
                grupo_acoplado_id: r.get(9)?,
                dia: r.get(10)?,
                hora: r.get(11)?,
            })
        })
        .map_err(|e| e.to_string())?;

    let mut out = Vec::new();
    for r in rows {
        out.push(r.map_err(|e| e.to_string())?);
    }
    Ok(out)
}

#[tauri::command]
pub async fn generar_horario(
    state: State<'_, DbState>,
    params: Option<GenerarParams>,
) -> Result<GenerarResult, String> {
    let params = params.unwrap_or_default();
    let solver_input = {
        let conn = state
            .conn
            .lock()
            .map_err(|_| "Error interno de bloqueo SQLite".to_string())?;
        build_solver_input_from_db(&conn, &params)?
    };

    let input_json = serde_json::to_string(&solver_input).map_err(|e| e.to_string())?;
    let total_timeout =
        (solver_input.fase1_time_limit_seconds + solver_input.time_limit_seconds + 20) as u64;

    let (_code, stdout_str) =
        tauri::async_runtime::spawn_blocking(move || run_solver_process(&input_json, total_timeout))
            .await
            .map_err(|e| format!("Error al esperar el hilo del solver: {e}"))??;

    let solver_output: SolverOutput = serde_json::from_str(&stdout_str)
        .map_err(|e| format!("Respuesta JSON inválida del solver: {e}"))?;

    if solver_output.estado == "ERROR" {
        let msg = solver_output
            .conflictos
            .first()
            .map(|c| c.detalle.clone())
            .unwrap_or_else(|| "Error interno en el solver.".to_string());
        return Err(msg);
    }

    if solver_output.estado == "INFEASIBLE" {
        return Ok(GenerarResult {
            version: None,
            solver_output,
        });
    }

    let conn = state
        .conn
        .lock()
        .map_err(|_| "Error interno de bloqueo SQLite".to_string())?;
    let version = save_generated_version_db(&conn, &params, &solver_input, &solver_output)?;

    Ok(GenerarResult {
        version: Some(version),
        solver_output,
    })
}

#[tauri::command]
pub fn list_versiones_horario(
    state: State<'_, DbState>,
) -> Result<Vec<HorarioVersionResumen>, String> {
    let conn = state
        .conn
        .lock()
        .map_err(|_| "Error interno de bloqueo SQLite".to_string())?;
    list_versiones_db(&conn)
}

#[tauri::command]
pub fn get_celdas_version(
    state: State<'_, DbState>,
    version_id: String,
) -> Result<Vec<CeldaVersion>, String> {
    let conn = state
        .conn
        .lock()
        .map_err(|_| "Error interno de bloqueo SQLite".to_string())?;
    get_celdas_version_db(&conn, &version_id)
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

    #[test]
    fn arma_solver_input_y_guarda_version_borrador_sin_sobrescribir_publicada() {
        let conn = setup_mem_db();
        let g = create_grupo_db(
            &conn,
            GrupoInput {
                programa: "IT2iD".into(),
                periodo: "01".into(),
                letra: "A".into(),
            },
        )
        .unwrap();
        let a = create_asignatura_db(
            &conn,
            AsignaturaInput {
                nombre: "Física".into(),
                color: None,
                periodos: vec![1],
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
        let slots: Vec<DisponibilidadSlot> = (1..=5)
            .flat_map(|dia| {
                (1..=4).map(move |hora| DisponibilidadSlot {
                    dia,
                    hora,
                    disponible: true,
                })
            })
            .collect();
        save_disponibilidad_db(&conn, "docente", &d.id, slots).unwrap();

        let enc = create_encuentro_db(
            &conn,
            EncuentroInput {
                grupo_id: g.id,
                asignatura_id: a.id,
                docente_id: d.id,
                horas_semanales: 4,
                es_tutoria: false,
                grupo_acoplado_id: None,
                forzar_periodo: None,
            },
        )
        .unwrap();

        let solver_in = build_solver_input_from_db(&conn, &GenerarParams::default()).unwrap();
        assert_eq!(solver_in.encuentros.len(), 1);
        assert_eq!(solver_in.encuentros[0].slots_permitidos.len(), 20);
        assert_eq!(solver_in.docentes_disponibilidad["Ali Santiago"].len(), 20);

        // Simular que ya existe una versión publicada
        conn.execute(
            "INSERT INTO horario_versiones (id, nombre, estado) VALUES ('ver_pub', 'Publicada 1', 'publicada')",
            [],
        )
        .unwrap();

        let out = SolverOutput {
            estado: "OPTIMAL".into(),
            gap: 0.0,
            tiempo_segundos: 0.25,
            celdas: vec![
                SolverCelda { encuentro: enc.id.clone(), dia: 1, hora: 1 },
                SolverCelda { encuentro: enc.id.clone(), dia: 1, hora: 2 },
                SolverCelda { encuentro: enc.id.clone(), dia: 2, hora: 1 },
                SolverCelda { encuentro: enc.id, dia: 2, hora: 2 },
            ],
            kpis: Some(SolverKpis {
                pct_bloques_2h: 1.0,
                huecos_grupo: 0.0,
                huecos_docente: 0.0,
                sueltas_evitables: 0,
                dias_vacios_grupos_completos: 0,
                bloques_divididos_por_dia: 0,
                total_horas: 4,
            }),
            violaciones_blandas: vec![],
            conflictos: vec![],
        };

        let ver = save_generated_version_db(&conn, &GenerarParams::default(), &solver_in, &out)
            .unwrap();
        assert_eq!(ver.estado, "borrador");
        assert_eq!(ver.total_celdas, 4);

        let versiones = list_versiones_db(&conn).unwrap();
        assert_eq!(versiones.len(), 2);
        assert!(versiones.iter().any(|v| v.id == "ver_pub" && v.estado == "publicada"));
        assert!(versiones.iter().any(|v| v.id == ver.id && v.estado == "borrador"));
        assert_eq!(get_celdas_version_db(&conn, &ver.id).unwrap().len(), 4);
    }
}
