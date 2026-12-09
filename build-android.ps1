param(
    [string]$SdkRoot,
    [string]$OutputDirectory = 'dist',
    [string]$KeystorePath = $env:SCRIPTOR_ANDROID_KEYSTORE,
    [string]$KeyAlias = $env:SCRIPTOR_ANDROID_KEY_ALIAS,
    [string]$KeystorePassword = $env:SCRIPTOR_ANDROID_KEYSTORE_PASS,
    [string]$KeyPassword = $env:SCRIPTOR_ANDROID_KEY_PASS
)

$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$versionInfo = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'version.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$version = [string]$versionInfo.version
$versionCode = [int]$versionInfo.androidVersionCode
if (!$SdkRoot) {
    $SdkRoot = @($env:ANDROID_HOME, $env:ANDROID_SDK_ROOT,
        (Join-Path $PSScriptRoot '.android-build/sdk')) | Where-Object { $_ } | Select-Object -First 1
}
$buildTools = Join-Path $SdkRoot 'build-tools/35.0.0'
$androidJar = Join-Path $SdkRoot 'platforms/android-35/android.jar'
$jdk = if ($env:JAVA_HOME) { Join-Path $env:JAVA_HOME 'bin' } else { Split-Path -Parent (Get-Command javac.exe).Source }
foreach ($file in @($androidJar, (Join-Path $buildTools 'aapt2.exe'), (Join-Path $buildTools 'd8.bat'),
        (Join-Path $buildTools 'zipalign.exe'), (Join-Path $buildTools 'apksigner.bat'))) {
    if (!(Test-Path -LiteralPath $file -PathType Leaf)) { throw "Android SDK file missing: $file" }
}

function Invoke-Tool([string]$Command, [string[]]$ToolArguments) {
    & $Command @ToolArguments
    if ($LASTEXITCODE -ne 0) { throw "$Command returned exit code $LASTEXITCODE." }
}

$work = Join-Path $PSScriptRoot '.android-build'
$stage = Join-Path $work ('package-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
$assets = Join-Path $stage 'assets'
$resources = Join-Path $stage 'res'
$generated = Join-Path $stage 'generated'
$classes = Join-Path $stage 'classes'
$dex = Join-Path $stage 'dex'
New-Item -ItemType Directory -Force $stage, $assets, $generated, $classes, $dex, $OutputDirectory | Out-Null
Copy-Item -LiteralPath 'android/res' -Destination $resources -Recurse

foreach ($file in @('app.js', 'i18n.js', 'notebook.js', 'photo-worker.js', 'photo.js', 'printing.js', 'profiles.js', 'style.css',
        'vendor/bidi-js/bidi.min.js', 'vendor/bidi-js/LICENSE.txt', 'hyphenation/hyph-ru.tex',
        'hyphenation/LPPL-1.3c.txt', 'LICENSE', 'THIRD-PARTY-NOTICES.md')) {
    $target = Join-Path $assets $file
    New-Item -ItemType Directory -Force (Split-Path -Parent $target) | Out-Null
    Copy-Item -LiteralPath $file -Destination $target
}
Copy-Item -LiteralPath 'android/assets/android.js', 'android/assets/android.css' -Destination $assets
Copy-Item -LiteralPath 'assets/scriptor.ico' -Destination (Join-Path $assets 'favicon.ico')
$html = (Get-Content -LiteralPath 'index.html' -Encoding UTF8 -Raw).Replace('<script src="/locale-packs.js" defer></script>',
    '<link rel="stylesheet" href="/android.css">' + "`n" + '<script src="/android.js" defer></script>' + "`n" +
    '<script src="/locale-packs.js" defer></script>')
$html | Set-Content -LiteralPath (Join-Path $assets 'index.html') -Encoding utf8NoBOM
('const expandedLocales = ' + (Get-Content -LiteralPath 'locale-packs.json' -Encoding UTF8 -Raw) + ';') |
    Set-Content -LiteralPath (Join-Path $assets 'locale-packs.js') -Encoding utf8NoBOM

# Reuse the PNG already stored in the Windows icon without packaging the large source image.
$ico = [IO.File]::ReadAllBytes((Join-Path $PSScriptRoot 'assets/scriptor.ico'))
$iconDir = Join-Path $resources 'drawable-nodpi'
New-Item -ItemType Directory -Path $iconDir -Force | Out-Null
$iconPath = Join-Path $iconDir 'scriptor_icon.png'
for ($entry = 0; $entry -lt [BitConverter]::ToUInt16($ico, 4); $entry++) {
    $record = 6 + $entry * 16
    $size = [BitConverter]::ToUInt32($ico, $record + 8)
    $offset = [BitConverter]::ToUInt32($ico, $record + 12)
    if ($ico[$record] -eq 0 -and [BitConverter]::ToUInt32($ico, $offset) -eq 0x474E5089) {
        [IO.File]::WriteAllBytes($iconPath, $ico[$offset..($offset + $size - 1)])
        break
    }
}
if (!(Test-Path -LiteralPath $iconPath)) { throw 'No 256-pixel PNG in the existing Scriptor icon.' }

$compiledResources = Join-Path $stage 'resources.zip'
$unsigned = Join-Path $stage 'unsigned.apk'
$aligned = Join-Path $stage 'aligned.apk'
$classJar = Join-Path $stage 'classes.jar'
$manifest = Join-Path $stage 'AndroidManifest.xml'
[xml]$manifestXml = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'android/AndroidManifest.xml') -Raw -Encoding UTF8
$androidNs = 'http://schemas.android.com/apk/res/android'
$manifestXml.manifest.SetAttribute('versionCode', $androidNs, [string]$versionCode)
$manifestXml.manifest.SetAttribute('versionName', $androidNs, $version)
$manifestXml.Save($manifest)
Invoke-Tool (Join-Path $buildTools 'aapt2.exe') @('compile', '--dir', $resources, '-o', $compiledResources)
Invoke-Tool (Join-Path $buildTools 'aapt2.exe') @('link', '-I', $androidJar, '--manifest', $manifest, '-A', $assets,
    '--java', $generated, '-o', $unsigned, $compiledResources)
$javaFiles = @(Get-ChildItem -LiteralPath 'android/src', $generated -Recurse -File -Filter '*.java' |
    Select-Object -ExpandProperty FullName)
Invoke-Tool (Join-Path $jdk 'javac.exe') (@('--release', '8', '-encoding', 'UTF-8', '-cp', $androidJar, '-d', $classes) + $javaFiles)
Invoke-Tool (Join-Path $jdk 'jar.exe') @('cf', $classJar, '-C', $classes, '.')
Invoke-Tool (Join-Path $buildTools 'd8.bat') @('--release', '--min-api', '26', '--lib', $androidJar,
    '--output', $dex, $classJar)
Invoke-Tool 'python' @('-c', 'import sys, zipfile; z = zipfile.ZipFile(sys.argv[1], "a", zipfile.ZIP_DEFLATED); z.write(sys.argv[2], "classes.dex"); z.close()',
    $unsigned, (Join-Path $dex 'classes.dex'))
Invoke-Tool (Join-Path $buildTools 'zipalign.exe') @('-f', '4', $unsigned, $aligned)

$apk = Join-Path $OutputDirectory "Scriptor-Android-$version.apk"
if ($KeystorePath) {
    if (!(Test-Path -LiteralPath $KeystorePath -PathType Leaf)) {
        throw "Android keystore file not found: $KeystorePath"
    }
    if (!$KeyAlias) { throw 'Specify -KeyAlias (or SCRIPTOR_ANDROID_KEY_ALIAS) when using -KeystorePath.' }
    if (!$KeystorePassword) { throw 'Specify -KeystorePassword (or SCRIPTOR_ANDROID_KEYSTORE_PASS) when using -KeystorePath.' }
    $signArgs = @('sign', '--ks', (Resolve-Path -LiteralPath $KeystorePath).Path,
        '--ks-key-alias', $KeyAlias, '--ks-pass', "pass:$KeystorePassword")
    if ($KeyPassword) { $signArgs += @('--key-pass', "pass:$KeyPassword") }
    $signArgs += @('--v4-signing-enabled', 'false', '--out', $apk, $aligned)
    Invoke-Tool (Join-Path $buildTools 'apksigner.bat') $signArgs
} else {
    Write-Warning 'Signing APK with local debug keystore. Pass -KeystorePath/-KeyAlias/-KeystorePassword for release builds.'
    $keystore = Join-Path $work 'scriptor-debug.p12'
    if (!(Test-Path -LiteralPath $keystore)) {
        Invoke-Tool (Join-Path $jdk 'keytool.exe') @('-genkeypair', '-keystore', $keystore, '-storetype', 'PKCS12', '-alias', 'androiddebugkey',
            '-keyalg', 'RSA', '-keysize', '2048', '-validity', '10000', '-dname', 'CN=Android Debug,O=Android,C=US',
            '-storepass', 'android')
    }
    Invoke-Tool (Join-Path $buildTools 'apksigner.bat') @('sign', '--ks', $keystore, '--ks-key-alias', 'androiddebugkey',
        '--ks-pass', 'pass:android', '--v4-signing-enabled', 'false', '--out', $apk, $aligned)
}
Invoke-Tool (Join-Path $buildTools 'apksigner.bat') @('verify', '--verbose', $apk)
Get-Item -LiteralPath $apk | Select-Object FullName,Length
