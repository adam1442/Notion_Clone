# Publishes ProfilerHost (framework-dependent win-x64, no ReadyToRun: it more than doubled the download for ~0.1 s of
# start-up) and proves the result runs. Used by both portable workflows; fails the job when the host is unusable.
param([string]$Out = 'dist-portable/tools/profiler-host')
$ErrorActionPreference = 'Stop'
dotnet publish tools/ProfilerHost -c Release -r win-x64 --self-contained false -p:PublishSingleFile=false -o $Out
if ($LASTEXITCODE -ne 0) { throw 'ProfilerHost publish failed' }
foreach ($f in 'ProfilerHost.exe', 'ProfilerHost.version') {
  if (-not (Test-Path (Join-Path $Out $f))) { throw "$f is missing from the published profiler host" }
}
& (Join-Path $Out 'ProfilerHost.exe') --selftest
if ($LASTEXITCODE -ne 0) { throw 'ProfilerHost self-test failed' }
$size = (Get-ChildItem $Out -Recurse -File | Measure-Object Length -Sum).Sum
'Profiler host {0}: {1:N1} MB on disk' -f (Get-Content (Join-Path $Out 'ProfilerHost.version')), ($size / 1MB) | Write-Host
