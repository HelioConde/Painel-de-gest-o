"""Consultas de venda no Oracle do SUPERUS (somente leitura).

Marcador de venda: PRODUTOS_MOVIMENTO.FLAG = 'V'.
IMPORTANTE: a coluna LUCRO do movimento é inconfiável; o lucro é sempre
calculado como venda - custo (validado contra RESUMO_MENSAL_VENDAS).

Cada função recebe ``run_query(sql, binds) -> list[dict]`` para ser testável
sem um banco real. As chaves dos dicts seguem os aliases em MAIÚSCULAS do SQL.
"""
from __future__ import annotations

from collections.abc import Callable, Iterable
from datetime import date
from typing import Any

RunQuery = Callable[[str, dict[str, Any]], list[dict[str, Any]]]

# Total por loja/dia.
DAILY_STORE_SQL = """
SELECT TRUNC(data) AS DIA,
       SUM(valortotal) AS GROSS_SALES,
       SUM(custoliquido) AS NET_COST,
       SUM(quantidade) AS ITEM_QUANTITY,
       COUNT(DISTINCT cupom) AS COUPON_COUNT
  FROM produtos_movimento
 WHERE flag = 'V' AND loja = :loja AND data >= :inicio AND data < :fim
 GROUP BY TRUNC(data)
 ORDER BY DIA
"""

# Por loja/dia/setor.
DAILY_SECTOR_SQL = """
SELECT TRUNC(data) AS DIA,
       setor AS SECTOR_CODE,
       SUM(valortotal) AS GROSS_SALES,
       SUM(custoliquido) AS NET_COST,
       SUM(quantidade) AS ITEM_QUANTITY
  FROM produtos_movimento
 WHERE flag = 'V' AND loja = :loja AND data >= :inicio AND data < :fim
 GROUP BY TRUNC(data), setor
"""

# Por loja/mês/produto (resumo já agregado + nome/setor do cadastro).
MONTHLY_PRODUCT_SQL = """
SELECT TRUNC(r.data, 'MM') AS MES,
       r.codigo AS PRODUCT_CODE,
       MAX(p.nome) AS PRODUCT_NAME,
       MAX(p.setor) AS SECTOR_CODE,
       SUM(r.quantidade) AS QUANTITY,
       SUM(r.precovendatotal) AS GROSS_SALES,
       SUM(r.custoliquidototal) AS NET_COST,
       SUM(r.qtdtotalpromocao) AS PROMO_QUANTITY,
       SUM(r.precovendatotalpromocao) AS PROMO_SALES
  FROM resumo_mensal_vendas r
  LEFT JOIN produtos p ON p.codigo = r.codigo
 WHERE r.loja = :loja AND r.data >= :inicio AND r.data < :fim
 GROUP BY TRUNC(r.data, 'MM'), r.codigo
"""

# Nome dos setores (tabela pequena).
SECTOR_NAMES_SQL = "SELECT codigo AS CODE, nome AS NAME FROM setor"


def fetch_daily_store(run_query: RunQuery, loja: int, inicio: date, fim: date) -> list[dict[str, Any]]:
    return run_query(DAILY_STORE_SQL, {'loja': loja, 'inicio': inicio, 'fim': fim})


def fetch_daily_sector(run_query: RunQuery, loja: int, inicio: date, fim: date) -> list[dict[str, Any]]:
    return run_query(DAILY_SECTOR_SQL, {'loja': loja, 'inicio': inicio, 'fim': fim})


def fetch_monthly_product(run_query: RunQuery, loja: int, inicio: date, fim: date) -> list[dict[str, Any]]:
    return run_query(MONTHLY_PRODUCT_SQL, {'loja': loja, 'inicio': inicio, 'fim': fim})


def fetch_sector_names(run_query: RunQuery) -> dict[int, str]:
    rows: Iterable[dict[str, Any]] = run_query(SECTOR_NAMES_SQL, {})
    names: dict[int, str] = {}
    for row in rows:
        code = row.get('CODE')
        if code is None:
            continue
        names[int(code)] = str(row.get('NAME') or '').strip()
    return names
