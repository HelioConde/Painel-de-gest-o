"""Endpoint ao vivo das Perdas: datas livres calculadas direto do Oracle.

O painel é estático (GitHub Pages) e o Oracle vive no PC. Este handler expõe,
de forma segura, o MESMO cálculo do sync mensal, mas para um intervalo de datas
qualquer (atual vs mesmas datas do ano anterior) — replicando o que o gestor
faz à mão no SUPERUS (Data Inicial/Final, ano contra ano, loja a loja).

Fica atrás de um token (vai exposto via Tailscale Funnel) e só lê o Oracle. O
handler é puro (recebe ``run_query`` e o payload), para rodar nos testes sem
socket nem banco; :mod:`src.live.loss_server` é só o invólucro HTTP.
"""
from __future__ import annotations

from datetime import UTC, date, datetime
from typing import Any, Callable

from src.business.periods import ReportPeriod, same_month_previous_year
from src.config.settings import ConfigurationError
from src.config.stores import get_store
from src.supabase.loss_live_sync import compute_live_loss_rows

RunQuery = Callable[[str, dict[str, Any]], list[dict[str, Any]]]

# Intervalo máximo aceito: um ano inteiro (bissexto incluso). Protege o Oracle
# de uma varredura absurda vinda de fora.
MAX_RANGE_DAYS = 366


class LiveLossError(Exception):
    """Erro de validação/autorização, mapeado direto para status HTTP."""

    def __init__(self, code: str, status: int, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.status = status


def resolve_live_periods(start: date, end: date) -> tuple[ReportPeriod, ReportPeriod]:
    """Intervalo livre → (atual, mesmas datas do ano anterior)."""
    current = ReportPeriod(start, end)
    previous = same_month_previous_year(current)
    return current, previous


def _parse_date(value: Any, field: str) -> date:
    try:
        return date.fromisoformat(str(value))
    except (TypeError, ValueError):
        raise LiveLossError('INVALID_DATE', 400, f'Data inválida em "{field}": use AAAA-MM-DD.')


def _validate_stores(stores: Any) -> list[str] | None:
    if stores is None:
        return None
    if not isinstance(stores, (list, tuple)):
        raise LiveLossError('INVALID_STORE', 400, 'O campo "stores" deve ser uma lista de códigos.')
    codes: list[str] = []
    for code in stores:
        try:
            codes.append(get_store(str(code)).code)
        except ConfigurationError:
            raise LiveLossError('INVALID_STORE', 400, f'Loja inválida: {code}.')
    return codes or None


VerifyToken = Callable[[str], Any]


def handle_live_loss_request(
    payload: dict[str, Any],
    run_query: RunQuery,
    *,
    verify_token: VerifyToken | None,
    provided_token: str | None,
    today: date,
    run_id: str | None = None,
    now: str | None = None,
) -> dict[str, Any]:
    """Valida, autoriza e calcula as Perdas ao vivo para um intervalo livre.

    A autorização reusa o login do painel: ``verify_token`` recebe o JWT da
    sessão e devolve o usuário (verdadeiro) ou algo falso/``None`` se inválido.
    Levanta :class:`LiveLossError` (com ``status``) em qualquer problema de
    autorização ou validação; caso contrário devolve o corpo de resposta.
    """
    # Fail-closed: sem verificador configurado no servidor, o endpoint não serve.
    if verify_token is None:
        raise LiveLossError(
            'AUTH_NOT_CONFIGURED', 503,
            'O endpoint ao vivo não está configurado (autenticação ausente no servidor).',
        )
    if not provided_token:
        raise LiveLossError('UNAUTHORIZED', 401, 'Sessão ausente: faça login no painel.')
    if not verify_token(provided_token):
        raise LiveLossError('UNAUTHORIZED', 401, 'Sessão inválida ou expirada: entre de novo.')

    start = _parse_date(payload.get('start'), 'start')
    end = _parse_date(payload.get('end'), 'end')
    if start > end:
        raise LiveLossError('INVALID_RANGE', 400, 'A data inicial não pode ser depois da final.')
    if (end - start).days + 1 > MAX_RANGE_DAYS:
        raise LiveLossError('RANGE_TOO_LONG', 400, f'Intervalo máximo de {MAX_RANGE_DAYS} dias.')
    if end > today:
        raise LiveLossError('FUTURE_END', 400, 'A data final não pode estar no futuro.')

    stores = _validate_stores(payload.get('stores'))
    current_period, previous_period = resolve_live_periods(start, end)
    run_id = run_id or f'loss-live-{start.isoformat()}_{end.isoformat()}'
    now = now or datetime.now(UTC).isoformat()

    rows = compute_live_loss_rows(
        run_query, current_period, previous_period, stores=stores, run_id=run_id, now=now
    )

    return {
        'status': 'PASS',
        'run_id': run_id,
        'store_count': len(rows),
        'current_period': current_period.as_dict(),
        'previous_period': previous_period.as_dict(),
        'requested': {'start': start.isoformat(), 'end': end.isoformat()},
        'rows': rows,
    }
