param(
    [switch]$IncludeAndroid,
    [switch]$SkipTests,
    [string]$OutputDirectory = 'dist'
)

$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot

if (!$SkipTests) {
    & python -m unittest discover -s tests -v
    if ($LASTEXITCODE -ne 0) { throw "Unit tests failed with exit code $LASTEXITCODE." }
}

$versionInfo = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'version.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$version = [string]$versionInfo.version
$output = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputDirectory)
New-Item -ItemType Directory -Force -Path $output | Out-Null

& pwsh -File (Join-Path $PSScriptRoot 'build-desktop.ps1') -OutputDirectory $OutputDirectory
if ($LASTEXITCODE -ne 0) { throw "build-desktop.ps1 failed with exit code $LASTEXITCODE." }

& pwsh -File (Join-Path $PSScriptRoot 'build-installer.ps1') `
    -X64Directory (Join-Path $output "Scriptor-$version-Windows-x64") `
    -X86Directory (Join-Path $output "Scriptor-$version-Windows-x86") `
    -OutputDirectory $OutputDirectory
if ($LASTEXITCODE -ne 0) { throw "build-installer.ps1 failed with exit code $LASTEXITCODE." }

$androidSdk = @($env:ANDROID_HOME, $env:ANDROID_SDK_ROOT, (Join-Path $PSScriptRoot '.android-build/sdk')) |
    Where-Object { $_ -and (Test-Path -LiteralPath (Join-Path $_ 'platforms/android-35/android.jar') -PathType Leaf) } |
    Select-Object -First 1

if ($IncludeAndroid -or $androidSdk) {
    & pwsh -File (Join-Path $PSScriptRoot 'build-android.ps1') -OutputDirectory $OutputDirectory
    if ($LASTEXITCODE -ne 0) { throw "build-android.ps1 failed with exit code $LASTEXITCODE." }
} else {
    Write-Warning 'Android SDK 35 not found; skipping APK build. Pass -IncludeAndroid after configuring ANDROID_HOME.'
}

$releaseFiles = @(
    "Scriptor-Setup-$version.exe",
    "Scriptor-$version-Windows-x64.zip",
    "Scriptor-$version-Windows-x86.zip",
    "Scriptor-Android-$version.apk"
)

$checksumLines = foreach ($name in $releaseFiles) {
    $filePath = Join-Path $output $name
    if (Test-Path -LiteralPath $filePath -PathType Leaf) {
        $hash = (Get-FileHash -LiteralPath $filePath -Algorithm SHA256).Hash.ToLowerInvariant()
        "$hash  $name"
    }
}

$checksumPath = Join-Path $output 'SHA256SUMS.txt'
$checksumLines | Set-Content -LiteralPath $checksumPath -Encoding utf8NoBOM
Get-Content -LiteralPath $checksumPath
