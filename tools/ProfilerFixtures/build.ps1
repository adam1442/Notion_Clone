# Builds every fixture, including the WPF ones (Windows only).
param([string]$Configuration = 'Release')
$ErrorActionPreference = 'Stop'
Get-ChildItem -Path $PSScriptRoot -Filter *.csproj -Recurse | ForEach-Object {
    dotnet build $_.FullName -c $Configuration --nologo -v q
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}
