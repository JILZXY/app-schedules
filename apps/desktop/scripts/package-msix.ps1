[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [ValidatePattern('^[A-Za-z0-9.]+$')]
    [string] $PackageName,

    [Parameter(Mandatory = $true)]
    [ValidatePattern('^CN=.+')]
    [string] $Publisher,

    [Parameter(Mandatory = $true)]
    [ValidateNotNullOrEmpty()]
    [string] $PublisherDisplayName
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$env:WINAPP_CLI_TELEMETRY_OPTOUT = '1'

function Invoke-CheckedCommand {
    param(
        [Parameter(Mandatory = $true)][string] $FilePath,
        [Parameter(Mandatory = $true)][string[]] $Arguments
    )

    & $FilePath @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "El comando '$FilePath' terminó con código $LASTEXITCODE."
    }
}

$desktopDir = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$tauriDir = Join-Path $desktopDir 'src-tauri'
$tauriConfigPath = Join-Path $tauriDir 'tauri.conf.json'
$packageJsonPath = Join-Path $desktopDir 'package.json'
$iconPath = Join-Path $tauriDir 'icons/icon.png'
$solverSource = Join-Path $tauriDir 'resources/horarios-solver'

$tauriConfig = Get-Content -LiteralPath $tauriConfigPath -Raw | ConvertFrom-Json
$desktopPackage = Get-Content -LiteralPath $packageJsonPath -Raw | ConvertFrom-Json
$versionParts = @($desktopPackage.version -split '\.')
if ($versionParts.Count -gt 4) {
    throw "La versión '$($desktopPackage.version)' no se puede convertir a la versión MSIX de cuatro partes."
}
while ($versionParts.Count -lt 4) {
    $versionParts += '0'
}
$packageVersion = $versionParts -join '.'

$executablePath = Join-Path $tauriDir "target/release/$($tauriConfig.mainBinaryName).exe"
if (-not (Test-Path -LiteralPath $iconPath -PathType Leaf)) {
    throw "No se encontró el icono de upchronos: $iconPath"
}
if (-not (Test-Path -LiteralPath $solverSource -PathType Container)) {
    throw "No se encontró el solver empaquetado: $solverSource"
}
if (-not (Get-Command winapp -ErrorAction SilentlyContinue)) {
    throw 'Falta Windows App Development CLI. Instálala con: winget install Microsoft.WinAppCLI --source winget'
}

$cargoBin = Join-Path $env:USERPROFILE '.cargo/bin'
if (Test-Path -LiteralPath $cargoBin -PathType Container) {
    $env:PATH = "$cargoBin;$env:PATH"
}

Push-Location $desktopDir
try {
    Invoke-CheckedCommand -FilePath 'npm' -Arguments @('run', 'tauri', '--', 'build', '--no-bundle')
}
finally {
    Pop-Location
}

if (-not (Test-Path -LiteralPath $executablePath -PathType Leaf)) {
    throw "Tauri no produjo el ejecutable esperado: $executablePath"
}

$targetRoot = [IO.Path]::GetFullPath((Join-Path $tauriDir 'target'))
$layoutDir = [IO.Path]::GetFullPath((Join-Path $targetRoot 'msix-layout'))
$targetPrefix = $targetRoot.TrimEnd([IO.Path]::DirectorySeparatorChar) + [IO.Path]::DirectorySeparatorChar
if (-not $layoutDir.StartsWith($targetPrefix, [StringComparison]::OrdinalIgnoreCase)) {
    throw "La carpeta de preparación quedó fuera de target: $layoutDir"
}
if (Test-Path -LiteralPath $layoutDir) {
    Remove-Item -LiteralPath $layoutDir -Recurse -Force
}
New-Item -ItemType Directory -Path $layoutDir | Out-Null
Copy-Item -LiteralPath $executablePath -Destination $layoutDir
Copy-Item -LiteralPath $solverSource -Destination (Join-Path $layoutDir 'horarios-solver') -Recurse

Push-Location $layoutDir
try {
    Invoke-CheckedCommand -FilePath 'winapp' -Arguments @(
        'manifest', 'generate', '.',
        '--package-name', $PackageName,
        '--publisher-name', $Publisher,
        '--version', $packageVersion,
        '--description', 'Planeación académica con upchronos.',
        '--entrypoint', "$($tauriConfig.mainBinaryName).exe",
        '--logo-path', $iconPath,
        '--if-exists', 'overwrite'
    )
}
finally {
    Pop-Location
}

$manifestPath = Join-Path $layoutDir 'Package.appxmanifest'
$manifest = New-Object System.Xml.XmlDocument
$manifest.PreserveWhitespace = $true
$manifest.Load($manifestPath)
$namespaces = New-Object System.Xml.XmlNamespaceManager($manifest.NameTable)
$namespaces.AddNamespace('appx', 'http://schemas.microsoft.com/appx/manifest/foundation/windows10')
$namespaces.AddNamespace('uap', 'http://schemas.microsoft.com/appx/manifest/uap/windows10')

$identity = $manifest.SelectSingleNode('/appx:Package/appx:Identity', $namespaces)
$identity.SetAttribute('Name', $PackageName)
$identity.SetAttribute('Publisher', $Publisher)
$identity.SetAttribute('Version', $packageVersion)

$manifest.SelectSingleNode('/appx:Package/appx:Properties/appx:DisplayName', $namespaces).InnerText = 'upchronos'
$manifest.SelectSingleNode('/appx:Package/appx:Properties/appx:PublisherDisplayName', $namespaces).InnerText = $PublisherDisplayName
$visualElements = $manifest.SelectSingleNode('/appx:Package/appx:Applications/appx:Application/uap:VisualElements', $namespaces)
$visualElements.SetAttribute('DisplayName', 'upchronos')
$visualElements.SetAttribute('Description', 'Planeación académica con upchronos.')
$manifest.SelectSingleNode('/appx:Package/appx:Resources/appx:Resource', $namespaces).SetAttribute('Language', 'es-MX')
$manifest.Save($manifestPath)

$outputDir = Join-Path $tauriDir "target/release/bundle/msix"
New-Item -ItemType Directory -Path $outputDir -Force | Out-Null
$outputPath = Join-Path $outputDir "$PackageName`_$packageVersion`_x64.msix"
Invoke-CheckedCommand -FilePath 'winapp' -Arguments @(
    'package', $layoutDir,
    '--no-sign',
    '--output', $outputPath
)

Write-Host "Paquete MSIX listo para Partner Center: $outputPath"
Write-Host 'El paquete queda sin firmar para que Microsoft lo firme después de aprobarlo.'
