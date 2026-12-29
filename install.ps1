[CmdletBinding()]
param(
    [ValidateSet('Vencord','Equicord','BetterDiscord')][string]$Target = 'Vencord',
    [string]$SourcePath,
    [switch]$BuildOnly,
    [switch]$Gui,
    [switch]$Latest
)
$ErrorActionPreference = 'Stop'
if ($Target -ne 'Vencord' -or $SourcePath) {
    if ($BuildOnly) { throw 'BuildOnly is for automatic Vencord builds.' }
    & "$PSScriptRoot\install-legacy.ps1" -Target $Target -SourcePath $SourcePath
    exit $LASTEXITCODE
}
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$ProgressPreference = 'SilentlyContinue'
$base = Join-Path $env:LOCALAPPDATA 'DiscordLyrics'
$build = Join-Path $env:TEMP ("build-" + [guid]::NewGuid().ToString('N'))
$source = Join-Path $build 'Vencord'
New-Item -ItemType Directory -Path $source -Force | Out-Null
function Get-Archive([string]$Url,[string]$File) {
    Invoke-WebRequest -UseBasicParsing -Uri $Url -OutFile $File
}
function Expand-Source([string]$File,[string]$Dest) {
    & tar.exe -xf $File -C $Dest --strip-components 1
    if ($LASTEXITCODE) { throw "Cannot unpack $File" }
}
Write-Host '[1/4] Checking Node.js and Vencord...'
if (!(Get-Command node.exe -ErrorAction SilentlyContinue) -or !(Get-Command npm.cmd -ErrorAction SilentlyContinue) -or [int](& node.exe -p 'parseInt(process.versions.node)') -lt 24) {
    $arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') {'arm64'} else {'x64'}
    $nodeUrl = 'https://nodejs.org/dist/latest-v24.x'
    $checks = (Invoke-WebRequest -UseBasicParsing "$nodeUrl/SHASUMS256.txt").Content
    if ($checks -is [byte[]]) { $checks = [Text.Encoding]::UTF8.GetString($checks) }
    if ($checks -notmatch "(?m)^([a-f0-9]{64})\s+(node-v24\.\d+\.\d+-win-$arch\.zip)\s*$") { throw 'Node.js checksum unavailable' }
    $expected = $Matches[1]
    $nodeFile = $Matches[2]
    $nodeDir = Join-Path $base $nodeFile.Replace('.zip','')
    New-Item -ItemType Directory -Force -Path $nodeDir | Out-Null
    if (!(Test-Path -LiteralPath "$nodeDir\npm.cmd")) {
        Get-Archive "$nodeUrl/$nodeFile" "$build\node.zip"
        if ((Get-FileHash "$build\node.zip").Hash -ne $expected) { throw 'Node.js checksum mismatch' }
        Expand-Source "$build\node.zip" $nodeDir
    }
    $env:Path = "$nodeDir;$env:Path"
}
$sha = (Invoke-RestMethod 'https://api.github.com/repos/Vendicated/Vencord/commits/HEAD').sha
if ($sha -notmatch '^[a-f0-9]{40}$') { throw 'Invalid Vencord revision' }
Write-Host "[2/4] Downloading Vencord $sha"
Get-Archive "https://codeload.github.com/Vendicated/Vencord/zip/$sha" "$build\source.zip"
Expand-Source "$build\source.zip" $source
$env:VENCORD_HASH = $sha.Substring(0,8)
$env:VENCORD_REMOTE = 'Vendicated/Vencord'
$pkg = Get-Content "$source\package.json" -Raw | ConvertFrom-Json
if ($pkg.packageManager -notmatch '^pnpm@\d+\.\d+\.\d+(\+sha[0-9]+\.[a-f0-9]+)?$') { throw 'Unsupported package manager' }
$manager = $pkg.packageManager.Split('+')[0]
New-Item -ItemType Directory -Path "$source\src\userplugins" -Force | Out-Null
$plugin = "$PSScriptRoot\vencord-userplugin\spotifyLyricsStatus"
if ($Latest) {
    $tag = (Invoke-RestMethod "https://api.github.com/repos/sh1guchi/DiscordLyrics/releases/latest").tag_name
    if ($tag -notmatch '^v[0-9]+[.][0-9]+[.][0-9]+$') { throw 'Invalid release tag' }
    Write-Host "DiscordLyrics $tag"
    New-Item -ItemType Directory -Path "$build\release" | Out-Null
    Get-Archive "https://codeload.github.com/sh1guchi/DiscordLyrics/zip/refs/tags/$tag" "$build\plugin.zip"
    Expand-Source "$build\plugin.zip" "$build\release"
    $plugin = "$build\release\vencord-userplugin\spotifyLyricsStatus"
}
Copy-Item -LiteralPath $plugin -Destination "$source\src\userplugins" -Recurse
Write-Host "[3/4] Building Vencord $($pkg.version) using $manager"
Push-Location $source
try {
    & npm.cmd exec --yes "--package=$manager" -- pnpm install --frozen-lockfile
    if ($LASTEXITCODE) { throw 'Dependency installation failed' }
    & npm.cmd run build
    if ($LASTEXITCODE) { throw 'Vencord build failed' }
    foreach ($name in 'renderer.js','patcher.js') {
        if (![IO.File]::ReadAllText("$source\dist\$name").Contains('getMediaState')) { throw "Missing DiscordLyrics in $name" }
    }
} finally { Pop-Location }
if ($BuildOnly) { Write-Host "Build OK: $source"; return }
Write-Host '[4/4] Installing DiscordLyrics for Discord Stable...'
$discordRoot = Join-Path $env:LOCALAPPDATA 'Discord'
$discord = Get-ChildItem "$discordRoot\app-*\Discord.exe" -File | Sort-Object LastWriteTime -Descending | Select-Object -First 1
if (!$discord) { throw 'Install Discord Stable and run it once before installing DiscordLyrics.' }
$resources = Join-Path $discord.Directory.FullName 'resources'
$loader = Join-Path $resources 'app.asar'
$v = Join-Path $env:APPDATA 'Vencord'
$dist = Join-Path $v 'dist'
$settings = Join-Path $v 'settings\settings.json'
$backup = Join-Path $base ("backup-" + (Get-Date -Format yyyyMMdd-HHmmss))
$wasRunning = Get-Process -Name Discord -ErrorAction SilentlyContinue
while (Get-Process -Name Discord -ErrorAction SilentlyContinue) {
    if ($Gui) {
        Write-Host '[waiting]'
        while (Get-Process -Name Discord -ErrorAction SilentlyContinue) { Start-Sleep -Seconds 1 }
        Write-Host '[resuming]'
        break
    }
    Read-Host 'Quit Discord from the system tray, then press Enter' | Out-Null
}
function Test-StandardLoader {
    if (!(Test-Path -LiteralPath $loader -PathType Leaf) -or (Get-Item -LiteralPath $loader).Length -gt 64KB) { return $false }
    $content = [Text.Encoding]::UTF8.GetString([IO.File]::ReadAllBytes($loader)).Replace('\\','\')
    return $content.Contains("$dist\patcher.js")
}
$patched = Test-StandardLoader
if (!$patched) {
    if (Test-Path -LiteralPath "$resources\_app.asar") { throw 'Another client mod is installed. Uninstall it first or use the manual build instructions.' }
    $release = Invoke-RestMethod 'https://api.github.com/repos/Vencord/Installer/releases/latest'
    $asset = $release.assets | Where-Object name -eq 'VencordInstallerCli.exe'
    if ($asset.digest -notmatch '^sha256:[a-f0-9]{64}$') { throw 'Installer checksum unavailable' }
    Get-Archive $asset.browser_download_url "$build\VencordInstallerCli.exe"
    if ("sha256:$((Get-FileHash "$build\VencordInstallerCli.exe").Hash)" -ne $asset.digest) { throw 'Installer checksum mismatch' }
}
New-Item -ItemType Directory -Force -Path $backup | Out-Null
if (Test-Path -LiteralPath $dist) { Copy-Item -LiteralPath $dist -Destination $backup -Recurse }
if (Test-Path -LiteralPath $settings) { Copy-Item -LiteralPath $settings -Destination $backup }
New-Item -ItemType Directory -Force -Path $dist,"$v\settings" | Out-Null
Write-Host "Backup: $backup"
try {
    Get-ChildItem "$source\dist" -File | Where-Object Name -NotLike 'vencordDesktop*' | Copy-Item -Destination $dist -Force
    if (!(Test-Path -LiteralPath "$dist\package.json")) { '{}' | Set-Content "$dist\package.json" -Encoding ascii }
    if (!$patched) {
        $env:VENCORD_USER_DATA_DIR = $v
        $env:VENCORD_DEV_INSTALL = '1'
        & "$build\VencordInstallerCli.exe" --install --branch stable
        if ($LASTEXITCODE -or !(Test-StandardLoader)) { throw 'Vencord installation could not be verified' }
    }
    & node.exe "$PSScriptRoot\configure.cjs" $settings
    if ($LASTEXITCODE) { throw 'Could not configure Vencord' }
} catch {
    if (Test-Path -LiteralPath "$backup\dist") { Copy-Item "$backup\dist\*" -Destination $dist -Recurse -Force }
    if (Test-Path -LiteralPath "$backup\settings.json") { Copy-Item "$backup\settings.json" -Destination $settings -Force }
    throw
}
Write-Host 'Ready! DiscordLyrics is enabled. Start Rustify and Discord.' -ForegroundColor Green
if ($wasRunning) { Start-Process -FilePath $discord.FullName -WindowStyle Hidden }
