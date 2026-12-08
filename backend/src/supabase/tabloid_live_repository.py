"""Gravação do Tabloide ao vivo no Supabase (``tabloid_snapshots`` +
``tabloid_product_sales``), no contrato que :func:`sync_tabloid_live` espera.

Escreve nas MESMAS tabelas que o importador do HTM (:func:`import_tabloid`),
então as telas de tabloide consomem sem alteração. Cada ``reference_date`` tem
seu snapshot; antes de reinserir os produtos de um snapshot, apaga os antigos
daquele snapshot para que o conjunto reflita exatamente a coleta corrente (o
read-back fica exato).
"""
from __future__ import annotations

from decimal import Decimal, InvalidOperation
from typing import Any

from src.config.settings import Settings
from src.supabase.client import SupabaseHttpError, SupabaseRestClient

SNAPSHOT_CONFLICT = 'campaign_id,reference_date'
PRODUCT_CONFLICT = 'snapshot_id,store_code,product_code,product_name'
# O PostgREST corta cada resposta em no máximo 1000 linhas (max-rows), ignorando
# um limit maior. Para reler um snapshot inteiro, pagina-se com este tamanho.
READ_BACK_PAGE = 1000


def _same_number(left: Any, right: Any, tolerance: Decimal = Decimal('0.01')) -> bool:
    try:
        return abs(Decimal(str(left)) - Decimal(str(right))) <= tolerance
    except (InvalidOperation, TypeError, ValueError):
        return left == right


class TabloidLiveRepository:
    def __init__(self, settings: Settings) -> None:
        url, key = settings.require_supabase()
        self.client = SupabaseRestClient(url=url, key=key, timeout=settings.supabase_timeout)

    def upsert_snapshot(self, snapshot: dict[str, Any]) -> dict[str, Any]:
        saved = self.client.upsert('tabloid_snapshots', [snapshot], on_conflict=SNAPSHOT_CONFLICT)
        if not saved:
            raise SupabaseHttpError('Upsert de tabloid_snapshots não retornou a linha gravada.')
        return saved[0]

    def upsert_products(self, snapshot_id: Any, rows: list[dict[str, Any]]) -> int:
        # Limpa o conjunto anterior deste snapshot para refletir só a coleta atual.
        self.client.request(
            'DELETE', 'tabloid_product_sales', query={'snapshot_id': f'eq.{snapshot_id}'}
        )
        for offset in range(0, len(rows), 500):
            self.client.upsert(
                'tabloid_product_sales', rows[offset:offset + 500], on_conflict=PRODUCT_CONFLICT
            )
        return len(rows)

    def read_back(
        self, snapshot_id: Any, *, product_count: int, summary: dict[str, Any]
    ) -> dict[str, Any]:
        stored: list[dict[str, Any]] = []
        offset = 0
        while True:
            page = self.client.select(
                'tabloid_product_sales',
                select='sales_value',
                filters={'snapshot_id': f'eq.{snapshot_id}'},
                limit=READ_BACK_PAGE,
                offset=offset,
            )
            stored.extend(page)
            if len(page) < READ_BACK_PAGE:
                break
            offset += READ_BACK_PAGE
        total = round(sum(float(row.get('sales_value') or 0) for row in stored), 2)
        checks = {
            'product_count': len(stored) == product_count,
            'sales_value': _same_number(total, summary['sales_value']),
        }
        if not all(checks.values()):
            raise SupabaseHttpError(
                f'Read-back divergente para snapshot {snapshot_id}: '
                f'{checks} (gravado={len(stored)}/R${total}, '
                f'esperado={product_count}/R${summary["sales_value"]}).'
            )
        return {'checks': checks, 'stored_rows': len(stored), 'stored_sales_value': total}
