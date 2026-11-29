use std::path::PathBuf;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
pub const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// Localiza `horarios-solver.exe` empaquetado (instalación MSI o recursos locales).
pub fn locate_packed_solver_exe() -> Option<PathBuf> {
    let mut candidates = Vec::new();
    if let Ok(exe) = std::env::current_exe() {
        if let Some(parent) = exe.parent() {
            candidates.push(parent.to_path_buf());
        }
    }
    if let Ok(cwd) = std::env::current_dir() {
        candidates.push(cwd);
    }

    for start in &candidates {
        let direct = start.join("horarios-solver").join("horarios-solver.exe");
        if direct.is_file() {
            return Some(direct);
        }
        let res_direct = start
            .join("resources")
            .join("horarios-solver")
            .join("horarios-solver.exe");
        if res_direct.is_file() {
            return Some(res_direct);
        }
    }

    for start in &candidates {
        for ancestor in start.ancestors() {
            let res_dev = ancestor
                .join("apps")
                .join("desktop")
                .join("src-tauri")
                .join("resources")
                .join("horarios-solver")
                .join("horarios-solver.exe");
            if res_dev.is_file() {
                return Some(res_dev);
            }
            let dist_dev = ancestor
                .join("solver")
                .join("dist")
                .join("horarios-solver")
                .join("horarios-solver.exe");
            if dist_dev.is_file() {
                return Some(dist_dev);
            }
            let sidecar = ancestor.join("horarios-solver").join("horarios-solver.exe");
            if sidecar.is_file() {
                return Some(sidecar);
            }
        }
    }
    None
}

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

/// Construye un `Command` para ejecutar el binario empaquetado (preferido) o el script Python local.
pub fn build_python_tool_command(
    mode_flag: Option<&str>,
    script_name: &str,
) -> Result<std::process::Command, String> {
    let mut cmd = if let Some(packed_exe) = locate_packed_solver_exe() {
        let mut c = std::process::Command::new(packed_exe);
        if let Some(flag) = mode_flag {
            c.arg(flag);
        }
        c
    } else {
        let (python_exe, solver_dir) = resolve_solver_paths()?;
        let script_path = solver_dir.join(script_name);
        if !script_path.is_file() {
            return Err(format!(
                "No se encontró {} ni el binario empaquetado horarios-solver.exe.",
                script_path.display()
            ));
        }
        let mut c = std::process::Command::new(python_exe);
        c.arg(script_path);
        c
    };

    cmd.env("PYTHONUTF8", "1").env("PYTHONIOENCODING", "utf-8");
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);
    Ok(cmd)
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
