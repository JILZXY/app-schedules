#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod commands;
mod db;

use tauri::Manager;

fn main() {
    tauri::Builder::default()
        .setup(|app| {
            let state = db::init_db()?;
            eprintln!("SQLite inicializada en: {}", state.path.display());
            app.manage(state);
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error al iniciar la aplicación Horarios");
}
