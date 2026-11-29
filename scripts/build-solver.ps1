$ErrorActionPreference = "Stop"

$RepoRoot = Split-Path -Parent $PSScriptRoot
$SolverDir = Join-Path $RepoRoot "solver"
$VenvPython = Join-Path $SolverDir ".venv\Scripts\python.exe"

if (-not (Test-Path $VenvPython)) {
    throw "No se encontró $VenvPython. Crea primero el entorno virtual con Python 3.12 e instala solver/requirements.txt + pyinstaller."
}

Push-Location $SolverDir
try {
    Write-Host "Empaquetando solver/solver.py con PyInstaller..."
    & $VenvPython -m PyInstaller `
        --noconfirm `
        --clean `
        --onedir `
        --console `
        --name horarios-solver `
        --paths $SolverDir `
        --collect-all ortools `
        --collect-all numpy `
        --hidden-import validacion `
        --hidden-import modelo `
        solver.py

    $ExePath = Join-Path $SolverDir "dist\horarios-solver\horarios-solver.exe"
    if (-not (Test-Path $ExePath)) {
        throw "No se generó el ejecutable esperado en $ExePath"
    }
    Write-Host "Solver empaquetado correctamente en: $ExePath"
}
finally {
    Pop-Location
}
