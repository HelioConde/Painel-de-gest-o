from __future__ import annotations

from datetime import date
from typing import Any

import pytest

from src.config.stores import STORES


INI = date(2026, 11, 1)
FIM = date(2026, 12, 1)  # exclusivo -> fim inclusivo = 30/11


def _fake(rows: list[dict[str, Any]]):
    def run_query(sql: str, binds: dict[str, Any]):
        return rows
    return run_query


def test_collect_losses_parsed_monta_contrato_do_parser():
    from src.oracle.loss_hierarchy import collect_losses_parsed

    rows = [
        {'PRODUCT_CODE': 1181, 'CLASSIFICACAO': 'PERDA ACOUGUE',
         'PRODUCT_NAME': 'ASA FRANGO', 'QUANTITY': 1.95, 'TOTAL_VALUE': 19.9},
        {'PRODUCT_CODE': 21, 'CLASSIFICACAO': 'PERDA ACOUGUE',
         'PRODUCT_NAME': 'PATINHO', 'QUANTITY': 3.21, 'TOTAL_VALUE': 166.39},
        {'PRODUCT_CODE': 1179, 'CLASSIFICACAO': 'PERDA ROTISSERIA',
         'PRODUCT_NAME': 'FILE PEITO', 'QUANTITY': 1.52, 'TOTAL_VALUE': 30.0},
        {'PRODUCT_CODE': 410364, 'CLASSIFICACAO': 'PERDA ACOUGUE',
         'PRODUCT_NAME': 'MUCHIBA/OSSO', 'QUANTITY': 2000.0, 'TOTAL_VALUE': 52000.0},  # excl
        {'PRODUCT_CODE': 9999, 'CLASSIFICACAO': 'PERDA LOJA',
         'PRODUCT_NAME': 'X', 'QUANTITY': 5.0, 'TOTAL_VALUE': 10.0},                    # ambiguo
    ]
    parsed = collect_losses_parsed(_fake(rows), '307', INI, FIM)

    gt = parsed['grand_totals']
    assert gt['record_count'] == 3
    assert round(gt['total_value'], 2) == 216.29
    assert round(gt['loss_quantity'], 2) == 6.68

    sectors = {s['name']: s for s in parsed['sectors']}
    assert set(sectors) == {'ACOUGUE', 'ROTISSERIA'}
    acougue = sectors['ACOUGUE']
    assert acougue['product_count'] == 2
    assert round(acougue['reported_totals']['total_value'], 2) == 186.29
    assert [m['name'] for m in acougue['mips']] == ['PERDA ACOUGUE']
    assert len(acougue['mips'][0]['products']) == 2
    # top_losses ordenado por quantidade de perda -> PATINHO (3.21) na frente
    assert acougue['top_losses'][0]['product_name'] == 'PATINHO'

    assert parsed['report']['store_code'] == '307'
    assert parsed['report']['store_name'] == STORES['307'].name
    assert parsed['report']['period_start'] == '2026-11-01'
    assert parsed['report']['period_end'] == '2026-11-30'
    assert parsed['source']['origin'] == 'oracle_nexo_mip'
    assert parsed['source']['sha256']
    assert parsed['quality']['status'] == 'PASS'


@pytest.mark.integration
def test_collect_losses_parsed_bate_loja_307():
    try:
        from src.config.settings import Settings
        from src.oracle.connection import oracle_run_query
    except Exception as exc:  # pragma: no cover
        pytest.skip(f'ambiente Oracle indisponível: {exc}')

    from src.oracle.loss_hierarchy import collect_losses_parsed

    try:
        settings = Settings.from_environment()
        with oracle_run_query(settings) as run_query:
            parsed = collect_losses_parsed(run_query, '307', INI, FIM)
    except Exception as exc:  # pragma: no cover
        pytest.skip(f'sem conexão Oracle: {exc}')

    gt = parsed['grand_totals']
    assert round(gt['loss_quantity'], 2) == 2568.88
    assert round(gt['total_value'], 2) == 49420.93
