"""Coletor de hierarquia de vendas a partir do Oracle do SUPERUS.

Reproduz, consultando o banco direto, a mesma estrutura que o parser de HTML
(`parse_sales_html`) entregava: por loja -> setor -> grupo -> subgrupo, com
venda/quantidade/custo. Assim o restante do pipeline (``build_sales_hierarchy_pair``
-> ``build_sales_snapshot``) e todas as telas continuam iguais, trocando apenas a
origem dos numeros (relatorio raspado -> Oracle).

Mapeamento confirmado contra os snapshots existentes:
- setor    = PRODUTOS_MOVIMENTO.SETOR    (nome em MIX.SETOR, os 17 setores batem 1:1)
- grupo    = PRODUTOS_MOVIMENTO.GRUPO    (nome em MIX.GRUPO)
- subgrupo = PRODUTOS_MOVIMENTO.SUBGRUPO (codigo = SUBGRUPO.codigo, nome em MIX.SUBGRUPO)
Lucro nunca usa a coluna LUCRO: custo = SUM(CUSTOLIQUIDO).
"""
from __future__ import annotations

import json
from collections.abc import Callable
from datetime import timedelta
from hashlib import sha256
from typing import Any

from src.business.periods import ReportPeriod
from src.business.sectors import (
    canonical_sector_name,
    is_excluded_sales_sector,
    normalize_sector_key,
)
from src.config.stores import STORES

RunQuery = Callable[[str, dict[str, Any]], list[dict[str, Any]]]

# Códigos de loja no Oracle (inteiros, vindos da config — nunca de entrada externa).
_SUPERUS_CODES = [int(store.superus_code) for store in STORES.values()]
_CODE_BY_SUPERUS = {int(store.superus_code): store.code for store in STORES.values()}
_IN_CLAUSE = ', '.join(str(code) for code in _SUPERUS_CODES)

HIERARCHY_SQL = f"""
SELECT m.loja AS LOJA, m.setor AS SETOR, se.nome AS SETOR_NOME,
       m.grupo AS GRUPO, g.nome AS GRUPO_NOME,
       m.subgrupo AS SUBGRUPO, sg.nome AS SUBGRUPO_NOME,
       SUM(m.valortotal) AS VENDA,
       SUM(m.quantidade) AS QTD,
       SUM(m.custoliquido) AS CUSTO
FROM produtos_movimento m
LEFT JOIN mix.setor se ON se.codigo = m.setor
LEFT JOIN mix.grupo g ON g.codigo = m.grupo
LEFT JOIN mix.subgrupo sg ON sg.codigo = m.subgrupo
WHERE m.flag = 'V' AND m.loja IN ({_IN_CLAUSE})
  AND m.data >= :ini AND m.data < :fim
GROUP BY m.loja, m.setor, se.nome, m.grupo, g.nome, m.subgrupo, sg.nome
"""


def _num(value: Any) -> float:
    try:
        return float(value or 0)
    except (TypeError, ValueError):
        return 0.0


def _clean(value: Any) -> str:
    return str(value or '').strip()


def _round(value: float) -> float:
    return round(value, 4)


def collect_period_parsed(run_query: RunQuery, period: ReportPeriod) -> dict[str, Any]:
    """Lê o Oracle no ``period`` e devolve o dict no contrato do parser de HTML."""
    rows = run_query(
        HIERARCHY_SQL,
        {'ini': period.start, 'fim': period.end + timedelta(days=1)},
    )

    # loja -> setor_canonico -> grupo_key -> subgrupo_identity -> acumulado
    stores: dict[str, dict[str, Any]] = {
        store.code: {
            'store_code': store.code,
            'store_name': store.name,
            'sales_value': 0.0,
            '_sectors': {},  # nome canonico -> sector dict
        }
        for store in STORES.values()
    }

    for row in rows:
        store_code = _CODE_BY_SUPERUS.get(int(_num(row['LOJA'])))
        if store_code is None:
            continue
        sector_name = _clean(row['SETOR_NOME'])
        canonical = canonical_sector_name(sector_name)
        # Ignora setores administrativos/fora dos 17 comerciais (o painel também
        # os exclui); mantém o total da loja coerente com a reconciliação.
        if canonical is None or is_excluded_sales_sector(sector_name):
            continue

        venda = _num(row['VENDA'])
        qtd = _num(row['QTD'])
        custo = _num(row['CUSTO'])

        store = stores[store_code]
        sectors = store['_sectors']
        sector = sectors.get(canonical)
        if sector is None:
            sector = {'name': canonical, 'sales_value': 0.0, '_groups': {}}
            sectors[canonical] = sector

        group_name = _clean(row['GRUPO_NOME']) or 'SEM GRUPO'
        group_key = normalize_sector_key(group_name) or 'sem_grupo'
        groups = sector['_groups']
        group = groups.get(group_key)
        if group is None:
            group = {'key': group_key, 'name': group_name, 'sales_value': 0.0, '_subgroups': {}}
            groups[group_key] = group

        sub_code = int(_num(row['SUBGRUPO']))
        sub_name = _clean(row['SUBGRUPO_NOME']) or 'SEM SUBGRUPO'
        sub_key = normalize_sector_key(sub_name) or 'sem_subgrupo'
        identity = f'{sub_code}|{sub_key}'
        subgroups = group['_subgroups']
        sub = subgroups.get(identity)
        if sub is None:
            sub = {
                'code': sub_code,
                'key': sub_key,
                'name': sub_name,
                'sales_value': 0.0,
                'quantity': 0.0,
                'cost': 0.0,
            }
            subgroups[identity] = sub

        sub['sales_value'] += venda
        sub['quantity'] += qtd
        sub['cost'] += custo
        group['sales_value'] += venda
        sector['sales_value'] += venda
        store['sales_value'] += venda

    parsed_stores = [_finalize_store(store) for store in stores.values()]
    payload = {'stores': parsed_stores}
    digest = sha256(
        json.dumps(payload, ensure_ascii=False, sort_keys=True, default=float).encode('utf-8')
    ).hexdigest()
    payload['quality'] = {'status': 'PASS', 'origin': 'oracle'}
    payload['source'] = {
        'origin': 'oracle_produtos_movimento',
        'sha256': digest,
        'period': {'start': period.start.isoformat(), 'end': period.end.isoformat()},
    }
    return payload


def _finalize_store(store: dict[str, Any]) -> dict[str, Any]:
    sectors = []
    for sector in store['_sectors'].values():
        groups = []
        for group in sector['_groups'].values():
            subgroups = [
                {
                    'code': sub['code'],
                    'key': sub['key'],
                    'name': sub['name'],
                    'sales_value': _round(sub['sales_value']),
                    'quantity': _round(sub['quantity']),
                    'cost': _round(sub['cost']),
                }
                for sub in group['_subgroups'].values()
            ]
            groups.append({
                'key': group['key'],
                'name': group['name'],
                'sales_value': _round(group['sales_value']),
                'subgroups': subgroups,
            })
        sectors.append({
            'name': sector['name'],
            'key': normalize_sector_key(sector['name']),
            'sales_value': _round(sector['sales_value']),
            'groups': groups,
        })
    return {
        'store_code': store['store_code'],
        'store_name': store['store_name'],
        'sales_value': _round(store['sales_value']),
        'sectors': sectors,
    }
