$ErrorActionPreference = "Stop"

$RepoRoot = Split-Path -Parent $PSScriptRoot
$SolverDir = Join-Path $RepoRoot "solver"
$VenvPython = Join-Path $SolverDir ".venv\Scripts\python.exe"
$ResourcesSolverDir = Join-Path $RepoRoot "apps\desktop\src-tauri\resources\horarios-solver"

if (-not (Test-Path $VenvPython)) {
    throw "No se encontró $VenvPython. Crea primero el entorno virtual con Python 3.12 e instala solver/requirements.txt + pyinstaller."
}

Push-Location $SolverDir
try {
    Write-Host "Empaquetando solver/solver.py (+ importador + exportador) con PyInstaller..."
    & $VenvPython -m PyInstaller `
        --noconfirm `
        --clean `
        --onedir `
        --console `
        --name horarios-solver `
        --paths $SolverDir `
        --collect-all ortools `
        --collect-all numpy `
        --collect-all openpyxl `
        --hidden-import validacion `
        --hidden-import modelo `
        --hidden-import importador `
        --hidden-import exportador `
        solver.py

    $DistSolverDir = Join-Path $SolverDir "dist\horarios-solver"
    $ExePath = Join-Path $DistSolverDir "horarios-solver.exe"
    if (-not (Test-Path $ExePath)) {
        throw "No se generó el ejecutable esperado en $ExePath"
    }

    New-Item -ItemType Directory -Force -Path $ResourcesSolverDir | Out-Null
    Get-ChildItem -Path $ResourcesSolverDir -Force | Where-Object { $_.Name -ne ".gitkeep" } | Remove-Item -Recurse -Force
    Copy-Item -Path (Join-Path $DistSolverDir "*") -Destination $ResourcesSolverDir -Recurse -Force

    $ResourceExePath = Join-Path $ResourcesSolverDir "horarios-solver.exe"
    if (-not (Test-Path $ResourceExePath)) {
        throw "No se copió horarios-solver.exe hacia $ResourceExePath"
    }

    Write-Host "Verificando binario empaquetado (solver / --importador / --exportador)..."
    $psiSolver = New-Object System.Diagnostics.ProcessStartInfo
    $psiSolver.FileName = $ResourceExePath
    $psiSolver.RedirectStandardInput = $true
    $psiSolver.RedirectStandardOutput = $true
    $psiSolver.RedirectStandardError = $true
    $psiSolver.UseShellExecute = $false
    $pSolver = [System.Diagnostics.Process]::Start($psiSolver)
    $pSolver.StandardInput.Write("{}")
    $pSolver.StandardInput.Close()
    $outSolver = $pSolver.StandardOutput.ReadToEnd()
    $pSolver.WaitForExit()
    if (-not ($outSolver -match '"estado"')) {
        throw "Smoke test falló en modo solver: $outSolver"
    }

    $psiImp = New-Object System.Diagnostics.ProcessStartInfo
    $psiImp.FileName = $ResourceExePath
    $psiImp.Arguments = "--importador"
    $psiImp.RedirectStandardInput = $true
    $psiImp.RedirectStandardOutput = $true
    $psiImp.RedirectStandardError = $true
    $psiImp.UseShellExecute = $false
    $pImp = [System.Diagnostics.Process]::Start($psiImp)
    $pImp.StandardInput.Write('{"accion":"inspect","ruta":"__no_existe__.xlsx","tipo":"completo"}')
    $pImp.StandardInput.Close()
    $outImp = $pImp.StandardOutput.ReadToEnd()
    $pImp.WaitForExit()
    if (-not ($outImp -match '"ok"')) {
        throw "Smoke test falló en modo --importador: $outImp"
    }

    $psiExp = New-Object System.Diagnostics.ProcessStartInfo
    $psiExp.FileName = $ResourceExePath
    $psiExp.Arguments = "--exportador"
    $psiExp.RedirectStandardInput = $true
    $psiExp.RedirectStandardOutput = $true
    $psiExp.RedirectStandardError = $true
    $psiExp.UseShellExecute = $false
    $pExp = [System.Diagnostics.Process]::Start($psiExp)
    $pExp.StandardInput.Write('{"ruta":"","formato":"pdf","agrupacion":"grupo"}')
    $pExp.StandardInput.Close()
    $outExp = $pExp.StandardOutput.ReadToEnd()
    $pExp.WaitForExit()
    if (-not ($outExp -match '"ok"')) {
        throw "Smoke test falló en modo --exportador: $outExp"
    }

    Write-Host "Solver empaquetado y verificado correctamente en: $ResourceExePath"
}
finally {
    Pop-Location
}
