# Builds typer.exe and packages TCP-Handoff.streamDeckPlugin.
# Double-click the output file to install it into Stream Deck.
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$name = 'com.local.tcphandoff.sdPlugin'
$plug = Join-Path $root $name
$out  = Join-Path $root 'TCP-Handoff.streamDeckPlugin'

# 1. Compile the typing helper with the C# compiler that ships with Windows (.NET Framework 4.x).
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
& $csc /nologo /target:winexe /optimize "/out:$plug\bin\typer.exe" "$root\src\typer.cs"
if ($LASTEXITCODE) { throw "csc failed ($LASTEXITCODE)" }

# 2. Zip the plugin folder (with forward-slash entry names) into a .streamDeckPlugin file.
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
if (Test-Path $out) { Remove-Item $out }
$zip = [System.IO.Compression.ZipFile]::Open($out, 'Create')
try {
    Get-ChildItem $plug -Recurse -File | Where-Object { $_.Extension -ne '.log' } | ForEach-Object {
        $rel = "$name/" + $_.FullName.Substring($plug.Length + 1).Replace('\', '/')
        [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $_.FullName, $rel)
    }
} finally { $zip.Dispose() }

Write-Host "Built $out"
