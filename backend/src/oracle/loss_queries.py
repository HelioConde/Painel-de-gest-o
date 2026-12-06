"""Coleta de Perdas do Oracle a partir da view canônica ``MIX.NEXO_MIP``.

A NEXO_MIP já aplica o netting/classificação do SUPERUS (a soma crua da op41
em ``PEDIDOS_ITENS`` super-conta). Perda gerencial = movimentos de ``TIPO='Quebra'``
cuja ``CLASSIFICACAO`` é classificada ``LOSS`` por :func:`classify_loss_mip`,
descontadas as exclusões de produto (cadastro gerencial em ``config/loss_rules``).
"""
from __future__ import annotations

from datetime import date
from typing import Any, Callable

from src.business.loss_products import is_excluded_loss_product
from src.config.loss_rules import classify_loss_mip

RunQuery = Callable[[str, dict[str, Any]], list[dict[str, Any]]]

# Período por bind (:ini inclusivo, :fim exclusivo). Loja sempre inteiro vindo da config.
LOSS_QUERY_SQL = """
SELECT n.codigo         AS PRODUCT_CODE,
       n.classificacao  AS CLASSIFICACAO,
       MAX(pr.nome)      AS PRODUCT_NAME,
       SUM(n.quantidade) AS QUANTITY,
       SUM(n.total)      AS TOTAL_VALUE
FROM mix.nexo_mip n
LEFT JOIN mix.produtos pr ON pr.codigo = n.codigo
WHERE n.loja = :loja
  AND n.emissao >= :ini
  AND n.emissao < :fim
  AND n.tipo = 'Quebra'
GROUP BY n.codigo, n.classificacao
"""


def _number(value: Any) -> float:
    try:
        return float(value or 0)
    except (TypeError, ValueError):
        return 0.0


def fetch_loss_rows(
    run_query: RunQuery,
    loja_superus: int,
    inicio: date,
    fim: date,
) -> list[dict[str, Any]]:
    """Retorna uma linha por (produto, classificação) de perda real da loja no período.

    Fail-closed: classificações ambíguas/não-perda e produtos excluídos ficam de fora.
    ``fim`` é exclusivo (use o primeiro dia após o período desejado).
    """
    rows = run_query(LOSS_QUERY_SQL, {'loja': int(loja_superus), 'ini': inicio, 'fim': fim})

    result: list[dict[str, Any]] = []
    for row in rows:
        classificacao = row.get('CLASSIFICACAO')
        if classify_loss_mip(classificacao) != 'LOSS':
            continue
        product_code = row.get('PRODUCT_CODE')
        product_name = row.get('PRODUCT_NAME')
        if is_excluded_loss_product({'product_code': product_code, 'product_name': product_name}):
            continue
        result.append(
            {
                'product_code': product_code,
                'product_name': product_name,
                'classificacao': classificacao,
                'quantity': _number(row.get('QUANTITY')),
                'total_value': _number(row.get('TOTAL_VALUE')),
            }
        )
    return result
