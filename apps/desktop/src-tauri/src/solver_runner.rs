use std::io::{Read, Write};
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
use crate::files::CREATE_NO_WINDOW;
use crate::files::resolve_solver_paths;

enum SolverExecutable {
    PackedExe(PathBuf),
    PythonScript { python: PathBuf, script: PathBuf },
}

fn locate_solver_executable() -> Result<SolverExecutable, String> {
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
            let packed = ancestor
                .join("solver")
                .join("dist")
                .join("horarios-solver")
                .join("horarios-solver.exe");
            if packed.is_file() {
                return Ok(SolverExecutable::PackedExe(packed));
            }
            let sidecar_packed = ancestor.join("horarios-solver").join("horarios-solver.exe");
            if sidecar_packed.is_file() {
                return Ok(SolverExecutable::PackedExe(sidecar_packed));
            }
        }
    }

    let (python, solver_dir) = resolve_solver_paths()?;
    let script = solver_dir.join("solver.py");
    if script.is_file() {
        return Ok(SolverExecutable::PythonScript { python, script });
    }

    Err("No se encontró ni el binario horarios-solver.exe ni solver/solver.py.".to_string())
}

/// Ejecuta el solver local pasando `input_json` por stdin y leyendo stdout bajo timeout.
/// No interpreta el modelo matemático; solo transporta JSON y controla el proceso.
pub fn run_solver_process(
    input_json: &str,
    timeout_seconds: u64,
) -> Result<(i32, String), String> {
    let exec = locate_solver_executable()?;

    let mut cmd = match &exec {
        SolverExecutable::PackedExe(exe_path) => Command::new(exe_path),
        SolverExecutable::PythonScript { python, script } => {
            let mut c = Command::new(python);
            c.arg(script);
            c
        }
    };

    cmd.env("PYTHONUTF8", "1")
        .env("PYTHONIOENCODING", "utf-8")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("No se pudo iniciar el proceso del solver: {e}"))?;

    let payload = input_json.as_bytes().to_vec();
    let mut stdin = child
        .stdin
        .take()
        .ok_or_else(|| "No se pudo abrir stdin del solver.".to_string())?;
    let stdin_handle = std::thread::spawn(move || {
        let _ = stdin.write_all(&payload);
        let _ = stdin.flush();
    });

    let mut stdout = child
        .stdout
        .take()
        .ok_or_else(|| "No se pudo abrir stdout del solver.".to_string())?;
    let stdout_handle = std::thread::spawn(move || {
        let mut buf = Vec::new();
        let _ = stdout.read_to_end(&mut buf);
        buf
    });

    let mut stderr = child
        .stderr
        .take()
        .ok_or_else(|| "No se pudo abrir stderr del solver.".to_string())?;
    let stderr_handle = std::thread::spawn(move || {
        let mut buf = Vec::new();
        let _ = stderr.read_to_end(&mut buf);
        buf
    });

    let deadline = Instant::now() + Duration::from_secs(timeout_seconds.max(10));
    let exit_status = loop {
        match child.try_wait() {
            Ok(Some(status)) => break status,
            Ok(None) => {
                if Instant::now() >= deadline {
                    let _ = child.kill();
                    let _ = child.wait();
                    let _ = stdin_handle.join();
                    let _ = stdout_handle.join();
                    let _ = stderr_handle.join();
                    return Err(format!(
                        "El solver excedió el tiempo límite de {timeout_seconds} s y fue detenido."
                    ));
                }
                std::thread::sleep(Duration::from_millis(100));
            }
            Err(e) => {
                let _ = child.kill();
                return Err(format!("Error al esperar la ejecución del solver: {e}"));
            }
        }
    };

    let _ = stdin_handle.join();
    let stdout_bytes = stdout_handle.join().unwrap_or_default();
    let stderr_bytes = stderr_handle.join().unwrap_or_default();

    let exit_code = exit_status.code().unwrap_or(1);
    let stdout_str = String::from_utf8(stdout_bytes)
        .map_err(|e| format!("Salida UTF-8 inválida del solver: {e}"))?;

    if stdout_str.trim().is_empty() {
        let stderr_str = String::from_utf8_lossy(&stderr_bytes);
        return Err(format!(
            "El solver terminó sin salida (código {exit_code}): {stderr_str}"
        ));
    }

    Ok((exit_code, stdout_str))
}
