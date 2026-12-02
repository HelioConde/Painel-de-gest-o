"""Snapshot de Venda em Tempo Real a partir do Oracle.

Reaproveita o coletor de hierarquia (``produtos_movimento``), o montador de
snapshot (``build_sales_snapshot``) e o repositório de snapshots, trocando
apenas o período: o 'atual' é HOJE (dia em andamento) e o 'anterior' é a
mesma quarta do ano passado, dia inteiro (−364).

``build_sales_hierarchy_pair`` já preenche os 17 setores com zero e o coletor
sempre emite as 6 lojas, então o quality gate (17 setores / 6 lojas) passa
mesmo com o dia só começando — não é preciso afrouxar nada.
"""
from __future__ import annotations

from collections.abc import Callable
from datetime import UTC, date, datetime
from typing import Any
from uuid import uuid4

from src.business.periods import realtime_periods
from src.business.planner import ReportJob, ReportKind
from src.business.snapshots import build_sales_snapshot
from src.oracle.report_hierarchy import collect_period_parsed
from src.supabase.reports_live_sync import _finalize_row

RunQuery = Callable[[str, dict[str, Any]], list[dict[str, Any]]]

REALTIME_SLUG = 'tempo-real'


class SupportsUpsert:
    def upsert_rows(self, rows: list[dict[str, Any]]) -> list[dict[str, Any]]: ...
    def read_back(self, row: dict[str, Any]) -> dict[str, Any]: ...


def build_realtime_row(run_query: RunQuery, *, today: date) -> dict[str, Any]:
    """Monta a linha de snapshot REALTIME para ``today`` (dia corrente)."""
    current_period, previous_period = realtime_periods(today)
    job = ReportJob(
        kind=ReportKind.REALTIME,
        slug=REALTIME_SLUG,
        current_period=current_period,
        previous_period=previous_period,
        metric='monetary',
        metadata={'name': 'Venda em Tempo Real', 'mode': 'REALTIME'},
    )
    current = collect_period_parsed(run_query, current_period)
    previous = collect_period_parsed(run_query, previous_period)
    run_id = f'realtime-{today.isoformat()}-{uuid4().hex[:8]}'
    row = build_sales_snapshot(
        run_id=run_id,
        reference_date=today.isoformat(),
        job=job,
        current=current,
        previous=previous,
    )
    return _finalize_row(row)


def sync_realtime(
    run_query: RunQuery,
    repository: SupportsUpsert,
    *,
    today: date | None = None,
) -> dict[str, Any]:
    """Coleta o dia corrente do Oracle e grava/relê o snapshot no Supabase."""
    today = today or datetime.now(UTC).astimezone().date()
    row = build_realtime_row(run_query, today=today)
    repository.upsert_rows([row])
    repository.read_back(row)
    return {
        'status': 'PASS',
        'snapshot_key': row['snapshot_key'],
        'current_value': row['current_value'],
        'previous_value': row['previous_value'],
        'store_count': row['store_count'],
        'synced_at': datetime.now(UTC).isoformat(),
    }
