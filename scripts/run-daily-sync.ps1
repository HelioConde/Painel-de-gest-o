[CmdletBinding()]
param(
    [Parameter(ValueFromRemainingArguments = $true)]
    [string[]]$PythonArguments
)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$backendRoot = Join-Path $projectRoot 'backend'
$pythonPath = Join-Path $backendRoot '.venv\Scripts\python.exe'

if (-not (Test-Path -LiteralPath $pythonPath)) {
    throw "Python do projeto não encontrado: $pythonPath"
}

Push-Location $backendRoot
try {
    & $pythonPath 'main.py' '--daily-sync' @PythonArguments
    $dailyExit = $LASTEXITCODE

    # Consultor de vendas ao vivo (aditivo): auto-suficiente — na 1ª vez enche o
    # histórico, depois só o recente. Não derruba a sincronização diária principal.
    & $pythonPath 'main.py' '--sync-live-sales'
    if ($LASTEXITCODE -ne 0) {
        Write-Warning "sync-live-sales terminou com codigo $LASTEXITCODE (diaria principal = $dailyExit)."
    }

    # Relatorios (Venda Diaria/Mensal/Fechamento/Eventos) gerados a partir do Oracle,
    # sem raspar tela. Roda depois da coleta antiga e sobrescreve os mesmos snapshots
    # com a versao confiavel do banco. Aditivo: nao derruba a sincronizacao diaria.
    & $pythonPath 'main.py' '--sync-reports-live'
    if ($LASTEXITCODE -ne 0) {
        Write-Warning "sync-reports-live terminou com codigo $LASTEXITCODE (diaria principal = $dailyExit)."
    }

    exit $dailyExit
}
finally {
    Pop-Location
}
