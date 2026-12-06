"""Sincroniza agregados de venda do Oracle para o Supabase.

Lê PRODUTOS_MOVIMENTO (loja/dia e loja/dia/setor) e RESUMO_MENSAL_VENDAS
(loja/mês/produto), mapeia para o padrão do Painel (store_code) e grava nas
tabelas superus_sales_* via upsert. O frontend (GitHub Pages) lê do Supabase.

Lucro = venda - custo (a coluna LUCRO do movimento é inconfiável).
"""
from __future__ import annotations

from collections.abc import Callable, Iterable
from datetime import UTC, date, datetime, timedelta
from typing import Any

from src.config.settings import Settings
from src.config.stores import STORES, Store
from src.oracle import sales_queries
from src.supabase.client import SupabaseRestClient

RunQuery = Callable[[str, dict[str, Any]], list[dict[str, Any]]]

DAILY_STORE_CONFLICT = 'store_code,sales_date'
DAILY_SECTOR_CONFLICT = 'store_code,sales_date,sector_code'
MONTHLY_PRODUCT_CONFLICT = 'store_code,month_start,product_code'


def _iso_date(value: Any) -> str:
    if isinstance(value, datetime):
        return value.date().isoformat()
    if isinstance(value, date):
        return value.isoformat()
    return str(value)[:10]


def _money(value: Any) -> float:
    return round(float(value or 0), 2)


def _qty(value: Any) -> float:
    return round(float(value or 0), 3)


def _int(value: Any) -> int:
    return int(value or 0)


def _first_of_month(value: date) -> date:
    return value.replace(day=1)


def _first_of_next_month(value: date) -> date:
    if value.month == 12:
        return date(value.year + 1, 1, 1)
    return date(value.year, value.month + 1, 1)


def build_daily_store_rows(oracle_rows: Iterable[dict[str, Any]], store_code: str) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for row in oracle_rows:
        sales = _money(row.get('GROSS_SALES'))
        cost = _money(row.get('NET_COST'))
        rows.append({
            'store_code': store_code,
            'sales_date': _iso_date(row.get('DIA')),
            'gross_sales': sales,
            'net_cost': cost,
            'gross_profit': round(sales - cost, 2),
            'item_quantity': _qty(row.get('ITEM_QUANTITY')),
            'coupon_count': _int(row.get('COUPON_COUNT')),
        })
    return rows


def build_daily_sector_rows(
    oracle_rows: Iterable[dict[str, Any]], store_code: str, sector_names: dict[int, str]
) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for row in oracle_rows:
        sales = _money(row.get('GROSS_SALES'))
        cost = _money(row.get('NET_COST'))
        sector_code = _int(row.get('SECTOR_CODE'))
        rows.append({
            'store_code': store_code,
            'sales_date': _iso_date(row.get('DIA')),
            'sector_code': sector_code,
            'sector_name': sector_names.get(sector_code, ''),
            'gross_sales': sales,
            'gross_profit': round(sales - cost, 2),
            'item_quantity': _qty(row.get('ITEM_QUANTITY')),
        })
    return rows


def build_monthly_product_rows(
    oracle_rows: Iterable[dict[str, Any]], store_code: str, sector_names: dict[int, str]
) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for row in oracle_rows:
        sales = _money(row.get('GROSS_SALES'))
        cost = _money(row.get('NET_COST'))
        sector_code = _int(row.get('SECTOR_CODE'))
        rows.append({
            'store_code': store_code,
            'month_start': _iso_date(row.get('MES')),
            'product_code': _int(row.get('PRODUCT_CODE')),
            'product_name': str(row.get('PRODUCT_NAME') or '').strip(),
            'sector_code': sector_code,
            'sector_name': sector_names.get(sector_code, ''),
            'quantity': _qty(row.get('QUANTITY')),
            'gross_sales': sales,
            'gross_profit': round(sales - cost, 2),
            'promo_quantity': _qty(row.get('PROMO_QUANTITY')),
            'promo_sales': _money(row.get('PROMO_SALES')),
        })
    return rows


class LiveSalesRepository:
    """Grava os agregados nas tabelas superus_sales_* (upsert por chave)."""

    def __init__(self, settings: Settings, client: SupabaseRestClient | None = None) -> None:
        self.daily_store_table = settings.supabase_sales_daily_store_table
        self.daily_sector_table = settings.supabase_sales_daily_sector_table
        self.monthly_product_table = settings.supabase_sales_monthly_product_table
        if client is None:
            url, key = settings.require_supabase()
            client = SupabaseRestClient(url=url, key=key, timeout=settings.supabase_timeout)
        self.client = client

    def _upsert_batched(self, table: str, rows: list[dict[str, Any]], conflict: str, size: int = 500) -> int:
        saved = 0
        for start in range(0, len(rows), size):
            chunk = rows[start:start + size]
            if chunk:
                self.client.upsert(table, chunk, on_conflict=conflict)
                saved += len(chunk)
        return saved

    def upsert_daily_store(self, rows: list[dict[str, Any]]) -> int:
        return self._upsert_batched(self.daily_store_table, rows, DAILY_STORE_CONFLICT)

    def upsert_daily_sector(self, rows: list[dict[str, Any]]) -> int:
        return self._upsert_batched(self.daily_sector_table, rows, DAILY_SECTOR_CONFLICT)

    def upsert_monthly_product(self, rows: list[dict[str, Any]]) -> int:
        return self._upsert_batched(self.monthly_product_table, rows, MONTHLY_PRODUCT_CONFLICT)

    def refresh_matviews(self) -> Any:
        """Reagrega as matviews de inteligência (venda por setor, sem giro) após o
        sync mensal trazer dado novo — mantém Curva ABC / Venda por Setor frescas."""
        return self.client.rpc('refresh_insights_matviews')

    def _latest(self, table: str, column: str, store_code: str) -> date | None:
        rows = self.client.request('GET', table, query={
            'select': column, 'store_code': f'eq.{store_code}',
            'order': f'{column}.desc', 'limit': '1',
        })
        if rows and rows[0].get(column):
            return date.fromisoformat(str(rows[0][column])[:10])
        return None

    def latest_daily_date(self, store_code: str) -> date | None:
        return self._latest(self.daily_store_table, 'sales_date', store_code)

    def latest_monthly_month(self, store_code: str) -> date | None:
        return self._latest(self.monthly_product_table, 'month_start', store_code)


def _sync_one_store(
    run_query: RunQuery,
    repository: LiveSalesRepository,
    store: Store,
    daily_start: date,
    daily_end: date,
    monthly_start: date,
    monthly_end: date,
    sector_names: dict[int, str],
) -> dict[str, int]:
    loja = int(store.superus_code)
    store_rows = build_daily_store_rows(
        sales_queries.fetch_daily_store(run_query, loja, daily_start, daily_end), store.code
    )
    sector_rows = build_daily_sector_rows(
        sales_queries.fetch_daily_sector(run_query, loja, daily_start, daily_end), store.code, sector_names
    )
    product_rows = build_monthly_product_rows(
        sales_queries.fetch_monthly_product(run_query, loja, monthly_start, monthly_end),
        store.code, sector_names,
    )
    return {
        'daily_store': repository.upsert_daily_store(store_rows),
        'daily_sector': repository.upsert_daily_sector(sector_rows),
        'monthly_product': repository.upsert_monthly_product(product_rows),
    }


def plan_store_windows(
    today: date,
    latest_daily: date | None,
    latest_monthly: date | None,
    *,
    rolling_days: int,
    history_start: date,
) -> tuple[date, date, date, date]:
    """Decide as janelas a sincronizar por loja a partir das marcas d'água.

    Primeira vez (sem dados): enche a janela móvel diária e o histórico mensal.
    Depois: reenvia a partir da última marca (sempre reprocessa os últimos dias/
    o mês corrente) e preenche para a frente qualquer período que ficou faltando.
    """
    if latest_daily is None:
        daily_start = today - timedelta(days=rolling_days)
    else:
        daily_start = min(latest_daily - timedelta(days=1), today - timedelta(days=1))
    daily_end = today + timedelta(days=1)

    if latest_monthly is None:
        monthly_start = history_start
    else:
        monthly_start = min(latest_monthly, _first_of_month(today))
    monthly_end = _first_of_next_month(today)

    return daily_start, daily_end, monthly_start, monthly_end


def sync_live_sales(
    run_query: RunQuery,
    repository: LiveSalesRepository,
    *,
    daily_start: date,
    daily_end: date,
    monthly_start: date,
    monthly_end: date,
    stores: Iterable[Store] | None = None,
) -> dict[str, Any]:
    """Sincronização com janelas explícitas (modo manual / backfill de intervalo)."""
    stores = list(stores) if stores is not None else list(STORES.values())
    sector_names = sales_queries.fetch_sector_names(run_query)

    totals = {'daily_store': 0, 'daily_sector': 0, 'monthly_product': 0}
    per_store: list[dict[str, Any]] = []
    for store in stores:
        counts = _sync_one_store(
            run_query, repository, store, daily_start, daily_end, monthly_start, monthly_end, sector_names
        )
        for key in totals:
            totals[key] += counts[key]
        per_store.append({'store_code': store.code, 'loja': int(store.superus_code), **counts})

    return {'status': 'PASS', 'totals': totals, 'stores': per_store}


def sync_live_sales_auto(
    run_query: RunQuery,
    repository: LiveSalesRepository,
    *,
    today: date | None = None,
    rolling_days: int = 120,
    history_start: date | None = None,
    stores: Iterable[Store] | None = None,
) -> dict[str, Any]:
    """Sincronização auto-suficiente: detecta o que falta por loja e preenche.

    Na primeira execução enche o histórico (mês desde ``history_start`` e os
    últimos ``rolling_days`` dias). Nas seguintes só atualiza o recente.
    """
    today = today or datetime.now(UTC).astimezone().date()
    history_start = history_start or date(today.year - 1, 1, 1)
    stores = list(stores) if stores is not None else list(STORES.values())
    sector_names = sales_queries.fetch_sector_names(run_query)

    totals = {'daily_store': 0, 'daily_sector': 0, 'monthly_product': 0}
    per_store: list[dict[str, Any]] = []
    for store in stores:
        daily_start, daily_end, monthly_start, monthly_end = plan_store_windows(
            today,
            repository.latest_daily_date(store.code),
            repository.latest_monthly_month(store.code),
            rolling_days=rolling_days,
            history_start=history_start,
        )
        counts = _sync_one_store(
            run_query, repository, store, daily_start, daily_end, monthly_start, monthly_end, sector_names
        )
        for key in totals:
            totals[key] += counts[key]
        per_store.append({
            'store_code': store.code, 'loja': int(store.superus_code),
            'daily_desde': daily_start.isoformat(), 'mensal_desde': monthly_start.isoformat(),
            **counts,
        })

    return {'status': 'PASS', 'totals': totals, 'stores': per_store, 'today': today.isoformat()}
