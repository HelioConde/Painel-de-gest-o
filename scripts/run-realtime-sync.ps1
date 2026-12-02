[CmdletBinding()]
param()

# Venda em Tempo Real: gera o snapshot do dia corrente a partir do Oracle e
# grava no Supabase. Pensado para rodar a cada ~60s no horario comercial
# (ex.: tarefa do Agendador do Windows, janela 06:00-23:59). Processo separado
# e aditivo: nao depende nem derruba o job das 5h (--daily-sync) nem os demais.

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$backendRoot = Join-Path $projectRoot 'backend'
$pythonPath = Join-Path $backendRoot '.venv\Scripts\python.exe'

if (-not (Test-Path -LiteralPath $pythonPath)) {
    throw "Python do projeto nao encontrado: $pythonPath"
}

Push-Location $backendRoot
try {
    & $pythonPath 'main.py' '--sync-realtime'
    exit $LASTEXITCODE
}
finally {
    Pop-Location
}
