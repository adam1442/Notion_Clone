#!/usr/bin/env bash
# Builds every fixture. WPF fixtures only build on Windows (build.ps1).
set -euo pipefail
cd "$(dirname "$0")"
config="${1:-Release}"
for p in */*.csproj; do
  case "$p" in UiFreeze/*|StaticEventLeakWpf/*) continue ;; esac
  dotnet build "$p" -c "$config" -m:1 -p:UseSharedCompilation=false --nologo -v q
done
