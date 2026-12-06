from __future__ import annotations

from datetime import UTC, date, datetime
from typing import Any

from src.config.settings import Settings
from src.config.stores import STORES
from src.oracle import sales_queries
from src.supabase import intraday_sync as sync


# --- Construção das leituras (Oracle -> linha append-only) ---------------------

def test_build_intraday_uma_leitura_por_loja_com_horario_e_data():
    def run_query(sql, binds):
        assert sql == sales_queries.DAILY_STORE_SQL
        return [{'DIA': date(2026, 12, 6), 'GROSS_SALES': 8096.5, 'NET_COST': 7000,
                 'ITEM_QUANTITY': 1092.123, 'COUPON_COUNT': 163}]

    now = datetime(2026, 12, 6, 12, 46, tzinfo=UTC)
    rows = sync.build_intraday_rows(run_query, now=now, today=date(2026, 12, 6), stores=[STORES['212']])

    assert rows == [{
        'captured_at': '2026-12-06T12:46:00+00:00',
        'business_date': '2026-12-06',
        'store_code': '212',
        'gross_sales': 8096.5,
        'item_quantity': 1092.123,
        'coupon_count': 163,
    }]


def test_build_intraday_loja_sem_venda_entra_com_zeros():
    # A curva precisa do ponto zero: loja ainda sem venda no dia vira leitura 0.
    def run_query(sql, binds):
        return []

    rows = sync.build_intraday_rows(
        run_query, now=datetime(2026, 12, 6, 8, 0, tzinfo=UTC),
        today=date(2026, 12, 6), stores=[STORES['307']],
    )
    assert rows[0]['store_code'] == '307'
    assert rows[0]['gross_sales'] == 0.0
    assert rows[0]['coupon_count'] == 0
    assert rows[0]['item_quantity'] == 0.0


def test_build_intraday_usa_loja_do_oracle_e_janela_de_hoje():
    binds: list[dict[str, Any]] = []

    def run_query(sql, b):
        binds.append(b)
        return [{'DIA': date(2026, 12, 6), 'GROSS_SALES': 10, 'NET_COST': 5,
                 'ITEM_QUANTITY': 1, 'COUPON_COUNT': 1}]

    sync.build_intraday_rows(
        run_query, now=datetime(2026, 12, 6, 9, 0, tzinfo=UTC),
        today=date(2026, 12, 6), stores=[STORES['212']],
    )
    assert binds[0]['loja'] == 15608           # código Oracle da 212
    assert binds[0]['inicio'] == date(2026, 12, 6)
    assert binds[0]['fim'] == date(2026, 12, 7)  # janela do dia corrente


# --- Repositório: insert append-only (nunca sobrescreve) -----------------------

class FakeInsertClient:
    def __init__(self):
        self.calls: list[dict[str, Any]] = []

    def request(self, method, table, *, query=None, body=None, prefer=None):
        self.calls.append({'method': method, 'table': table, 'query': query,
                           'body': body, 'prefer': prefer})
        return None


def test_repository_insere_sem_on_conflict():
    client = FakeInsertClient()
    repo = sync.IntradayRepository(Settings(), client=client)
    saved = repo.insert_readings([{'store_code': '212', 'gross_sales': 10}])

    assert saved == 1
    call = client.calls[0]
    assert call['method'] == 'POST'
    assert call['table'] == 'superus_sales_intraday'
    assert call['query'] is None            # append-only: nada de on_conflict/upsert
    assert call['body'] == [{'store_code': '212', 'gross_sales': 10}]


def test_repository_vazio_nao_chama_rede():
    client = FakeInsertClient()
    repo = sync.IntradayRepository(Settings(), client=client)
    assert repo.insert_readings([]) == 0
    assert client.calls == []


# --- Orquestração --------------------------------------------------------------

def test_capture_intraday_conta_lojas_salvas():
    client = FakeInsertClient()
    repo = sync.IntradayRepository(Settings(), client=client)

    def run_query(sql, binds):
        return [{'DIA': date(2026, 12, 6), 'GROSS_SALES': 100, 'NET_COST': 80,
                 'ITEM_QUANTITY': 5, 'COUPON_COUNT': 3}]

    result = sync.capture_intraday(
        run_query, repo, now=datetime(2026, 12, 6, 15, 0, tzinfo=UTC),
        today=date(2026, 12, 6), stores=[STORES['212'], STORES['307']],
    )
    assert result['status'] == 'PASS'
    assert result['captured'] == 2
    assert len(client.calls[0]['body']) == 2
