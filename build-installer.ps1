param(
    [string]$X64Directory,
    [string]$X86Directory,
    [string]$OutputDirectory = 'dist',
    [string]$CompilerPath,
    [ValidatePattern('^[A-Fa-f0-9]{40}$')]
    [string]$SigningCertificateThumbprint,
    [ValidateSet('CurrentUser', 'LocalMachine')]
    [string]$SigningCertificateStore = 'CurrentUser',
    [string]$SignToolPath
)

$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$versionInfo = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'version.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$version = [string]$versionInfo.version
if (!$X64Directory) { $X64Directory = "dist/Scriptor-$version-Windows-x64" }
if (!$X86Directory) { $X86Directory = "dist/Scriptor-$version-Windows-x86" }
$x64 = (Resolve-Path -LiteralPath $X64Directory).Path
$x86 = (Resolve-Path -LiteralPath $X86Directory).Path
$output = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputDirectory)
foreach ($directory in @($x64, $x86)) {
    foreach ($file in @('Scriptor.exe', 'WebView2-SDK.txt')) {
        if (!(Test-Path -LiteralPath (Join-Path $directory $file) -PathType Leaf)) {
            throw "Missing application file: $directory/$file. Run build-desktop.ps1 first."
        }
    }
}

$toolsDir = Join-Path $PSScriptRoot '.offline-build/installer-tools'
if (!$CompilerPath) {
    $CompilerPath = @(
        (Join-Path $toolsDir 'inno/ISCC.exe'),
        (Get-Command ISCC.exe -ErrorAction SilentlyContinue).Source,
        (Join-Path ${env:ProgramFiles(x86)} 'Inno Setup 6/ISCC.exe')
    ) | Where-Object { $_ -and (Test-Path -LiteralPath $_ -PathType Leaf) } | Select-Object -First 1
}
if (!$CompilerPath) { throw 'Install Inno Setup 6 or supply its ISCC.exe path using -CompilerPath.' }
$compiler = (Resolve-Path -LiteralPath $CompilerPath).Path

$applications = [ordered]@{
    X64Exe = Join-Path $x64 'Scriptor.exe'
    X86Exe = Join-Path $x86 'Scriptor.exe'
}
$compilerOutput = $output
$signingOptions = @()
if ($SigningCertificateThumbprint) {
    $store = "Cert:\$SigningCertificateStore\My"
    $certificate = Get-ChildItem -LiteralPath $store -CodeSigningCert | Where-Object {
        $_.Thumbprint -eq $SigningCertificateThumbprint -and $_.HasPrivateKey -and
            $_.NotBefore -le (Get-Date) -and $_.NotAfter -gt (Get-Date)
    } | Select-Object -First 1
    if (!$certificate) {
        throw "No valid code-signing certificate with that thumbprint and a private key was found in $store."
    }

    if (!$SignToolPath) {
        $sdkDirs = @((Join-Path $toolsDir 'sdk-buildtools/bin'), (Join-Path ${env:ProgramFiles(x86)} 'Windows Kits/10/bin'))
        $sdkTool = foreach ($dir in $sdkDirs) {
            if (Test-Path -LiteralPath $dir) {
                Get-ChildItem -LiteralPath $dir -Directory | Sort-Object Name -Descending | ForEach-Object {
                    Join-Path $_.FullName 'x64/signtool.exe'
                }
            }
        }
        $SignToolPath = @((Get-Command signtool.exe -ErrorAction SilentlyContinue).Source) + @($sdkTool) |
            Where-Object { $_ -and (Test-Path -LiteralPath $_ -PathType Leaf) } | Select-Object -First 1
    }
    if (!$SignToolPath) { throw 'Install Microsoft SignTool or supply its path using -SignToolPath.' }
    $signTool = (Resolve-Path -LiteralPath $SignToolPath).Path

    $signingDirectory = Join-Path $toolsDir ('signing-' + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Force $signingDirectory | Out-Null
    $compilerOutput = $signingDirectory
    $signArguments = @('sign', '/s', 'My', '/sha1', $certificate.Thumbprint, '/fd', 'SHA256',
        '/tr', 'http://timestamp.digicert.com', '/td', 'SHA256')
    if ($SigningCertificateStore -eq 'LocalMachine') { $signArguments += '/sm' }
    foreach ($variant in @($applications.Keys)) {
        $signedApplication = Join-Path $signingDirectory "$variant.exe"
        Copy-Item -LiteralPath $applications[$variant] -Destination $signedApplication
        & $signTool @signArguments $signedApplication
        if ($LASTEXITCODE -ne 0) { throw "Could not sign $variant." }
        & $signTool verify /pa /tw /q $signedApplication
        if ($LASTEXITCODE -ne 0) { throw "Could not verify the signature and timestamp of $variant." }
        $applications[$variant] = $signedApplication
    }

    # Inno Setup expands $q to a quote and $f to the quoted path to sign.
    $signCommand = '$q' + $signTool.Replace('$', '$$') + '$q ' + ($signArguments -join ' ') + ' $f'
    $signingOptions = @('/DSignedRelease=1', "/DSigningDirectory=$signingDirectory", "/Sscriptor=$signCommand")
}

New-Item -ItemType Directory -Force $toolsDir, $output | Out-Null
$bootstrapper = Join-Path $toolsDir 'MicrosoftEdgeWebview2Setup.exe'
if (!(Test-Path -LiteralPath $bootstrapper -PathType Leaf)) {
    $partial = "$bootstrapper.download"
    & curl.exe --ssl-revoke-best-effort --fail --location --retry 2 --output $partial `
        'https://go.microsoft.com/fwlink/p/?LinkId=2124703'
    if ($LASTEXITCODE -ne 0) { throw 'Could not download the Microsoft WebView2 bootstrapper.' }
    Move-Item -LiteralPath $partial -Destination $bootstrapper
}
$signature = Get-AuthenticodeSignature -LiteralPath $bootstrapper
if ($signature.Status -ne 'Valid' -or
    $signature.SignerCertificate.GetNameInfo([Security.Cryptography.X509Certificates.X509NameType]::SimpleName, $false) -ne 'Microsoft Corporation') {
    throw 'Could not verify the Microsoft signature of the WebView2 bootstrapper.'
}

$arguments = @("/DAppVersion=$version", "/DWebViewLicense=$(Join-Path $x64 'WebView2-SDK.txt')",
    "/DBootstrapper=$bootstrapper", "/DOutputPath=$compilerOutput")
$arguments += foreach ($variant in $applications.GetEnumerator()) { "/D$($variant.Key)=$($variant.Value)" }
& $compiler @arguments @signingOptions (Join-Path $PSScriptRoot 'Scriptor.iss')
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
if ($SigningCertificateThumbprint) {
    $installerName = "Scriptor-Setup-$version.exe"
    $signedInstaller = Join-Path $compilerOutput $installerName
    & $signTool verify /pa /tw /q $signedInstaller
    if ($LASTEXITCODE -ne 0) { throw "Could not verify the signature and timestamp of $installerName." }
    Move-Item -LiteralPath $signedInstaller -Destination (Join-Path $output $installerName) -Force
}
