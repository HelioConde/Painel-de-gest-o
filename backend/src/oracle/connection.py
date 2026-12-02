"""Conexão somente-leitura com o Oracle do SUPERUS (modo thin, sem client).

Isolada aqui para os módulos de consulta/sync permanecerem testáveis sem banco.
A senha vem do .env via Settings e nunca é registrada em log.
"""
from __future__ import annotations

from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

from src.config.settings import Settings


@contextmanager
def oracle_run_query(settings: Settings) -> Iterator[Any]:
    """Abre uma conexão e entrega um ``run_query(sql, binds) -> list[dict]``."""
    import oracledb  # import tardio: só necessário quando há banco de verdade

    user, password, dsn = settings.require_oracle()
    connection = oracledb.connect(user=user, password=password, dsn=dsn)
    try:
        def run_query(sql: str, binds: dict[str, Any]) -> list[dict[str, Any]]:
            with connection.cursor() as cursor:
                cursor.execute(sql, binds)
                columns = [col[0] for col in cursor.description]
                return [dict(zip(columns, row)) for row in cursor.fetchall()]

        yield run_query
    finally:
        connection.close()
