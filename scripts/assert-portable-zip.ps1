# Proves what is inside the portable ZIP: the app and the profiler host must be there. The XAML host stays optional.
param([Parameter(Mandatory)][string]$Zip)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = [System.IO.Compression.ZipFile]::OpenRead((Resolve-Path $Zip).Path)
$names = @($archive.Entries | ForEach-Object { $_.FullName.Replace('\', '/') })
$archive.Dispose()
$required = 'KekenikCode.exe', 'tools/profiler-host/ProfilerHost.exe', 'tools/profiler-host/ProfilerHost.version'
foreach ($r in $required) {
  if (-not ($names | Where-Object { $_ -eq $r -or $_.EndsWith("/$r") })) { throw "The portable ZIP is missing $r" }
}
$found = $names | Where-Object { $_ -match 'tools/profiler-host/ProfilerHost\.(exe|dll|version)$' }
$found | Write-Host
if ($env:GITHUB_STEP_SUMMARY) { @('### Profiler host in the ZIP', '') + ($found | ForEach-Object { "- ``$_``" }) | Out-File $env:GITHUB_STEP_SUMMARY -Append -Encoding utf8 }
