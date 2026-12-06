from __future__ import annotations

from datetime import date
from typing import Any

import pytest

from src.config.stores import get_store


TODAY = date(2026, 11, 15)
SUPERUS_307 = int(get_store('307').superus_code)


def _loss_rows(ini: date) -> list[dict[str, Any]]:
    """Linhas cruas da NEXO_MIP por período (distingue current/previous pelo ano)."""
    if ini.year == TODAY.year:  # período atual
        return [
            {'PRODUCT_CODE': 21, 'CLASSIFICACAO': 'PERDA ACOUGUE',
             'PRODUCT_NAME': 'PATINHO', 'QUANTITY': 3.0, 'TOTAL_VALUE': 150.0},
            {'PRODUCT_CODE': 1179, 'CLASSIFICACAO': 'PERDA ROTISSERIA',
             'PRODUCT_NAME': 'FILE PEITO', 'QUANTITY': 2.0, 'TOTAL_VALUE': 50.0},
        ]
    return [  # ano anterior
        {'PRODUCT_CODE': 21, 'CLASSIFICACAO': 'PERDA ACOUGUE',
         'PRODUCT_NAME': 'PATINHO', 'QUANTITY': 4.0, 'TOTAL_VALUE': 100.0},
    ]


def _sales_rows(ini: date) -> list[dict[str, Any]]:
    """Linhas cruas de produtos_movimento por período."""
    venda_acougue = 7000.0 if ini.year == TODAY.year else 5600.0
    venda_rotisseria = 3000.0 if ini.year == TODAY.year else 2400.0
    return [
        {'LOJA': SUPERUS_307, 'SETOR': 1, 'SETOR_NOME': 'ACOUGUE',
         'GRUPO': 10, 'GRUPO_NOME': 'CARNES', 'SUBGRUPO': 100, 'SUBGRUPO_NOME': 'BOVINO',
         'VENDA': venda_acougue, 'QTD': 70.0, 'CUSTO': 4000.0},
        {'LOJA': SUPERUS_307, 'SETOR': 16, 'SETOR_NOME': 'ROTISSERIA',
         'GRUPO': 20, 'GRUPO_NOME': 'ASSADOS', 'SUBGRUPO': 200, 'SUBGRUPO_NOME': 'FRANGO',
         'VENDA': venda_rotisseria, 'QTD': 30.0, 'CUSTO': 1500.0},
    ]


def _fake_run_query(sql: str, binds: dict[str, Any]) -> list[dict[str, Any]]:
    ini = binds['ini']
    text = sql.lower()
    if 'nexo_mip' in text:
        return _loss_rows(ini)
    if 'produtos_movimento' in text:
        return _sales_rows(ini)
    raise AssertionError(f'SQL inesperado no fake: {sql[:60]}')


class _FakeRepo:
    """Espelha LossSnapshotRepository sem tocar no Supabase: guarda e devolve."""

    def __init__(self) -> None:
        self.upserted: list[dict[str, Any]] = []

    def upsert_rows(self, rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
        self.upserted = [dict(row) for row in rows]
        return self.upserted

    def read_back(self, row: dict[str, Any]) -> dict[str, Any]:
        saved = next(
            r for r in self.upserted
            if r['store_code'] == row['store_code']
            and r['current_start'] == row['current_start']
        )
        checks = {
            'run_id': saved['run_id'] == row['run_id'],
            'current_sha256': saved['current_sha256'] == row['current_sha256'],
            'previous_sha256': saved['previous_sha256'] == row['previous_sha256'],
            'current_record_count': saved['current_record_count'] == row['current_record_count'],
            'current_sales_value': saved['current_sales_value'] == row['current_sales_value'],
        }
        if not all(checks.values()):
            raise AssertionError(f'read-back divergente: {checks}')
        return {**saved, 'checks': checks}


def test_sync_loss_live_monta_linha_no_contrato_e_faz_read_back():
    from src.supabase.loss_live_sync import sync_loss_live

    repo = _FakeRepo()
    result = sync_loss_live(_fake_run_query, repo, today=TODAY, stores=['307'])

    assert result['status'] == 'PASS'
    assert result['store_count'] == 1
    assert result['current_period'] == {'start': '2026-11-01', 'end': '2026-11-15'}
    assert result['previous_period'] == {'start': '2025-11-01', 'end': '2025-11-15'}

    row = result['rows'][0]
    assert row['store_code'] == '307'
    assert row['current_start'] == '2026-11-01'
    assert row['current_end'] == '2026-11-15'
    assert row['previous_start'] == '2025-11-01'
    assert row['previous_end'] == '2025-11-15'

    assert row['current_total_value'] == 200.0
    assert row['previous_total_value'] == 100.0
    assert row['current_record_count'] == 2
    assert row['previous_record_count'] == 1
    assert round(row['current_loss_quantity'], 2) == 5.0
    assert row['current_sales_value'] == 10000.0
    assert row['previous_sales_value'] == 8000.0

    # Perda/Venda e variações (independentes do casamento de setor).
    assert round(row['current_loss_sales_percent'], 4) == 2.0
    assert round(row['previous_loss_sales_percent'], 4) == 1.25
    assert row['sales_variation_percent'] == 25.0
    assert row['loss_variation_percent'] == 100.0
    assert row['loss_difference'] == 100.0
    assert row['sales_difference'] == 2000.0

    assert row['source_format'] == 'oracle'
    assert row['current_sha256'] and row['current_sha256'] != row['previous_sha256']
    assert row['current_sales_sha256']

    # Contexto de venda por setor (ACOUGUE casa com o setor de vendas ACOUGUE).
    assert row['details']['schema_version'] == 2
    acougue = next(
        s for s in row['details']['current']['sectors'] if s['name'] == 'ACOUGUE'
    )
    assert acougue['sales_context']['sales_value'] == 7000.0
    assert acougue['sales_context']['loss_value'] == 150.0

    # Persistência: upsert guardou a linha e o read-back bateu tudo.
    assert repo.upserted == result['rows']
    assert all(check for check in result['read_back'][0]['checks'].values())


@pytest.mark.integration
def test_sync_loss_live_roda_contra_oracle_real_sem_escrever():
    try:
        from src.config.settings import Settings
        from src.oracle.connection import oracle_run_query
    except Exception as exc:  # pragma: no cover
        pytest.skip(f'ambiente Oracle indisponível: {exc}')

    from src.supabase.loss_live_sync import sync_loss_live

    repo = _FakeRepo()
    try:
        settings = Settings.from_environment()
        with oracle_run_query(settings) as run_query:
            result = sync_loss_live(run_query, repo, today=date.today())
    except Exception as exc:  # pragma: no cover
        pytest.skip(f'sem conexão Oracle: {exc}')

    assert result['status'] == 'PASS'
    assert result['store_count'] == 6
    codes = {row['store_code'] for row in result['rows']}
    assert '307' in codes
    for row in result['rows']:
        # Consistência interna: a % Perda/Venda da linha reflete seus próprios totais.
        from src.parsers.sales_html import loss_sales_percent
        expected = loss_sales_percent(row['current_total_value'], row['current_sales_value'])
        assert row['current_loss_sales_percent'] == expected
