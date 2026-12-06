"""Captura intraday para a futura curva de previsão de fechamento do dia.

O Oracle carimba toda venda do dia em 00:00 — não há hora na origem (confirmado:
MAX(data) = 'YYYY-MM-DD 00:00:00'). Logo a curva "quanto % do dia já vendeu até
agora" NÃO pode ser reconstruída do histórico; ela só existe se a observarmos ao
longo do dia. Este módulo grava, a cada ciclo do real-time (~5 min), uma leitura
APPEND-ONLY por loja: venda acumulada de HOJE + o horário real da captura.

Nada é sobrescrito (ao contrário do snapshot de Venda em Tempo Real, que faz
upsert): a série temporal é a matéria-prima da curva, construída depois, com
dado maduro (~2-3 semanas). Enquanto a tabela não existir no Supabase, o real-
time segue normal — o chamador trata a falha de gravação de forma resiliente.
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


def _money(value: Any) -> float:
    return round(float(value or 0), 2)


def _qty(value: Any) -> float:
    return round(float(value or 0), 3)


def _int(value: Any) -> int:
    return int(value or 0)


def build_intraday_rows(
    run_query: RunQuery,
    *,
    now: datetime,
    today: date,
    stores: Iterable[Store] | None = None,
) -> list[dict[str, Any]]:
    """Uma leitura por loja: venda acumulada de HOJE + horário da captura.

    Loja ainda sem venda no dia entra com zeros — a curva precisa do ponto zero
    para saber a fração do dia já decorrida.
    """
    stores = list(stores) if stores is not None else list(STORES.values())
    captured_at = now.astimezone(UTC).isoformat()
    business_date = today.isoformat()

    rows: list[dict[str, Any]] = []
    for store in stores:
        daily = sales_queries.fetch_daily_store(
            run_query, int(store.superus_code), today, today + timedelta(days=1)
        )
        row = daily[0] if daily else {}
        rows.append({
            'captured_at': captured_at,
            'business_date': business_date,
            'store_code': store.code,
            'gross_sales': _money(row.get('GROSS_SALES')),
            'item_quantity': _qty(row.get('ITEM_QUANTITY')),
            'coupon_count': _int(row.get('COUPON_COUNT')),
        })
    return rows


class IntradayRepository:
    """Grava leituras intraday (append-only, nunca sobrescreve)."""

    def __init__(self, settings: Settings, client: SupabaseRestClient | None = None) -> None:
        self.table = settings.supabase_sales_intraday_table
        if client is None:
            url, key = settings.require_supabase()
            client = SupabaseRestClient(url=url, key=key, timeout=settings.supabase_timeout)
        self.client = client

    def insert_readings(self, rows: list[dict[str, Any]]) -> int:
        if not rows:
            return 0
        # POST sem on_conflict: insere linhas novas, nunca mescla/sobrescreve.
        self.client.request('POST', self.table, body=rows, prefer='return=minimal')
        return len(rows)


def capture_intraday(
    run_query: RunQuery,
    repository: IntradayRepository,
    *,
    now: datetime | None = None,
    today: date | None = None,
    stores: Iterable[Store] | None = None,
) -> dict[str, Any]:
    """Lê o acumulado de hoje por loja e grava uma leitura intraday append-only."""
    now = now or datetime.now(UTC).astimezone()
    today = today or now.date()
    rows = build_intraday_rows(run_query, now=now, today=today, stores=stores)
    saved = repository.insert_readings(rows)
    return {
        'status': 'PASS',
        'captured': saved,
        'captured_at': rows[0]['captured_at'] if rows else None,
    }
