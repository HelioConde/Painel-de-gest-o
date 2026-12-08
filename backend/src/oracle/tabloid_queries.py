"""Coleta da venda promocional (Tabloide) direto de ``produtos_movimento``.

A venda já vem marcada no próprio movimento: ``FLAG='V'`` (venda confirmada)
e ``TIPOPROMOCAO=1`` (TABLOIDE, conforme ``MIX.PROMOCAO_TIPO``). Não há join
com as tabelas de promoção — o marcador no movimento basta, e a paridade com
o relatório "Vendas Promoção" do SUPERUS foi provada à vírgula.

Substitui a raspagem de tela (``--collect-tabloide``); com isso o SUPERUS sai
de vez do painel.
"""
from __future__ import annotations

from datetime import date
from typing import Any, Callable

RunQuery = Callable[[str, dict[str, Any]], list[dict[str, Any]]]

# Período por bind (:ini inclusivo, :fim exclusivo). Loja = superus_code (inteiro).
TABLOID_SALES_SQL = """
SELECT m.codigo         AS PRODUCT_CODE,
       MAX(pr.nome)      AS PRODUCT_NAME,
       SUM(m.quantidade) AS QUANTITY,
       SUM(m.valortotal) AS SALES_VALUE
FROM produtos_movimento m
LEFT JOIN produtos pr ON pr.codigo = m.codigo
WHERE m.flag = 'V'
  AND m.tipopromocao = 1
  AND m.loja = :loja
  AND m.data >= :ini
  AND m.data < :fim
GROUP BY m.codigo
"""


def _number(value: Any) -> float:
    try:
        return float(value or 0)
    except (TypeError, ValueError):
        return 0.0


def fetch_tabloid_sales(
    run_query: RunQuery,
    loja_superus: int,
    inicio: date,
    fim: date,
) -> list[dict[str, Any]]:
    """Uma linha por produto em promoção de tabloide na loja, no período.

    ``fim`` é exclusivo (use o primeiro dia após o período desejado). Devolve
    ``product_code`` (str), ``product_name`` (cru do cadastro), ``quantity`` e
    ``sales_value`` numéricos.
    """
    rows = run_query(TABLOID_SALES_SQL, {'loja': int(loja_superus), 'ini': inicio, 'fim': fim})
    result: list[dict[str, Any]] = []
    for row in rows:
        code = row.get('PRODUCT_CODE')
        result.append(
            {
                'product_code': str(code) if code is not None else '',
                'product_name': row.get('PRODUCT_NAME'),
                'quantity': _number(row.get('QUANTITY')),
                'sales_value': _number(row.get('SALES_VALUE')),
            }
        )
    return result
