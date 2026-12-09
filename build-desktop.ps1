param(
    [string]$OutputDirectory = 'dist'
)

$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
Add-Type -AssemblyName System.IO.Compression.FileSystem

$versionInfo = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'version.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$version = [string]$versionInfo.version
$sdkVersion = '1.0.3856.49'
$sdkHash = 'BC0F76EB911B569838DC4AA8F8D325269B966BEDB592863D26211AEF3A099F1A'
$cache = Join-Path $PSScriptRoot '.desktop-build'
$sdkPackage = Join-Path $cache "WebView2.$sdkVersion.nupkg"
$output = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputDirectory)
New-Item -ItemType Directory -Path $cache, $output -Force | Out-Null

if (!(Test-Path -LiteralPath $sdkPackage -PathType Leaf)) {
    $url = "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$sdkVersion/microsoft.web.webview2.$sdkVersion.nupkg"
    $download = "$sdkPackage.download"
    & curl.exe --fail --location --retry 2 --output $download $url
    if ($LASTEXITCODE -ne 0 -or (Get-FileHash -LiteralPath $download).Hash -ne $sdkHash) {
        throw 'Could not verify the Microsoft WebView2 SDK download.'
    }
    Move-Item -LiteralPath $download -Destination $sdkPackage
}
if ((Get-FileHash -LiteralPath $sdkPackage).Hash -ne $sdkHash) {
    throw "The cached Microsoft WebView2 SDK has an unexpected hash: $sdkPackage"
}

$framework = Join-Path $env:WINDIR 'Microsoft.NET/Framework/v4.0.30319'
$csc = Join-Path $framework 'csc.exe'
$stage = Join-Path $cache ('windows-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Path $stage | Out-Null

$versionCs = Join-Path $stage 'AssemblyVersion.cs'
@"
using System.Reflection;

[assembly: AssemblyVersion("$version.0")]
[assembly: AssemblyFileVersion("$version.0")]
"@ | Set-Content -LiteralPath $versionCs -Encoding utf8NoBOM

$manifest = Join-Path $stage 'Scriptor.manifest'
$manifestText = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'windows\Scriptor.manifest') -Raw -Encoding UTF8
$manifestText = [regex]::Replace($manifestText,
    '(<assemblyIdentity\b[^>]*name="CyberGamepire\.Scriptor"[^>]*\bversion=")[^"]*(")',
    ('${1}' + "$version.0" + '${2}'))
$manifestText | Set-Content -LiteralPath $manifest -Encoding utf8NoBOM

$sdkLibraries = @('Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.WinForms.dll')
$webFiles = [ordered]@{
    'index.html' = 'index.html'
    'favicon.ico' = 'assets/scriptor.ico'
    'style.css' = 'style.css'
    'app.js' = 'app.js'
    'i18n.js' = 'i18n.js'
    'notebook.js' = 'notebook.js'
    'photo-worker.js' = 'photo-worker.js'
    'photo.js' = 'photo.js'
    'printing.js' = 'printing.js'
    'profiles.js' = 'profiles.js'
    'vendor/bidi-js/bidi.min.js' = 'vendor/bidi-js/bidi.min.js'
    'hyphenation/hyph-ru.tex' = 'hyphenation/hyph-ru.tex'
}
$package = [IO.Compression.ZipFile]::OpenRead($sdkPackage)
try {
    foreach ($library in $sdkLibraries) {
        [IO.Compression.ZipFileExtensions]::ExtractToFile($package.GetEntry("lib/net462/$library"),
            (Join-Path $stage $library))
    }
    $sdkLicense = Join-Path $stage 'WebView2-SDK.txt'
    [IO.Compression.ZipFileExtensions]::ExtractToFile($package.GetEntry('LICENSE.txt'), $sdkLicense)
    foreach ($platform in @('x64', 'x86')) {
        $release = Join-Path $output "Scriptor-$version-Windows-$platform"
        New-Item -ItemType Directory -Path $release -Force | Out-Null
        $native = Join-Path $stage "WebView2Loader-$platform.dll"
        [IO.Compression.ZipFileExtensions]::ExtractToFile(
            $package.GetEntry("runtimes/win-$platform/native/WebView2Loader.dll"), $native)

        $payloadPath = Join-Path $stage "payload-$platform.zip"
        $payload = [IO.Compression.ZipFile]::Open($payloadPath, [IO.Compression.ZipArchiveMode]::Create)
        try {
            foreach ($asset in $webFiles.GetEnumerator()) {
                [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($payload,
                    (Join-Path $PSScriptRoot $asset.Value), "web/$($asset.Key)") | Out-Null
            }
            $locale = $payload.CreateEntry('web/locale-packs.js')
            $writer = [IO.StreamWriter]::new($locale.Open())
            try { $writer.Write('const expandedLocales = ' + [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'locale-packs.json')) + ';') }
            finally { $writer.Dispose() }

            foreach ($library in $sdkLibraries) {
                [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($payload,
                    (Join-Path $stage $library), "sdk/$library") | Out-Null
            }
            [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($payload, $native, 'sdk/WebView2Loader.dll') | Out-Null
        }
        finally { $payload.Dispose() }

        $exe = Join-Path $release 'Scriptor.exe'
        $references = @('System.IO.Compression.dll', 'System.Drawing.dll', 'System.Windows.Forms.dll') +
            @($sdkLibraries | ForEach-Object { Join-Path $stage $_ })
        $referenceArgs = $references | ForEach-Object { "/reference:$_" }
        & $csc /nologo /warnaserror /optimize+ /target:winexe "/platform:$platform" "/out:$exe" `
            "/resource:$payloadPath,Scriptor.Payload" "/win32icon:assets\scriptor.ico" `
            "/win32manifest:$manifest" @referenceArgs 'windows\Scriptor.cs' $versionCs
        if ($LASTEXITCODE -ne 0) { throw "Could not build Scriptor ($platform)." }

        Copy-Item -LiteralPath 'LICENSE' -Destination (Join-Path $release 'LICENSE.txt')
        Copy-Item -LiteralPath 'THIRD-PARTY-NOTICES.md', $sdkLicense -Destination $release
        foreach ($notice in @('vendor/bidi-js/LICENSE.txt', 'hyphenation/hyph-ru.tex', 'hyphenation/LPPL-1.3c.txt')) {
            $target = Join-Path $release $notice
            New-Item -ItemType Directory -Path (Split-Path -Parent $target) -Force | Out-Null
            Copy-Item -LiteralPath $notice -Destination $target
        }
        $archive = "$release.zip"
        Compress-Archive -Path (Join-Path $release '*') -DestinationPath $archive -CompressionLevel Optimal -Force
        Get-Item -LiteralPath $exe, $archive | Select-Object FullName, Length
    }
}
finally { $package.Dispose() }

