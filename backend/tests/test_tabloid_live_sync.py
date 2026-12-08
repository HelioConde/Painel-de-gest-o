from __future__ import annotations

from datetime import date
from typing import Any

import pytest

from src.config.stores import get_store


TODAY = date(2026, 12, 8)
CAMPAIGN = {
    'id': 'camp-1',
    'name': 'Tabloide Dezembro',
    'start_date': '2026-12-03',
    'end_date': '2026-12-17',
    'promotion_type': 1,
    'promotion_name': 'TABLOIDE',
    'active': True,
}

# Linhas cruas do Oracle (produtos_movimento, TIPOPROMOCAO=1), por loja.
_ORACLE_ROWS: dict[int, list[dict[str, Any]]] = {
    int(get_store('307').superus_code): [
        {'PRODUCT_CODE': 139791, 'PRODUCT_NAME': 'ARROZ TIO 5KG BRANCO',
         'QUANTITY': 236.0, 'SALES_VALUE': 3065.64},
        {'PRODUCT_CODE': 100001, 'PRODUCT_NAME': 'FEIJAO CARIOCA 1KG',
         'QUANTITY': 50.0, 'SALES_VALUE': 400.0},
    ],
    int(get_store('212').superus_code): [
        {'PRODUCT_CODE': 200002, 'PRODUCT_NAME': 'LEITE 1L INTEGRAL',
         'QUANTITY': 100.0, 'SALES_VALUE': 500.0},
    ],
}


def _fake_run_query(sql: str, binds: dict[str, Any]) -> list[dict[str, Any]]:
    text = sql.lower()
    assert 'produtos_movimento' in text
    assert 'tipopromocao' in text
    # Janela da campanha até hoje (inclusivo): [03/12, 09/12).
    assert binds['ini'] == date(2026, 12, 3)
    assert binds['fim'] == date(2026, 12, 9)
    return list(_ORACLE_ROWS.get(int(binds['loja']), []))


class _FakeRepo:
    """Espelha TabloidLiveRepository sem tocar no Supabase."""

    def __init__(self) -> None:
        self.snapshot: dict[str, Any] | None = None
        self.products: list[dict[str, Any]] = []

    def upsert_snapshot(self, snapshot: dict[str, Any]) -> dict[str, Any]:
        self.snapshot = {**snapshot, 'id': 'snap-1'}
        return self.snapshot

    def upsert_products(self, snapshot_id: Any, rows: list[dict[str, Any]]) -> int:
        self.products = [dict(row) for row in rows]
        return len(self.products)

    def read_back(self, snapshot_id: Any, *, product_count: int, summary: dict[str, Any]) -> dict[str, Any]:
        checks = {
            'product_count': len(self.products) == product_count,
            'sales_value': round(sum(r['sales_value'] for r in self.products), 2) == summary['sales_value'],
        }
        if not all(checks.values()):
            raise AssertionError(f'read-back divergente: {checks}')
        return {'checks': checks}


def test_sync_tabloide_live_monta_contrato_e_persiste():
    from src.supabase.tabloid_live_sync import sync_tabloid_live

    repo = _FakeRepo()
    result = sync_tabloid_live(_fake_run_query, repo, today=TODAY, campaign=CAMPAIGN, stores=['307', '212'])

    assert result['status'] == 'PASS'
    assert result['campaign_id'] == 'camp-1'
    assert result['reference_date'] == '2026-12-08'
    assert result['period_start'] == '2026-12-03'
    assert result['period_end'] == '2026-12-08'
    assert result['store_count'] == 2
    assert result['product_count'] == 3

    # Resumo bate com a soma das linhas.
    assert result['summary']['product_count'] == 3
    assert result['summary']['sales_value'] == 3965.64
    assert round(result['summary']['quantity'], 3) == 386.0
    assert result['summary']['store_count'] == 2

    # Contrato por produto (mesmas chaves que o parser do HTM produz).
    arroz = next(r for r in result['records'] if r['product_code'] == '139791')
    assert arroz == {
        'store_code': '307',
        'store_name': get_store('307').name,
        'product_code': '139791',
        'product_name': 'ARROZ TIO 5KG BRANCO',
        'family_key': 'ARROZ_TIO',
        'family_name': 'ARROZ TIO 5KG',
        'package_size': '5KG',
        'variant_name': 'BRANCO',
        'quantity': 236.0,
        'sales_value': 3065.64,
    }

    # Snapshot gravado com período e hash determinístico.
    assert repo.snapshot is not None
    assert repo.snapshot['campaign_id'] == 'camp-1'
    assert repo.snapshot['reference_date'] == '2026-12-08'
    assert repo.snapshot['period_start'] == '2026-12-03'
    assert repo.snapshot['period_end'] == '2026-12-08'
    assert repo.snapshot['source_file_hash']
    assert repo.snapshot['metadata']['source'] == 'oracle'

    # Produtos gravados carregam o snapshot_id e nada de store faltando.
    assert len(repo.products) == 3
    assert all(p['snapshot_id'] == 'snap-1' for p in repo.products)
    assert {p['store_code'] for p in repo.products} == {'307', '212'}

    # Read-back confere contagem e valor.
    assert all(result['read_back']['checks'].values())


def test_sync_tabloide_live_hash_muda_com_os_dados():
    from src.supabase.tabloid_live_sync import sync_tabloid_live

    repo_a = _FakeRepo()
    result_a = sync_tabloid_live(_fake_run_query, repo_a, today=TODAY, campaign=CAMPAIGN, stores=['307'])

    def _altered(sql: str, binds: dict[str, Any]) -> list[dict[str, Any]]:
        rows = _fake_run_query(sql, binds)
        return [{**r, 'SALES_VALUE': r['SALES_VALUE'] + 1} for r in rows]

    repo_b = _FakeRepo()
    result_b = sync_tabloid_live(_altered, repo_b, today=TODAY, campaign=CAMPAIGN, stores=['307'])

    assert repo_a.snapshot['source_file_hash'] != repo_b.snapshot['source_file_hash']
    assert result_a['summary']['sales_value'] != result_b['summary']['sales_value']


@pytest.mark.integration
def test_sync_tabloide_live_contra_oracle_real_sem_escrever():
    try:
        from src.config.settings import Settings
        from src.oracle.connection import oracle_run_query
        from src.supabase.tabloid_import import get_active_tabloid_campaign
    except Exception as exc:  # pragma: no cover
        pytest.skip(f'ambiente indisponível: {exc}')

    from src.supabase.tabloid_live_sync import sync_tabloid_live

    class _NoWriteRepo(_FakeRepo):
        pass

    try:
        settings = Settings.from_environment()
        campaign = get_active_tabloid_campaign(settings, date.today())
        repo = _NoWriteRepo()
        with oracle_run_query(settings) as run_query:
            result = sync_tabloid_live(run_query, repo, today=date.today(), campaign=campaign)
    except Exception as exc:  # pragma: no cover
        pytest.skip(f'sem conexão/campanha: {exc}')

    assert result['status'] == 'PASS'
    assert result['product_count'] == len(result['records'])
    assert result['summary']['sales_value'] >= 0
