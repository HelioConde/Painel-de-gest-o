from __future__ import annotations

from datetime import date
from typing import Any

import pytest

from src.config.stores import STORES


INI = date(2026, 11, 1)
FIM = date(2026, 12, 1)


def _fake(rows: list[dict[str, Any]], seen: dict[str, Any]):
    def run_query(sql: str, binds: dict[str, Any]):
        seen['sql'] = sql
        seen['binds'] = binds
        return rows
    return run_query


def test_fetch_loss_rows_filtra_classifica_e_exclui():
    from src.oracle.loss_queries import fetch_loss_rows

    rows = [
        {'PRODUCT_CODE': 1181, 'CLASSIFICACAO': 'PERDA ACOUGUE',
         'PRODUCT_NAME': 'ASA FRANGO', 'QUANTITY': 1.95, 'TOTAL_VALUE': 19.9},
        {'PRODUCT_CODE': 1179, 'CLASSIFICACAO': 'PERDA ROTISSERIA',
         'PRODUCT_NAME': 'FILE PEITO', 'QUANTITY': 1.52, 'TOTAL_VALUE': 30.0},
        {'PRODUCT_CODE': 9999, 'CLASSIFICACAO': 'PERDA LOJA',
         'PRODUCT_NAME': 'X', 'QUANTITY': 5.0, 'TOTAL_VALUE': 10.0},            # AMBIGUOUS -> fora
        {'PRODUCT_CODE': 410364, 'CLASSIFICACAO': 'PERDA ACOUGUE',
         'PRODUCT_NAME': 'MUCHIBA/OSSO', 'QUANTITY': 2000.0, 'TOTAL_VALUE': 52000.0},  # excl. por codigo
        {'PRODUCT_CODE': 305, 'CLASSIFICACAO': 'PERDA HORTIFRUTI',
         'PRODUCT_NAME': 'BROCOLIS KG', 'QUANTITY': 3.0, 'TOTAL_VALUE': 12.0},  # excl. por termo
        {'PRODUCT_CODE': 7, 'CLASSIFICACAO': 'TROCA',
         'PRODUCT_NAME': 'Y', 'QUANTITY': 9.0, 'TOTAL_VALUE': 50.0},           # NON_LOSS -> fora
    ]
    seen: dict[str, Any] = {}
    result = fetch_loss_rows(_fake(rows, seen), 17, INI, FIM)

    # SQL correto: view canonica + apenas quebra + periodo por bind
    assert 'nexo_mip' in seen['sql'].lower()
    assert 'quebra' in seen['sql'].lower()
    assert seen['binds']['loja'] == 17
    assert seen['binds']['ini'] == INI and seen['binds']['fim'] == FIM

    codes = {r['product_code'] for r in result}
    assert codes == {1181, 1179}                                   # só LOSS, sem excluidos/ambiguos
    assert round(sum(r['total_value'] for r in result), 2) == 49.9
    assert round(sum(r['quantity'] for r in result), 2) == 3.47
    sample = next(r for r in result if r['product_code'] == 1181)
    assert sample['classificacao'] == 'PERDA ACOUGUE'
    assert sample['product_name'] == 'ASA FRANGO'


@pytest.mark.integration
def test_fetch_loss_rows_bate_numeros_limpos_loja_307():
    """Integração (Oracle real): loja 307 (superus 17), nov/2026 = 262 prod / R$ 49.420,93."""
    try:
        from src.config.settings import Settings
        from src.oracle.connection import oracle_run_query
    except Exception as exc:  # pragma: no cover
        pytest.skip(f'ambiente Oracle indisponível: {exc}')

    from src.oracle.loss_queries import fetch_loss_rows

    try:
        settings = Settings.from_environment()
        with oracle_run_query(settings) as run_query:
            rows = fetch_loss_rows(run_query, int(STORES['307'].superus_code), INI, FIM)
    except Exception as exc:  # pragma: no cover
        pytest.skip(f'sem conexão Oracle: {exc}')

    distintos = {r['product_code'] for r in rows}
    assert len(distintos) == 262
    assert round(sum(r['quantity'] for r in rows), 2) == 2568.88
    assert round(sum(r['total_value'] for r in rows), 2) == 49420.93
