$ErrorActionPreference = "Stop"

$RepoRoot = Split-Path -Parent $PSScriptRoot
$Failures = New-Object System.Collections.Generic.List[string]

function Add-Failure {
    param([string]$Message)
    $script:Failures.Add($Message) | Out-Null
    Write-Host "[FAIL] $Message" -ForegroundColor Red
}

function Pass-Check {
    param([string]$Message)
    Write-Host "[OK]   $Message" -ForegroundColor Green
}

Write-Host "== Verificación 100% offline de Horarios =="

# 1. Frontend fuente (apps/desktop/src + index.html): sin URLs externas, CDNs ni llamadas HTTP/WebSocket
$FrontendFiles = @()
$IndexHtml = Join-Path $RepoRoot "apps\desktop\index.html"
if (Test-Path $IndexHtml) {
    $FrontendFiles += Get-Item $IndexHtml
}
$FrontendFiles += Get-ChildItem -Path (Join-Path $RepoRoot "apps\desktop\src") -Recurse -Include *.ts,*.tsx,*.css,*.html

$FrontendNetPattern = 'https?://|fonts\.googleapis|fonts\.gstatic|cdn\.jsdelivr|unpkg\.com|cdnjs\.|\bfetch\s*\(|XMLHttpRequest|new\s+WebSocket|new\s+EventSource|navigator\.sendBeacon'
$FrontendHits = $FrontendFiles | Select-String -Pattern $FrontendNetPattern
if ($FrontendHits) {
    foreach ($hit in $FrontendHits) {
        Add-Failure "Llamada/URL de red prohibida en frontend ($($hit.Path):$($hit.LineNumber)): $($hit.Line.Trim())"
    }
} else {
    Pass-Check "Frontend fuente sin URLs externas, CDNs ni llamadas de red."
}

# Verificar frontera estricta de @tauri-apps/api
$TauriApiHits = $FrontendFiles | Select-String -Pattern "@tauri-apps/api" | Where-Object {
    -not ($_.Path -replace '\\', '/').EndsWith("apps/desktop/src/lib/tauri.ts")
}
if ($TauriApiHits) {
    foreach ($hit in $TauriApiHits) {
        Add-Failure "Import directo de @tauri-apps/api fuera de lib/tauri.ts: $($hit.Path):$($hit.LineNumber)"
    }
} else {
    Pass-Check "Aislamiento Tauri respetado (@tauri-apps/api solo en apps/desktop/src/lib/tauri.ts)."
}

# 2. Bundle compilado (apps/desktop/dist): sin CDNs ni enlaces externos (excluyendo comentarios/SVG namespaces si los hubiera)
$DistDir = Join-Path $RepoRoot "apps\desktop\dist"
if (Test-Path $DistDir) {
    $DistFiles = Get-ChildItem -Path $DistDir -Recurse -Include *.html,*.js,*.css
    $DistCdnPattern = 'fonts\.googleapis|fonts\.gstatic|cdn\.jsdelivr|unpkg\.com|cdnjs\.|https?://[^\s"''`<>]*\.(css|js|woff2?|ttf|otf)'
    $DistHits = $DistFiles | Select-String -Pattern $DistCdnPattern
    if ($DistHits) {
        foreach ($hit in $DistHits) {
            Add-Failure "Recurso externo detectado en dist/ ($($hit.Path):$($hit.LineNumber)): $($hit.Line.Trim())"
        }
    } else {
        Pass-Check "Bundle compilado (apps/desktop/dist) limpio de CDNs y fuentes externas."
    }
} else {
    Write-Host "[WARN] apps/desktop/dist no existe todavía; ejecuta npm --prefix apps/desktop run build para auditar dist/." -ForegroundColor Yellow
}

# 3. Backend Rust (Cargo.toml + src): sin crates de red ni sockets/HTTP
$CargoToml = Join-Path $RepoRoot "apps\desktop\src-tauri\Cargo.toml"
$RustNetworkCrates = Select-String -Path $CargoToml -Pattern '\b(reqwest|ureq|hyper|surf|isahc|tokio-tungstenite|tauri-plugin-http|tauri-plugin-updater)\b'
if ($RustNetworkCrates) {
    Add-Failure "Cargo.toml incluye dependencias de red prohibidas: $($RustNetworkCrates.Line -join ', ')"
} else {
    Pass-Check "Cargo.toml sin dependencias de red."
}

$RustSrcFiles = Get-ChildItem -Path (Join-Path $RepoRoot "apps\desktop\src-tauri\src") -Recurse -Include *.rs
$RustNetHits = $RustSrcFiles | Select-String -Pattern 'TcpStream|TcpListener|UdpSocket|https?://'
if ($RustNetHits) {
    foreach ($hit in $RustNetHits) {
        Add-Failure "Referencia de red prohibida en Rust ($($hit.Path):$($hit.LineNumber)): $($hit.Line.Trim())"
    }
} else {
    Pass-Check "Código Rust sin sockets ni peticiones HTTP."
}

# 4. Solver / Importador / Exportador Python: sin librerías ni llamadas de red
$PyFiles = Get-ChildItem -Path (Join-Path $RepoRoot "solver") -Filter *.py
$ReqTxt = Join-Path $RepoRoot "solver\requirements.txt"
$PyNetHits = $PyFiles | Select-String -Pattern '^\s*(import|from)\s+(requests|urllib\.request|http\.client|httpx|aiohttp|socket|ftplib|smtplib)\b'
$ReqNetHits = if (Test-Path $ReqTxt) { Select-String -Path $ReqTxt -Pattern '\b(requests|httpx|aiohttp|urllib3)\b' } else { $null }
if ($PyNetHits -or $ReqNetHits) {
    Add-Failure "El módulo Python contiene imports/paquetes de red."
} else {
    Pass-Check "Solver/Importador/Exportador Python sin dependencias ni imports de red."
}

# 5. Configuración Tauri (CSP restrictiva, capacidades y WebView offline)
$TauriConfPath = Join-Path $RepoRoot "apps\desktop\src-tauri\tauri.conf.json"
$TauriConf = Get-Content -Raw -Path $TauriConfPath | ConvertFrom-Json
$Csp = [string]$TauriConf.app.security.csp
if (-not ($Csp -match "default-src 'self'" -and $Csp -match "connect-src 'self'")) {
    Add-Failure "La CSP de tauri.conf.json debe restringir default-src 'self' y connect-src 'self'. Actual: $Csp"
} else {
    Pass-Check "CSP offline estricta configurada en tauri.conf.json."
}

$WebviewMode = [string]$TauriConf.bundle.windows.webviewInstallMode.type
if ($WebviewMode -eq "downloadBootstrapper") {
    Add-Failure "webviewInstallMode no debe descargar bootstrapper por internet en un instalador offline."
} else {
    Pass-Check "Instalador Windows configurado sin descarga web de WebView2 ($WebviewMode)."
}

$CapFile = Join-Path $RepoRoot "apps\desktop\src-tauri\capabilities\default.json"
$CapHits = Select-String -Path $CapFile -Pattern 'https?://|http:default|shell:allow-open'
if ($CapHits) {
    Add-Failure "capabilities/default.json contiene permisos externos inesperados."
} else {
    Pass-Check "Capabilities Tauri sin permisos de red."
}

# 6. Persistencia SQLite en %APPDATA% (nunca dentro de Program Files para sobrevivir a actualizaciones .msi)
$DbMod = Join-Path $RepoRoot "apps\desktop\src-tauri\src\db\mod.rs"
$DbAppData = Select-String -Path $DbMod -Pattern 'APPDATA'
if (-not $DbAppData) {
    Add-Failure "db/mod.rs no usa %APPDATA%; actualizar el .msi podría perder datos."
} else {
    Pass-Check "SQLite almacenado en %APPDATA%\Horarios\horarios.db (sobrevive actualizaciones .msi)."
}

if ($Failures.Count -gt 0) {
    Write-Host "`nResultado: $($Failures.Count) problema(s) encontrado(s)." -ForegroundColor Red
    exit 1
}

Write-Host "`nVerificación offline completada: 0 peticiones externas, 0 CDNs." -ForegroundColor Green
exit 0
