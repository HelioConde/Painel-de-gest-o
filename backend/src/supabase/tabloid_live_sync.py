"""Sync ao vivo do Tabloide direto do Oracle para ``tabloid_snapshots``.

Substitui a raspagem do relatório "Vendas Promoção" do SUPERUS
(:func:`src.app.controller.collect_tabloid_command`). Monta os MESMOS registros
que :func:`src.parsers.tabloid_html.parse_tabloid_html` produzia — reaproveitando
:func:`product_family` para derivar família/variante do nome — mas a venda vem
de :func:`fetch_tabloid_sales` (``produtos_movimento``, FLAG='V', TIPOPROMOCAO=1).

A escrita é injetada via ``repository`` (``upsert_snapshot`` + ``upsert_products``
+ ``read_back``), para os testes rodarem com um repositório falso sem tocar no
Supabase de produção. Com isso o SUPERUS sai de vez do painel.
"""
from __future__ import annotations

import hashlib
import json
import logging
from datetime import UTC, date, datetime, timedelta
from typing import Any, Callable, Protocol

from src.config.stores import STORES, get_store
from src.oracle.tabloid_queries import fetch_tabloid_sales
from src.parsers.tabloid_html import _clean, product_family

RunQuery = Callable[[str, dict[str, Any]], list[dict[str, Any]]]


class TabloidRepository(Protocol):
    def upsert_snapshot(self, snapshot: dict[str, Any]) -> dict[str, Any]: ...
    def upsert_products(self, snapshot_id: Any, rows: list[dict[str, Any]]) -> int: ...
    def read_back(
        self, snapshot_id: Any, *, product_count: int, summary: dict[str, Any]
    ) -> dict[str, Any]: ...


def _store_order(stores: list[str] | None) -> list[str]:
    codes = list(stores) if stores else list(STORES)
    return sorted(codes, key=lambda code: get_store(code).sequence)


def build_tabloid_records(
    run_query: RunQuery,
    stores: list[str],
    inicio: date,
    fim: date,
    *,
    overrides: dict[str, str] | None = None,
) -> list[dict[str, Any]]:
    """Monta os registros no contrato do parser, loja a loja (``fim`` exclusivo)."""
    records: list[dict[str, Any]] = []
    for store_code in stores:
        store = get_store(store_code)
        for row in fetch_tabloid_sales(run_query, int(store.superus_code), inicio, fim):
            name = _clean(row.get('product_name') or '').upper()
            family_key, family_name, package_size, variant_name = product_family(name, overrides)
            records.append(
                {
                    'store_code': store_code,
                    'store_name': store.name,
                    'product_code': row['product_code'],
                    'product_name': name,
                    'family_key': family_key,
                    'family_name': family_name,
                    'package_size': package_size,
                    'variant_name': variant_name,
                    'quantity': row['quantity'],
                    'sales_value': row['sales_value'],
                }
            )
    return records


def _summarize(records: list[dict[str, Any]]) -> dict[str, Any]:
    return {
        'source': 'oracle',
        'store_count': len({r['store_code'] for r in records}),
        'product_count': len(records),
        'family_count': len({r['family_key'] for r in records}),
        'quantity': round(sum(r['quantity'] for r in records), 3),
        'sales_value': round(sum(r['sales_value'] for r in records), 2),
    }


def _digest(records: list[dict[str, Any]], period_start: str, period_end: str) -> str:
    """Hash determinístico da coleta (detecta mudança de dados entre runs)."""
    canonical = json.dumps(
        {
            'period': [period_start, period_end],
            'records': sorted(
                (
                    [r['store_code'], r['product_code'], r['product_name'],
                     r['quantity'], r['sales_value']]
                    for r in records
                ),
            ),
        },
        ensure_ascii=False,
        sort_keys=True,
    )
    return hashlib.sha256(canonical.encode('utf-8')).hexdigest()


def sync_tabloid_live(
    run_query: RunQuery,
    repository: TabloidRepository,
    *,
    today: date,
    campaign: dict[str, Any],
    stores: list[str] | None = None,
    overrides: dict[str, str] | None = None,
    logger: logging.Logger | None = None,
) -> dict[str, Any]:
    """Coleta a venda de tabloide da campanha (até ``today``), grava e relê.

    ``campaign`` é o dict de ``tabloid_campaigns`` (id, start_date, end_date...).
    O período é [start_date, min(today, end_date)] inclusivo; a janela do Oracle
    fecha em ``end + 1 dia`` (exclusivo). Não escreve nada diretamente — delega ao
    ``repository``, no mesmo contrato de :class:`TabloidLiveRepository`.
    """
    log = logger or logging.getLogger('tabloide-live-sync')

    start = date.fromisoformat(str(campaign['start_date']))
    end = min(today, date.fromisoformat(str(campaign['end_date'])))
    if end < start:
        raise RuntimeError('A campanha de tabloide ainda não iniciou.')

    store_codes = _store_order(stores)
    records = build_tabloid_records(
        run_query, store_codes, start, end + timedelta(days=1), overrides=overrides
    )

    period_start = start.isoformat()
    period_end = end.isoformat()
    reference_date = end.isoformat()
    summary = _summarize(records)
    source_hash = _digest(records, period_start, period_end)

    snapshot_row = {
        'campaign_id': str(campaign['id']),
        'reference_date': reference_date,
        'period_start': period_start,
        'period_end': period_end,
        'source_file_hash': source_hash,
        'metadata': summary,
    }
    saved_snapshot = repository.upsert_snapshot(snapshot_row)
    snapshot_id = saved_snapshot['id']

    product_rows = [{**record, 'snapshot_id': snapshot_id} for record in records]
    repository.upsert_products(snapshot_id, product_rows)
    read_back = repository.read_back(
        snapshot_id, product_count=len(product_rows), summary=summary
    )

    log.info(
        'tabloide-live: %d produto(s) em %d loja(s) para %s..%s (campanha=%s)',
        len(records), summary['store_count'], period_start, period_end, campaign.get('id'),
    )

    return {
        'status': 'PASS',
        'campaign_id': str(campaign['id']),
        'snapshot_id': snapshot_id,
        'reference_date': reference_date,
        'period_start': period_start,
        'period_end': period_end,
        'store_count': summary['store_count'],
        'product_count': summary['product_count'],
        'summary': summary,
        'records': records,
        'read_back': read_back,
        'generated_at': datetime.now(UTC).isoformat(),
    }
