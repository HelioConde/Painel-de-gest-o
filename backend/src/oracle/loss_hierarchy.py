"""Coletor de Perdas do Oracle no contrato do parser de HTM.

``collect_losses_parsed`` entrega o MESMO formato que
``filter_loss_indicator_products(parse_loss_html(...))`` produz
(``report`` / ``grand_totals`` / ``sectors[].mips[].products[]`` / ``source`` /
``quality``), já filtrado para perda real — para que o pipeline de sync e o
front-end consumam sem mudança. A fonte é a view ``MIX.NEXO_MIP`` via
:func:`fetch_loss_rows`.
"""
from __future__ import annotations

import hashlib
import json
from datetime import date, timedelta
from typing import Any

from src.business.loss_products import _top_losses, _totals
from src.config.stores import get_store
from src.oracle.loss_queries import RunQuery, fetch_loss_rows


def _sector_from_classificacao(classificacao: str | None) -> str:
    """'PERDA ACOUGUE' -> 'ACOUGUE' (o relatório agrupa por setor; o MIP é o nome cheio)."""
    text = str(classificacao or '').strip()
    prefix = 'PERDA '
    if text.upper().startswith(prefix):
        return text[len(prefix):].strip()
    return text


def _product(row: dict[str, Any]) -> dict[str, Any]:
    classificacao = row['classificacao']
    return {
        'sector': _sector_from_classificacao(classificacao),
        'mip': classificacao,
        'product_code': row['product_code'],
        'product_name': row['product_name'],
        'size': None,
        'unit': None,
        'quantity_purchased': None,
        'quantity_sold': None,
        'loss_purchase_percent': None,
        'loss_sale_percent': None,
        'loss_quantity': row['quantity'],
        # NEXO_MIP não separa custo/preço de venda; o valor da perda é total_value.
        'gross_cost_total': None,
        'sale_price_total': None,
        'loss_quantity_sales_percent': None,
        'total_value': row['total_value'],
    }


def collect_losses_parsed(
    run_query: RunQuery,
    loja: str,
    inicio: date,
    fim: date,
) -> dict[str, Any]:
    """Lê as Perdas da loja (código do Painel, ex. '307') no período e devolve o
    dict no contrato do parser. ``fim`` é exclusivo."""
    store = get_store(loja)
    rows = fetch_loss_rows(run_query, int(store.superus_code), inicio, fim)
    products = [_product(row) for row in rows]

    # Agrupa setor -> mip -> produtos, preservando a ordem de aparição.
    sectors: list[dict[str, Any]] = []
    sector_index: dict[str, dict[str, Any]] = {}
    for product in products:
        sector_name = product['sector']
        sector = sector_index.get(sector_name)
        if sector is None:
            sector = {'name': sector_name, '_products': [], '_mip_order': [], '_mip_map': {}}
            sector_index[sector_name] = sector
            sectors.append(sector)
        sector['_products'].append(product)
        mip_name = product['mip'] or 'SEM MIP'
        if mip_name not in sector['_mip_map']:
            sector['_mip_map'][mip_name] = []
            sector['_mip_order'].append(mip_name)
        sector['_mip_map'][mip_name].append(product)

    sector_payload: list[dict[str, Any]] = []
    for sector in sectors:
        sector_products = sector['_products']
        totals = _totals(sector_products)
        sector_payload.append(
            {
                'name': sector['name'],
                'product_count': len(sector_products),
                'reported_totals': totals,
                'calculated_monetary_totals': {
                    field: totals[field]
                    for field in ('gross_cost_total', 'sale_price_total', 'total_value')
                },
                'top_losses': _top_losses(sector_products),
                'mips': [
                    {'name': mip_name, 'products': sector['_mip_map'][mip_name]}
                    for mip_name in sector['_mip_order']
                ],
            }
        )

    grand = _totals(products)
    grand_totals = {'record_count': len(products), **grand}

    period_start = inicio.isoformat()
    period_end = (fim - timedelta(days=1)).isoformat()
    report = {
        'title': 'Pedidos por MIP',
        'side': None,
        'store_code': store.code,
        'store_name': store.name,
        'origin': store.name,
        'destination': store.name,
        'period_start': period_start,
        'period_end': period_end,
        'emissions': [],
    }

    digest = hashlib.sha256(
        json.dumps(
            {
                'store': store.code,
                'period': [period_start, period_end],
                'grand_totals': grand_totals,
                'products': [
                    [p['product_code'], p['mip'], p['loss_quantity'], p['total_value']]
                    for p in products
                ],
            },
            ensure_ascii=False,
            sort_keys=True,
            default=str,
        ).encode('utf-8')
    ).hexdigest()

    return {
        'schema_version': 1,
        'report': report,
        'grand_totals': grand_totals,
        'sectors': sector_payload,
        'source': {
            'origin': 'oracle_nexo_mip',
            'sha256': digest,
            'period': {'start': period_start, 'end': period_end},
            'format': 'oracle',
        },
        'quality': {'status': 'PASS', 'origin': 'oracle'},
    }
