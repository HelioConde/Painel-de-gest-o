[CmdletBinding()]
param(
    [Parameter(ValueFromRemainingArguments = $true)]
    [string[]]$PythonArguments
)

# Sincronizacao diaria do painel — 100% Oracle, SEM raspar o SUPERUS.
#
# Historico: o job antigo rodava "main.py --daily-sync" primeiro, que raspava a
# tela do SUPERUS (Vendas e Tabloide). Quando a raspagem travava (o 0x2 da aba
# Produtos), os passos Oracle seguintes nunca rodavam e a Venda Diaria/Mensal/
# Eventos congelavam. Hoje todos os dados do painel tem origem Oracle, entao este
# job chama direto os comandos Oracle — independentes e aditivos (a falha de um
# NAO impede os outros). Nada aqui abre o SUPERUS, logo nada pode travar nele.
#
# Tabloide: a venda de "Vendas Promocao" tambem migrou para o Oracle
# (--sync-tabloide-live, produtos_movimento com TIPOPROMOCAO=1, paridade provada
# a virgula contra o relatorio antigo). Com isso o SUPERUS sai 100% do painel:
# NENHUM passo deste job abre a tela. Fora de campanha o passo e no-op (0).

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$backendRoot = Join-Path $projectRoot 'backend'
$pythonPath = Join-Path $backendRoot '.venv\Scripts\python.exe'

if (-not (Test-Path -LiteralPath $pythonPath)) {
    throw "Python do projeto nao encontrado: $pythonPath"
}

function Invoke-SyncStep {
    param(
        [Parameter(Mandatory = $true)][string]$Label,
        [Parameter(Mandatory = $true)][string]$SyncFlag
    )
    Write-Host ("[{0}] {1}: iniciando" -f (Get-Date -Format 'HH:mm:ss'), $Label)
    # A saida do python vai para o host (console/log); so o codigo de saida
    # retorna pela funcao, para nao poluir o valor de retorno com stdout.
    & $pythonPath 'main.py' $SyncFlag @PythonArguments | Out-Host
    $code = $LASTEXITCODE
    if ($code -eq 0) {
        Write-Host ("[{0}] {1}: OK" -f (Get-Date -Format 'HH:mm:ss'), $Label)
    } else {
        Write-Warning ("{0}: terminou com codigo {1}" -f $Label, $code)
    }
    return $code
}

Push-Location $backendRoot
try {
    $failures = 0

    # 1) Relatorios do Oracle: Venda Diaria / Mensal / Fechamento / Eventos.
    #    E o que as telas leem; roda primeiro para destravar o dia o quanto antes.
    if ((Invoke-SyncStep -Label 'relatorios' -SyncFlag '--sync-reports-live') -ne 0) { $failures++ }

    # 2) Consultor de vendas + agregados loja/dia/setor/produto + matviews de
    #    inteligencia (Venda por Setor, Curva ABC/Sem giro).
    if ((Invoke-SyncStep -Label 'consultor' -SyncFlag '--sync-live-sales') -ne 0) { $failures++ }

    # 3) Perdas do Oracle (NEXO_MIP + vendas) — fonte canonica, sem SUPERUS.
    if ((Invoke-SyncStep -Label 'perdas' -SyncFlag '--sync-loss-live') -ne 0) { $failures++ }

    # 4) Tabloide do Oracle (produtos_movimento TIPOPROMOCAO=1). Fora de campanha,
    #    o comando e no-op (retorna 0). Ultima dependencia do SUPERUS, agora extinta.
    if ((Invoke-SyncStep -Label 'tabloide' -SyncFlag '--sync-tabloide-live') -ne 0) { $failures++ }

    if ($failures -gt 0) {
        Write-Warning ("{0} passo(s) Oracle falharam nesta execucao." -f $failures)
        exit 2
    }
    Write-Host ("[{0}] sincronizacao diaria Oracle concluida (relatorios + consultor + perdas + tabloide)." -f (Get-Date -Format 'HH:mm:ss'))
    exit 0
}
finally {
    Pop-Location
}
