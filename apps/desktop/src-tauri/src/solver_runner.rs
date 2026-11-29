use std::io::{Read, Write};
use std::process::Stdio;
use std::time::{Duration, Instant};

use crate::files::build_python_tool_command;

/// Ejecuta el solver local pasando `input_json` por stdin y leyendo stdout bajo timeout.
/// No interpreta el modelo matemático; solo transporta JSON y controla el proceso.
pub fn run_solver_process(
    input_json: &str,
    timeout_seconds: u64,
) -> Result<(i32, String), String> {
    let mut cmd = build_python_tool_command(None, "solver.py")?;
    cmd.stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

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
