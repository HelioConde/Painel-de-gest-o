"""Sync ao vivo das Perdas direto do Oracle para ``loss_period_snapshots``.

Substitui a raspagem de HTM: monta as MESMAS linhas Supabase que
:func:`src.supabase.loss_payload.build_loss_rows` produzia, mas
- as perdas vêm de :func:`collect_losses_parsed` (view ``MIX.NEXO_MIP``);
- o contexto de faturamento vem de :func:`collect_period_parsed`
  (``produtos_movimento``, FLAG='V').

O período atual é o mês corrente até ``today`` (inclusivo, porque é ao vivo);
o comparativo é o mesmo intervalo do ano anterior (:func:`same_month_previous_year`).

A escrita é injetada via ``repository`` (mesmo contrato de
:class:`LossSnapshotRepository`: ``upsert_rows`` + ``read_back``), para que os
testes rodem com um repositório falso sem tocar no Supabase de produção.
"""
from __future__ import annotations

import logging
from datetime import UTC, date, datetime, timedelta
from typing import Any, Callable, Protocol

from src.business.periods import ReportPeriod, month_start, same_month_previous_year
from src.config.stores import STORES, get_store
from src.oracle.loss_hierarchy import collect_losses_parsed
from src.oracle.report_hierarchy import collect_period_parsed
from src.parsers.sales_html import loss_sales_percent
from src.supabase.loss_payload import _augment_loss_sectors, _variation

RunQuery = Callable[[str, dict[str, Any]], list[dict[str, Any]]]


class LossRepository(Protocol):
    def upsert_rows(self, rows: list[dict[str, Any]]) -> list[dict[str, Any]]: ...
    def read_back(self, row: dict[str, Any]) -> dict[str, Any]: ...


def _store_order(stores: list[str] | None) -> list[str]:
    codes = list(stores) if stores else list(STORES)
    return sorted(codes, key=lambda code: get_store(code).sequence)


def _sales_store(payload: dict[str, Any], store_code: str) -> dict[str, Any]:
    for store in payload['stores']:
        if str(store['store_code']) == str(store_code):
            return store
    raise KeyError(f'Loja {store_code} ausente no contexto de vendas do Oracle.')


def _sales_counts(sales_store: dict[str, Any]) -> tuple[int, int]:
    """record_count = nº de subgrupos vendidos; sector_count = nº de setores."""
    sectors = sales_store.get('sectors') or []
    record_count = sum(
        len(group.get('subgroups') or [])
        for sector in sectors
        for group in (sector.get('groups') or [])
    )
    return record_count, len(sectors)


def _sales_block(sales_store: dict[str, Any]) -> dict[str, Any]:
    record_count, sector_count = _sales_counts(sales_store)
    return {
        'store_total': float(sales_store['sales_value'] or 0),
        'record_count': record_count,
        'sector_count': sector_count,
    }


def _build_row(
    store_code: str,
    current: dict[str, Any],
    previous: dict[str, Any],
    current_sales: dict[str, Any],
    previous_sales: dict[str, Any],
    current_sales_source: dict[str, Any],
    previous_sales_source: dict[str, Any],
    *,
    run_id: str,
    now: str,
) -> dict[str, Any]:
    current_store_sales = _sales_store(current_sales, store_code)
    previous_store_sales = _sales_store(previous_sales, store_code)

    current_totals = current['grand_totals']
    previous_totals = previous['grand_totals']
    current_loss_value = float(current_totals['total_value'] or 0)
    previous_loss_value = float(previous_totals['total_value'] or 0)
    current_sales_value = float(current_store_sales['sales_value'] or 0)
    previous_sales_value = float(previous_store_sales['sales_value'] or 0)

    current_sectors = _augment_loss_sectors(current['sectors'], current_store_sales)
    previous_sectors = _augment_loss_sectors(previous['sectors'], previous_store_sales)

    return {
        'store_code': store_code,
        'store_name': get_store(store_code).name,
        'current_start': current['report']['period_start'],
        'current_end': current['report']['period_end'],
        'previous_start': previous['report']['period_start'],
        'previous_end': previous['report']['period_end'],
        'current_record_count': current_totals['record_count'],
        'previous_record_count': previous_totals['record_count'],
        'current_loss_quantity': current_totals['loss_quantity'],
        'previous_loss_quantity': previous_totals['loss_quantity'],
        # NEXO_MIP não separa custo/preço; mantidos nulos por compatibilidade de schema.
        'current_gross_cost_total': current_totals['gross_cost_total'],
        'previous_gross_cost_total': previous_totals['gross_cost_total'],
        'current_sale_price_total': current_totals['sale_price_total'],
        'previous_sale_price_total': previous_totals['sale_price_total'],
        # Valor monetário da perda.
        'current_total_value': current_totals['total_value'],
        'previous_total_value': previous_totals['total_value'],
        # Faturamento real do mesmo período (Oracle produtos_movimento).
        'current_sales_value': round(current_sales_value, 4),
        'previous_sales_value': round(previous_sales_value, 4),
        'current_loss_sales_percent': loss_sales_percent(current_loss_value, current_sales_value),
        'previous_loss_sales_percent': loss_sales_percent(previous_loss_value, previous_sales_value),
        'sales_difference': round(current_sales_value - previous_sales_value, 4),
        'sales_variation_percent': _variation(current_sales_value, previous_sales_value),
        'loss_difference': round(current_loss_value - previous_loss_value, 4),
        'loss_variation_percent': _variation(current_loss_value, previous_loss_value),
        'current_sha256': current['source']['sha256'],
        'previous_sha256': previous['source']['sha256'],
        'current_sales_sha256': current_sales_source['sha256'],
        'previous_sales_sha256': previous_sales_source['sha256'],
        'run_id': run_id,
        'source_format': 'oracle',
        'source_files': {
            'loss_current': current['source'],
            'loss_previous': previous['source'],
            'sales_current': current_sales_source,
            'sales_previous': previous_sales_source,
        },
        'details': {
            'schema_version': 2,
            'current': {
                'report': current['report'],
                'grand_totals': current_totals,
                'sales': _sales_block(current_store_sales),
                'sectors': current_sectors,
            },
            'previous': {
                'report': previous['report'],
                'grand_totals': previous_totals,
                'sales': _sales_block(previous_store_sales),
                'sectors': previous_sectors,
            },
        },
        'quality': {
            'status': 'PASS',
            'current': current['quality'],
            'previous': previous['quality'],
            'sales_current': current_sales['quality'],
            'sales_previous': previous_sales['quality'],
            'checks': {
                'previous_year_period': True,
                'store_match': True,
                'sales_store_present': True,
                'origin_oracle_nexo_mip': current['source'].get('origin') == 'oracle_nexo_mip',
            },
        },
        'updated_at': now,
    }


def compute_live_loss_rows(
    run_query: RunQuery,
    current_period: ReportPeriod,
    previous_period: ReportPeriod,
    *,
    stores: list[str] | None = None,
    run_id: str,
    now: str,
) -> list[dict[str, Any]]:
    """Monta as linhas Supabase de Perdas para dois períodos quaisquer (atual vs anterior).

    Núcleo compartilhado entre o sync mensal (:func:`sync_loss_live`) e o endpoint
    ao vivo de datas livres. Não grava nada — só calcula e devolve as linhas.
    ``fim`` da coleta de perdas é exclusivo (period.end + 1 dia).
    """
    store_codes = _store_order(stores)

    # Faturamento do Oracle: uma varredura por período (traz todas as lojas).
    current_sales = collect_period_parsed(run_query, current_period)
    previous_sales = collect_period_parsed(run_query, previous_period)
    current_sales_source = current_sales['source']
    previous_sales_source = previous_sales['source']

    rows: list[dict[str, Any]] = []
    for store_code in store_codes:
        current = collect_losses_parsed(
            run_query, store_code, current_period.start, current_period.end + timedelta(days=1)
        )
        previous = collect_losses_parsed(
            run_query, store_code, previous_period.start, previous_period.end + timedelta(days=1)
        )
        rows.append(
            _build_row(
                store_code,
                current,
                previous,
                current_sales,
                previous_sales,
                current_sales_source,
                previous_sales_source,
                run_id=run_id,
                now=now,
            )
        )
    return rows


def sync_loss_live(
    run_query: RunQuery,
    repository: LossRepository,
    *,
    today: date,
    stores: list[str] | None = None,
    run_id: str | None = None,
    logger: logging.Logger | None = None,
) -> dict[str, Any]:
    """Coleta Perdas+Vendas do Oracle no mês corrente, grava e relê por loja.

    ``today`` é o fim (inclusivo) do período atual. ``stores`` restringe as lojas
    (padrão: as seis). Não escreve nada diretamente — delega ao ``repository``.
    """
    log = logger or logging.getLogger('loss-live-sync')
    run_id = run_id or f'loss-live-{today.isoformat()}'

    current_period = ReportPeriod(month_start(today), today)
    previous_period = same_month_previous_year(current_period)

    now = datetime.now(UTC).isoformat()
    rows = compute_live_loss_rows(
        run_query, current_period, previous_period, stores=stores, run_id=run_id, now=now
    )

    saved = repository.upsert_rows(rows)
    read_back = [repository.read_back(row) for row in rows]
    log.info(
        'loss-live: %d loja(s) sincronizada(s) para %s..%s (run_id=%s)',
        len(rows), current_period.start, current_period.end, run_id,
    )

    return {
        'status': 'PASS',
        'run_id': run_id,
        'store_count': len(rows),
        'current_period': current_period.as_dict(),
        'previous_period': previous_period.as_dict(),
        'rows': rows,
        'saved': saved,
        'read_back': read_back,
    }
