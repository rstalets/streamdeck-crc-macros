# Moves Stream Deck keys and dials from the old plugin ID (com.local.tcphandoff, "TCP Handoff")
# to the new one (com.local.crcmacros, "CRC Macros"), then removes the old plugin.
#
# 1. Install CRC-Macros.streamDeckPlugin (3.0.0+) first, so the new plugin exists.
# 2. Dry run (changes nothing, lists what would change):
#      powershell -ExecutionPolicy Bypass -File .\tools\migrate-from-tcphandoff.ps1
# 3. Apply. Stream Deck must not be running while profiles are edited; -StopStreamDeck
#    stops it first and starts it again afterwards:
#      powershell -ExecutionPolicy Bypass -File .\tools\migrate-from-tcphandoff.ps1 -Apply -StopStreamDeck
#
# Everything changed is copied to %TEMP%\crc-macros-migration-<time> first.
# Per-key settings (the text/label on typing keys) live in the profiles and move over.
# The dial's global settings (mode, manual list, STARS window title...) are stored encrypted
# by Stream Deck under the old ID and can't be moved; the new plugin starts from defaults.
param([switch]$Apply, [switch]$StopStreamDeck)
$ErrorActionPreference = 'Stop'

$OLD = 'com.local.tcphandoff'
$NEW = 'com.local.crcmacros'
$sd = Join-Path $env:APPDATA 'Elgato\StreamDeck'
$profilesDir = Join-Path $sd 'ProfilesV3'
$oldPlugin = Join-Path $sd "Plugins\$OLD.sdPlugin"
$newPlugin = Join-Path $sd "Plugins\$NEW.sdPlugin"
$exe = 'C:\Program Files\Elgato\StreamDeck\StreamDeck.exe'
$utf8 = New-Object System.Text.UTF8Encoding $false

if (-not (Test-Path $newPlugin)) { throw "The new plugin ($NEW) isn't installed yet. Install CRC-Macros.streamDeckPlugin first." }

$files = Get-ChildItem $profilesDir -Recurse -Filter manifest.json | Where-Object { (Get-Content $_.FullName -Raw) -match [regex]::Escape($OLD) }
Write-Host "Profile pages using the old ID: $($files.Count)"
foreach ($f in $files) {
    $n = ([regex]::Matches((Get-Content $f.FullName -Raw), [regex]::Escape("`"$OLD."))).Count
    Write-Host "  $($f.FullName.Substring($profilesDir.Length + 1))  ($n actions)"
}
Write-Host "Old plugin folder: $(if (Test-Path $oldPlugin) { 'present, will be removed' } else { 'already gone' })"

if (-not $Apply) { Write-Host "`nDry run only. Re-run with -Apply -StopStreamDeck to make the changes."; return }

$running = Get-Process StreamDeck -ErrorAction SilentlyContinue
if ($running) {
    if (-not $StopStreamDeck) { throw 'Stream Deck is running. Quit it from the tray icon, or re-run with -StopStreamDeck.' }
    Write-Host 'Stopping Stream Deck...'
    $running | Stop-Process -Force
    Start-Sleep -Seconds 2
}

$backup = Join-Path $env:TEMP ("crc-macros-migration-" + (Get-Date -Format 'yyyyMMdd-HHmmss'))
New-Item -ItemType Directory -Path $backup | Out-Null
foreach ($f in $files) {
    $rel = $f.FullName.Substring($profilesDir.Length + 1)
    $dest = Join-Path $backup "ProfilesV3\$rel"
    New-Item -ItemType Directory -Path (Split-Path $dest) -Force | Out-Null
    Copy-Item $f.FullName $dest
    $text = [IO.File]::ReadAllText($f.FullName)
    $text = $text.Replace("`"$OLD", "`"$NEW").Replace('"Name":"TCP Handoff"', '"Name":"CRC Macros"')
    [IO.File]::WriteAllText($f.FullName, $text, $utf8)
    Write-Host "Updated $rel"
}
if (Test-Path $oldPlugin) {
    Move-Item $oldPlugin (Join-Path $backup "$OLD.sdPlugin")
    Write-Host "Moved the old plugin to the backup folder"
}
Write-Host "Backup: $backup"

if ($running -or $StopStreamDeck) {
    Write-Host 'Starting Stream Deck...'
    Start-Process $exe
}
Write-Host 'Done.'
