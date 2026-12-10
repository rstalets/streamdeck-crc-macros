# Builds typer.exe and packages CRC-Macros.streamDeckPlugin.
# Double-click the output file to install it into Stream Deck.
#
# Versioning: manifest.json in the repo keeps the placeholder "0.0.0.0". The real version is
# written only into the copy of manifest.json inside the package:
#   <latest v* git tag>.<UTC stamp yyDDDHHmm>     e.g. v3.1.0 built 2026-12-10 12:01 UTC -> 3.1.0.263441201
# The stamp always increases, so Stream Deck (which skips reinstalling a version it already has)
# accepts every new build, and a release is always newer than any build made before it.
# yyDDDHHmm keeps the number under 2,147,483,647 in case Stream Deck reads it as a 32-bit int.
param(
    [string]$Base  # override the first three numbers, e.g. -Base 0.2.0
)
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$name = 'com.ryanstalets.crcmacros.sdPlugin'
$plug = Join-Path $root $name
$out  = Join-Path $root 'CRC-Macros.streamDeckPlugin'
$placeholder = '"Version": "0.0.0.0"'

# 1. Work out the version.
if (-not $Base) {
    # No tags yet, or git missing: fall back to 0.0.0.
    $tag = $null
    try {
        $tag = & git -C $root describe --tags --abbrev=0 --match 'v*' 2>$null
        if ($LASTEXITCODE -ne 0) { $tag = $null }
    } catch { $tag = $null }
    $Base = if ($tag) { "$tag".Trim().TrimStart('v') } else { '0.0.0' }
}
if ($Base -notmatch '^\d+\.\d+\.\d+$') { throw "Base version '$Base' isn't major.minor.patch" }
$now = (Get-Date).ToUniversalTime()
$stamp = '{0:yy}{1:000}{0:HHmm}' -f $now, $now.DayOfYear
$version = "$Base.$([int64]$stamp)"   # [int64] drops a leading zero (years 2000-2009)
if ([int64]$stamp -gt [int32]::MaxValue) { throw "Stamp $stamp doesn't fit in 32 bits" }

# 2. Compile the typing helper with the C# compiler that ships with Windows (.NET Framework 4.x).
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
& $csc /nologo /target:winexe /optimize "/out:$plug\bin\typer.exe" "$root\src\typer.cs"
if ($LASTEXITCODE) { throw "csc failed ($LASTEXITCODE)" }

# 3. Zip the plugin folder (with forward-slash entry names) into a .streamDeckPlugin file,
#    writing the version into the packaged manifest.json only.
$manifestText = [IO.File]::ReadAllText((Join-Path $plug 'manifest.json'))
if (([regex]::Matches($manifestText, [regex]::Escape($placeholder))).Count -ne 1) {
    throw "manifest.json must contain exactly one $placeholder (the build fills in the real version)"
}
$manifestText = $manifestText.Replace($placeholder, "`"Version`": `"$version`"")

Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
if (Test-Path $out) { Remove-Item $out }
$zip = [System.IO.Compression.ZipFile]::Open($out, 'Create')
try {
    Get-ChildItem $plug -Recurse -File | Where-Object { $_.Extension -ne '.log' } | ForEach-Object {
        $rel = "$name/" + $_.FullName.Substring($plug.Length + 1).Replace('\', '/')
        if ($rel -eq "$name/manifest.json") {
            $entry = $zip.CreateEntry($rel)
            $w = New-Object IO.StreamWriter($entry.Open(), (New-Object Text.UTF8Encoding $false))
            try { $w.Write($manifestText) } finally { $w.Dispose() }
        } else {
            [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $_.FullName, $rel)
        }
    }
} finally { $zip.Dispose() }

Write-Host "Built $out (version $version)"
if ($env:GITHUB_OUTPUT) { "version=$version" | Out-File -FilePath $env:GITHUB_OUTPUT -Append -Encoding utf8 }
