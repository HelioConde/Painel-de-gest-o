"""Gera os snapshots dos relatorios (Venda Diaria, Mensal, Fechamento, Eventos)
a partir do Oracle e grava na mesma tabela que as telas ja consomem.

Reaproveita por completo o planejador de periodos (``build_daily_plan``), o
montador/quality-gate (``build_sales_snapshot``) e o repositorio de snapshots.
A unica troca em relacao ao fluxo antigo (raspagem de tela) e a ORIGEM dos
numeros: ``collect_period_parsed`` le o Oracle no lugar do parser de HTML.
"""
from __future__ import annotations

from collections.abc import Callable
from datetime import UTC, date, datetime
from typing import Any
from uuid import uuid4

from src.business.planner import DateSource, ReportJob, build_daily_plan
from src.business.snapshots import build_sales_snapshot
from src.oracle.report_hierarchy import collect_period_parsed

RunQuery = Callable[[str, dict[str, Any]], list[dict[str, Any]]]


class SupportsUpsert:
    def upsert_rows(self, rows: list[dict[str, Any]]) -> list[dict[str, Any]]: ...
    def read_back(self, row: dict[str, Any]) -> dict[str, Any]: ...


def _finalize_row(row: dict[str, Any]) -> dict[str, Any]:
    row['updated_at'] = datetime.now(UTC).isoformat()
    # A coluna current_value/previous_value/difference_value é numeric(18,2).
    # Em eventos de quantidade (ex.: segunda_pizza) a soma pode ter mais casas;
    # arredondamos para 2 aqui para casar com o banco e passar o read-back
    # (os campos de quantidade de 4 casas vivem no JSONB details, intactos).
    cur = round(float(row['current_value']), 2)
    prev = round(float(row['previous_value']), 2)
    row['current_value'] = cur
    row['previous_value'] = prev
    row['difference_value'] = round(cur - prev, 2)
    # Mantém o payload leve, idêntico ao fluxo antigo (payload.py).
    row['payload'] = {
        'schema_version': 3,
        'details_column': 'details',
        'sector_count': row['sector_count'],
        'store_count': row['store_count'],
        'metric': row['metric'],
        'unit': row['unit'],
    }
    return row


def build_reports_rows(
    run_query: RunQuery,
    *,
    today: date | None = None,
    date_source: DateSource = DateSource.AUTO_SYSTEM_DATE,
    only: list[str] | None = None,
) -> tuple[list[dict[str, Any]], list[ReportJob]]:
    reference = today or datetime.now(UTC).astimezone().date()
    plan = build_daily_plan(reference, date_source)
    run_id = f'reports-live-{reference.isoformat()}-{uuid4().hex[:8]}'
    reference_date = reference.isoformat()

    rows: list[dict[str, Any]] = []
    used_jobs: list[ReportJob] = []
    for job in plan.jobs:
        if only and job.slug not in only:
            continue
        current = collect_period_parsed(run_query, job.current_period)
        previous = collect_period_parsed(run_query, job.previous_period)
        row = build_sales_snapshot(
            run_id=run_id,
            reference_date=reference_date,
            job=job,
            current=current,
            previous=previous,
        )
        rows.append(_finalize_row(row))
        used_jobs.append(job)
    return rows, used_jobs


def sync_reports_live(
    run_query: RunQuery,
    repository: SupportsUpsert,
    *,
    today: date | None = None,
    date_source: DateSource = DateSource.AUTO_SYSTEM_DATE,
    only: list[str] | None = None,
) -> dict[str, Any]:
    rows, _jobs = build_reports_rows(
        run_query, today=today, date_source=date_source, only=only
    )
    saved = repository.upsert_rows(rows)
    read_back = [repository.read_back(row) for row in rows]
    return {
        'status': 'PASS',
        'snapshot_count': len(rows),
        'upsert_returned_rows': len(saved),
        'jobs': [
            {
                'snapshot_type': row['snapshot_type'],
                'slug': row['slug'],
                'current_value': row['current_value'],
                'previous_value': row['previous_value'],
                'variation_percent': row['variation_percent'],
                'sector_count': row['sector_count'],
                'store_count': row['store_count'],
            }
            for row in rows
        ],
        'read_back': read_back,
        'synced_at': datetime.now(UTC).isoformat(),
    }
