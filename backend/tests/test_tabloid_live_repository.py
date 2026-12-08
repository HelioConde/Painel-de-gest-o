"""O read-back do ``TabloidLiveRepository`` precisa paginar além do teto de
1000 linhas que o PostgREST devolve por resposta. Sem isso, um snapshot com
mais de 1000 produtos relê só as 1000 primeiras e acusa divergência falsa
(foi o que derrubou o passo ``tabloide`` no job diário)."""
from __future__ import annotations

from src.supabase.tabloid_live_repository import TabloidLiveRepository

SERVER_CAP = 1000  # teto de linhas que o PostgREST devolve por chamada


class _CappedClient:
    """Simula o PostgREST: devolve no máximo ``SERVER_CAP`` linhas por chamada,
    respeitando ``offset``; um ``limit`` maior que o teto é cortado, como no
    servidor real."""

    def __init__(self, sales_values: list[float]) -> None:
        self._rows = [{'sales_value': v} for v in sales_values]
        self.calls: list[tuple[int | None, int | None]] = []

    def select(self, table, *, select, filters, limit=None, offset=None):
        self.calls.append((offset, limit))
        off = offset or 0
        window = self._rows[off:off + SERVER_CAP]
        if limit is not None:
            window = window[: min(limit, SERVER_CAP)]
        return window


def _repo_with_client(client: _CappedClient) -> TabloidLiveRepository:
    repo = TabloidLiveRepository.__new__(TabloidLiveRepository)
    repo.client = client
    return repo


def test_read_back_pagina_alem_de_1000_linhas():
    valores = [1.0] * 1915  # 1915 produtos, R$1,00 cada => R$1915,00
    client = _CappedClient(valores)
    repo = _repo_with_client(client)

    result = repo.read_back('snap-1', product_count=1915, summary={'sales_value': 1915.0})

    assert result['stored_rows'] == 1915
    assert result['stored_sales_value'] == 1915.0
    assert len(client.calls) >= 2  # provou que pediu mais de uma página


def test_read_back_uma_pagina_quando_cabe():
    valores = [2.0] * 300  # 300 produtos => R$600,00, uma página só
    client = _CappedClient(valores)
    repo = _repo_with_client(client)

    result = repo.read_back('snap-2', product_count=300, summary={'sales_value': 600.0})

    assert result['stored_rows'] == 300
    assert result['stored_sales_value'] == 600.0
