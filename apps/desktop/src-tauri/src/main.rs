#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod commands;
mod db;
mod files;
mod solver_runner;

use tauri::Manager;

fn main() {
    tauri::Builder::default()
        .setup(|app| {
            let state = db::init_db()?;
            eprintln!("SQLite inicializada en: {}", state.path.display());
            app.manage(state);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::datos::list_grupos,
            commands::datos::create_grupo,
            commands::datos::update_grupo,
            commands::datos::delete_grupo,
            commands::datos::list_asignaturas,
            commands::datos::create_asignatura,
            commands::datos::update_asignatura,
            commands::datos::delete_asignatura,
            commands::datos::list_docentes,
            commands::datos::create_docente,
            commands::datos::update_docente,
            commands::datos::delete_docente,
            commands::datos::list_encuentros,
            commands::datos::create_encuentro,
            commands::datos::update_encuentro,
            commands::datos::delete_encuentro,
            commands::datos::bulk_delete,
            commands::datos::bulk_delete_count,
            commands::archivos::list_archivos,
            commands::archivos::archivar_cuatrimestre,
            commands::archivos::limpiar_activo_archivado,
            commands::archivos::get_archivo_detalle,
            commands::archivos::restaurar_archivo,
            commands::archivos::exportar_archivo,
            commands::datos::get_disponibilidad,
            commands::datos::save_disponibilidad,
            commands::datos::get_mascara_encuentro,
            files::pick_import_file,
            files::pick_save_template_file,
            files::pick_export_file,
            commands::importar::preview_importacion,
            commands::importar::ejecutar_importacion,
            commands::importar::generar_plantilla_importacion,
            commands::generar::generar_horario,
            commands::generar::list_versiones_horario,
            commands::generar::get_celdas_version,
            commands::horarios::get_horario_version,
            commands::horarios::delete_horario_version,
            commands::horarios::crear_borrador_vacio,
            commands::horarios::colocar_celda,
            commands::horarios::mover_celda,
            commands::horarios::quitar_celda,
            commands::horarios::set_bloqueo_celda,
            commands::horarios::publicar_version,
            commands::horarios::restaurar_version,
            commands::exportar::exportar_horario,
        ])
        .run(tauri::generate_context!())
        .expect("error al iniciar la aplicación upchronos");
}
