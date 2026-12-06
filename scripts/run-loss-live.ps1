[CmdletBinding()]
param()

# Servidor da API de Perdas ao Vivo (datas livres, calculadas do Oracle sob
# demanda). Processo de longa duracao: fica escutando em 127.0.0.1:8788 e e
# exposto para o painel via Tailscale Funnel em /api/perdas. A autorizacao
# reusa o login do painel (JWT do Supabase). Pensado para rodar ao logon pelo
# Agendador do Windows e permanecer no ar.

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$backendRoot = Join-Path $projectRoot 'backend'
$pythonPath = Join-Path $backendRoot '.venv\Scripts\python.exe'

if (-not (Test-Path -LiteralPath $pythonPath)) {
    throw "Python do projeto nao encontrado: $pythonPath"
}

Push-Location $backendRoot
try {
    & $pythonPath 'main.py' '--serve-loss-live'
    exit $LASTEXITCODE
}
finally {
    Pop-Location
}
