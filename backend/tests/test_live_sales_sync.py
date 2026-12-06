from __future__ import annotations

from datetime import UTC, date, datetime, timedelta
from typing import Any

from src.config.settings import Settings
from src.config.stores import STORES
from src.oracle import sales_queries
from src.supabase import live_sales_sync as sync

# --- Construtores de payload (Oracle -> Supabase) ------------------------------

def test_daily_store_calcula_lucro_como_venda_menos_custo():
    rows = sync.build_daily_store_rows(
        [{'DIA': datetime(2026, 11, 1, 23, 0, tzinfo=UTC), 'GROSS_SALES': 1000, 'NET_COST': 820,
          'ITEM_QUANTITY': 123.4567, 'COUPON_COUNT': 42}],
        '212',
    )
    assert rows == [{
        'store_code': '212', 'sales_date': '2026-11-01',
        'gross_sales': 1000.0, 'net_cost': 820.0, 'gross_profit': 180.0,
        'item_quantity': 123.457, 'coupon_count': 42,
    }]


def test_daily_sector_usa_nome_do_setor_e_lucro():
    rows = sync.build_daily_sector_rows(
        [{'DIA': date(2026, 11, 2), 'SECTOR_CODE': 1, 'GROSS_SALES': 500, 'NET_COST': 450,
          'ITEM_QUANTITY': 10}],
        '212', {1: 'ACOUGUE'},
    )
    assert rows[0]['sector_name'] == 'ACOUGUE'
    assert rows[0]['gross_profit'] == 50.0
    assert rows[0]['sector_code'] == 1


def test_monthly_product_traz_promocao_e_nome_limpo():
    rows = sync.build_monthly_product_rows(
        [{'MES': datetime(2026, 11, 1, tzinfo=UTC), 'PRODUCT_CODE': 500, 'PRODUCT_NAME': 'PAO FRANCES KG   ',
          'SECTOR_CODE': 5, 'QUANTITY': 6802.72, 'GROSS_SALES': 105994.38, 'NET_COST': 90000,
          'PROMO_QUANTITY': 900, 'PROMO_SALES': 16311.97}],
        '212', {5: 'PADARIA'},
    )
    r = rows[0]
    assert r['month_start'] == '2026-11-01'
    assert r['product_code'] == 500
    assert r['product_name'] == 'PAO FRANCES KG'
    assert r['sector_name'] == 'PADARIA'
    assert r['gross_sales'] == 105994.38
    assert r['gross_profit'] == round(105994.38 - 90000, 2)
    assert r['promo_sales'] == 16311.97


def test_valores_nulos_viram_zero():
    rows = sync.build_daily_store_rows(
        [{'DIA': date(2026, 11, 1), 'GROSS_SALES': None, 'NET_COST': None,
          'ITEM_QUANTITY': None, 'COUPON_COUNT': None}],
        '212',
    )
    assert rows[0]['gross_sales'] == 0.0 and rows[0]['gross_profit'] == 0.0
    assert rows[0]['coupon_count'] == 0


def test_fetch_sector_names_limpa_e_indexa_por_codigo():
    def run_query(sql, binds):
        assert sql == sales_queries.SECTOR_NAMES_SQL
        return [{'CODE': 1, 'NAME': 'ACOUGUE          '}, {'CODE': 6, 'NAME': 'MERCEARIA '}]

    assert sales_queries.fetch_sector_names(run_query) == {1: 'ACOUGUE', 6: 'MERCEARIA'}


# --- Repositório: tabelas e chaves de conflito corretas ------------------------

class FakeClient:
    def __init__(self):
        self.calls: list[dict[str, Any]] = []

    def upsert(self, table, rows, *, on_conflict):
        self.calls.append({'table': table, 'rows': rows, 'on_conflict': on_conflict})
        return rows


def test_repositorio_usa_tabelas_e_conflitos_certos():
    client = FakeClient()
    repo = sync.LiveSalesRepository(Settings(), client=client)
    repo.upsert_daily_store([{'store_code': '212', 'sales_date': '2026-11-01'}])
    repo.upsert_daily_sector([{'store_code': '212', 'sales_date': '2026-11-01', 'sector_code': 1}])
    repo.upsert_monthly_product([{'store_code': '212', 'month_start': '2026-11-01', 'product_code': 1}])

    assert client.calls[0]['table'] == 'superus_sales_daily_store'
    assert client.calls[0]['on_conflict'] == 'store_code,sales_date'
    assert client.calls[1]['on_conflict'] == 'store_code,sales_date,sector_code'
    assert client.calls[2]['table'] == 'superus_sales_monthly_product'
    assert client.calls[2]['on_conflict'] == 'store_code,month_start,product_code'


class FakeRpcClient(FakeClient):
    def rpc(self, fn, params=None):
        self.calls.append({'rpc': fn, 'params': params})
        return None


def test_refresh_matviews_chama_rpc_de_refresh():
    client = FakeRpcClient()
    repo = sync.LiveSalesRepository(Settings(), client=client)
    repo.refresh_matviews()
    assert client.calls == [{'rpc': 'refresh_insights_matviews', 'params': None}]


def test_client_rpc_posta_no_endpoint_rpc():
    from src.supabase.client import SupabaseRestClient

    captured: dict[str, Any] = {}

    class StubClient(SupabaseRestClient):
        def request(self, method, table, **kwargs):
            captured.update({'method': method, 'table': table, **kwargs})
            return []

    StubClient(url='https://x.supabase.co', key='sb_secret_testekey123').rpc('refresh_insights_matviews')
    assert captured['method'] == 'POST'
    assert captured['table'] == 'rpc/refresh_insights_matviews'
    assert captured['body'] == {}


# --- Orquestração --------------------------------------------------------------

class FakeOracle:
    def __init__(self):
        self.binds: list[dict[str, Any]] = []

    def run_query(self, sql, binds):
        self.binds.append({'sql': sql, **binds})
        if sql == sales_queries.SECTOR_NAMES_SQL:
            return [{'CODE': 1, 'NAME': 'ACOUGUE'}]
        if sql == sales_queries.DAILY_STORE_SQL:
            return [{'DIA': date(2026, 11, 1), 'GROSS_SALES': 100, 'NET_COST': 80,
                     'ITEM_QUANTITY': 5, 'COUPON_COUNT': 3}]
        if sql == sales_queries.DAILY_SECTOR_SQL:
            return [{'DIA': date(2026, 11, 1), 'SECTOR_CODE': 1, 'GROSS_SALES': 100,
                     'NET_COST': 80, 'ITEM_QUANTITY': 5}]
        if sql == sales_queries.MONTHLY_PRODUCT_SQL:
            return [{'MES': date(2026, 11, 1), 'PRODUCT_CODE': 1, 'PRODUCT_NAME': 'ACEM',
                     'SECTOR_CODE': 1, 'QUANTITY': 5, 'GROSS_SALES': 100, 'NET_COST': 80,
                     'PROMO_QUANTITY': 0, 'PROMO_SALES': 0}]
        raise AssertionError(f'SQL inesperado: {sql}')


def test_sync_mapeia_loja_do_oracle_e_conta_tudo():
    oracle = FakeOracle()
    client = FakeClient()
    repo = sync.LiveSalesRepository(Settings(), client=client)

    result = sync.sync_live_sales(
        oracle.run_query, repo,
        daily_start=date(2026, 11, 1), daily_end=date(2026, 11, 2),
        monthly_start=date(2026, 11, 1), monthly_end=date(2026, 12, 1),
        stores=[STORES['212']],
    )

    assert result['status'] == 'PASS'
    assert result['totals'] == {'daily_store': 1, 'daily_sector': 1, 'monthly_product': 1}
    assert result['stores'][0]['loja'] == 15608
    # A loja do Oracle (15608) foi usada nos binds das consultas de venda.
    venda_binds = [b for b in oracle.binds if b['sql'] != sales_queries.SECTOR_NAMES_SQL]
    assert venda_binds and all(b['loja'] == 15608 for b in venda_binds)
    # O nome do setor foi resolvido no payload gravado.
    sector_call = next(c for c in client.calls if c['table'] == 'superus_sales_daily_sector')
    assert sector_call['rows'][0]['sector_name'] == 'ACOUGUE'


# --- Modo auto-suficiente (detecção de lacunas) --------------------------------

def test_plan_windows_primeira_vez_enche_historico():
    today = date(2026, 12, 2)
    ds, de, ms, me = sync.plan_store_windows(
        today, None, None, rolling_days=120, history_start=date(2025, 1, 1)
    )
    assert ds == today - timedelta(days=120)
    assert de == date(2026, 12, 3)
    assert ms == date(2025, 1, 1)
    assert me == date(2027, 1, 1)


def test_plan_windows_regime_so_recente():
    today = date(2026, 12, 2)
    ds, de, ms, me = sync.plan_store_windows(
        today, latest_daily=today, latest_monthly=date(2026, 12, 1),
        rolling_days=120, history_start=date(2025, 1, 1),
    )
    assert ds == date(2026, 12, 1)  # reprocessa ontem+hoje
    assert ms == date(2026, 12, 1)  # só o mês corrente


def test_plan_windows_catchup_preenche_para_frente():
    today = date(2026, 12, 2)
    ds, _, ms, _ = sync.plan_store_windows(
        today, latest_daily=date(2026, 11, 20), latest_monthly=date(2026, 10, 1),
        rolling_days=120, history_start=date(2025, 1, 1),
    )
    assert ds == date(2026, 11, 19)  # última marca - 1 dia, preenchendo para frente
    assert ms == date(2026, 10, 1)


class FakeClientComLeitura(FakeClient):
    """Como FakeClient, mas responde consultas GET de marca d'água."""

    def __init__(self, latest_daily=None, latest_monthly=None):
        super().__init__()
        self.latest_daily = latest_daily
        self.latest_monthly = latest_monthly

    def request(self, method, table, *, query=None, body=None, prefer=None):
        if table.endswith('daily_store') and self.latest_daily:
            return [{'sales_date': self.latest_daily}]
        if table.endswith('monthly_product') and self.latest_monthly:
            return [{'month_start': self.latest_monthly}]
        return []


def test_sync_auto_primeira_vez_usa_historico_padrao():
    oracle = FakeOracle()
    client = FakeClientComLeitura()  # nada existe ainda
    repo = sync.LiveSalesRepository(Settings(), client=client)

    result = sync.sync_live_sales_auto(
        oracle.run_query, repo, today=date(2026, 12, 2), stores=[STORES['212']]
    )

    assert result['status'] == 'PASS'
    loja = result['stores'][0]
    assert loja['mensal_desde'] == '2025-01-01'              # ano passado inteiro
    assert loja['daily_desde'] == (date(2026, 12, 2) - timedelta(days=120)).isoformat()
    assert result['totals'] == {'daily_store': 1, 'daily_sector': 1, 'monthly_product': 1}


def test_sync_auto_em_regime_so_recente():
    oracle = FakeOracle()
    client = FakeClientComLeitura(latest_daily='2026-12-02', latest_monthly='2026-12-01')
    repo = sync.LiveSalesRepository(Settings(), client=client)

    result = sync.sync_live_sales_auto(
        oracle.run_query, repo, today=date(2026, 12, 2), stores=[STORES['212']]
    )
    loja = result['stores'][0]
    assert loja['daily_desde'] == '2026-12-01'
    assert loja['mensal_desde'] == '2026-12-01'
