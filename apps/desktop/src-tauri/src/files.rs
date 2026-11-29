use std::path::PathBuf;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
pub const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// Localiza `(python_exe, solver_dir)` subiendo desde el directorio actual o el ejecutable.
pub fn resolve_solver_paths() -> Result<(PathBuf, PathBuf), String> {
    let mut candidates = Vec::new();
    if let Ok(cwd) = std::env::current_dir() {
        candidates.push(cwd);
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(parent) = exe.parent() {
            candidates.push(parent.to_path_buf());
        }
    }

    for start in candidates {
        for ancestor in start.ancestors() {
            let solver_dir = ancestor.join("solver");
            if solver_dir.join("importador.py").is_file() {
                let venv_python = solver_dir.join(".venv").join("Scripts").join("python.exe");
                let python_exe = if venv_python.is_file() {
                    venv_python
                } else {
                    PathBuf::from("python")
                };
                return Ok((python_exe, solver_dir));
            }
        }
    }

    Err("No se encontró la carpeta solver/importador.py en el proyecto.".to_string())
}

fn run_powershell_dialog(script: &str) -> Result<Option<String>, String> {
    let mut cmd = std::process::Command::new("powershell");
    cmd.args(["-NoProfile", "-STA", "-Command", script]);
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let output = cmd
        .output()
        .map_err(|e| format!("No se pudo abrir el diálogo de archivos de Windows: {e}"))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("Error en el diálogo de archivos: {stderr}"));
    }

    let path = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if path.is_empty() {
        Ok(None)
    } else {
        Ok(Some(path))
    }
}

#[tauri::command]
pub async fn pick_import_file() -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let script = r#"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Windows.Forms
$dlg = New-Object System.Windows.Forms.OpenFileDialog
$dlg.Title = 'Seleccionar archivo para importar'
$dlg.Filter = 'Excel y CSV (*.xlsx;*.csv;*.xls)|*.xlsx;*.csv;*.xls|Todos los archivos (*.*)|*.*'
$dlg.RestoreDirectory = $true
if ($dlg.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {
    [Console]::Out.Write($dlg.FileName)
}
"#;
        run_powershell_dialog(script)
    })
    .await
    .map_err(|e| format!("Error al esperar el selector de archivo: {e}"))?
}

fn open_save_dialog(title: &str, default_name: &str, formato: &str) -> Result<Option<String>, String> {
    let safe_name = default_name.replace('\'', "");
    let safe_title = title.replace('\'', "");
    let (ext, filter) = match formato.trim().to_ascii_lowercase().as_str() {
        "csv" => ("csv", "Archivo CSV (*.csv)|*.csv"),
        "pdf" => ("pdf", "Documento PDF (*.pdf)|*.pdf"),
        _ => ("xlsx", "Libro de Excel (*.xlsx)|*.xlsx"),
    };
    let script = format!(
        r#"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Windows.Forms
$dlg = New-Object System.Windows.Forms.SaveFileDialog
$dlg.Title = '{safe_title}'
$dlg.Filter = '{filter}'
$dlg.DefaultExt = '{ext}'
$dlg.FileName = '{safe_name}'
$dlg.RestoreDirectory = $true
if ($dlg.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {{
    [Console]::Out.Write($dlg.FileName)
}}
"#
    );
    run_powershell_dialog(&script)
}

#[tauri::command]
pub async fn pick_save_template_file(
    default_name: String,
    formato: String,
) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        open_save_dialog("Guardar plantilla de importación", &default_name, &formato)
    })
    .await
    .map_err(|e| format!("Error al esperar el diálogo de guardado: {e}"))?
}

#[tauri::command]
pub async fn pick_export_file(
    default_name: String,
    formato: String,
) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        open_save_dialog("Guardar horario exportado", &default_name, &formato)
    })
    .await
    .map_err(|e| format!("Error al esperar el diálogo de exportación: {e}"))?
}
