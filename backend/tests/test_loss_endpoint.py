from __future__ import annotations

from datetime import date
from typing import Any

import pytest

from src.config.stores import get_store

TODAY = date(2026, 12, 6)
SUPERUS_307 = int(get_store('307').superus_code)


def _loss_rows(ini: date) -> list[dict[str, Any]]:
    if ini.year == 2026:  # período atual
        return [
            {'PRODUCT_CODE': 21, 'CLASSIFICACAO': 'PERDA ACOUGUE',
             'PRODUCT_NAME': 'PATINHO', 'QUANTITY': 3.0, 'TOTAL_VALUE': 150.0},
        ]
    return [
        {'PRODUCT_CODE': 21, 'CLASSIFICACAO': 'PERDA ACOUGUE',
         'PRODUCT_NAME': 'PATINHO', 'QUANTITY': 4.0, 'TOTAL_VALUE': 100.0},
    ]


def _sales_rows(ini: date) -> list[dict[str, Any]]:
    venda = 7000.0 if ini.year == 2026 else 5600.0
    return [
        {'LOJA': SUPERUS_307, 'SETOR': 1, 'SETOR_NOME': 'ACOUGUE',
         'GRUPO': 10, 'GRUPO_NOME': 'CARNES', 'SUBGRUPO': 100, 'SUBGRUPO_NOME': 'BOVINO',
         'VENDA': venda, 'QTD': 70.0, 'CUSTO': 4000.0},
    ]


def _fake_run_query(sql: str, binds: dict[str, Any]) -> list[dict[str, Any]]:
    ini = binds['ini']
    text = sql.lower()
    if 'nexo_mip' in text:
        return _loss_rows(ini)
    if 'produtos_movimento' in text:
        return _sales_rows(ini)
    raise AssertionError(f'SQL inesperado no fake: {sql[:60]}')


def test_resolve_live_periods_intervalo_livre_vira_mesmas_datas_ano_anterior():
    from src.live.loss_endpoint import resolve_live_periods

    current, previous = resolve_live_periods(date(2026, 12, 1), date(2026, 12, 5))
    assert current.start == date(2026, 12, 1) and current.end == date(2026, 12, 5)
    assert previous.start == date(2025, 12, 1) and previous.end == date(2025, 12, 5)


def test_handle_live_loss_request_caminho_feliz_devolve_linhas_no_contrato():
    from src.live.loss_endpoint import handle_live_loss_request

    body = handle_live_loss_request(
        {'start': '2026-12-01', 'end': '2026-12-05', 'stores': ['307']},
        _fake_run_query,
        verify_token=lambda t: {'id': 'u'} if t == 'jwt-bom' else None,
        provided_token='jwt-bom',
        today=TODAY,
    )
    assert body['status'] == 'PASS'
    assert body['store_count'] == 1
    assert body['current_period'] == {'start': '2026-12-01', 'end': '2026-12-05'}
    assert body['previous_period'] == {'start': '2025-12-01', 'end': '2025-12-05'}
    row = body['rows'][0]
    assert row['store_code'] == '307'
    assert row['current_start'] == '2026-12-01'
    assert row['current_total_value'] == 150.0
    assert row['previous_total_value'] == 100.0
    assert row['current_sales_value'] == 7000.0
    assert row['source_format'] == 'oracle'


def test_handle_live_loss_request_token_errado_401():
    from src.live.loss_endpoint import LiveLossError, handle_live_loss_request

    with pytest.raises(LiveLossError) as exc:
        handle_live_loss_request(
            {'start': '2026-12-01', 'end': '2026-12-05'},
            _fake_run_query,
            verify_token=lambda t: {'id': 'u'} if t == 'jwt-bom' else None,
            provided_token='errado',
            today=TODAY,
        )
    assert exc.value.status == 401
    assert exc.value.code == 'UNAUTHORIZED'


def test_handle_live_loss_request_sem_auth_configurada_bloqueia():
    from src.live.loss_endpoint import LiveLossError, handle_live_loss_request

    # Fail-closed: sem token esperado configurado, o endpoint não serve.
    with pytest.raises(LiveLossError) as exc:
        handle_live_loss_request(
            {'start': '2026-12-01', 'end': '2026-12-05'},
            _fake_run_query,
            verify_token=None,
            provided_token=None,
            today=TODAY,
        )
    assert exc.value.status == 503
    assert exc.value.code == 'AUTH_NOT_CONFIGURED'


def test_handle_live_loss_request_datas_invertidas_400():
    from src.live.loss_endpoint import LiveLossError, handle_live_loss_request

    with pytest.raises(LiveLossError) as exc:
        handle_live_loss_request(
            {'start': '2026-12-05', 'end': '2026-12-01'},
            _fake_run_query, verify_token=lambda t: {'id': 'u'}, provided_token='jwt', today=TODAY,
        )
    assert exc.value.status == 400
    assert exc.value.code == 'INVALID_RANGE'


def test_handle_live_loss_request_intervalo_longo_demais_400():
    from src.live.loss_endpoint import LiveLossError, handle_live_loss_request

    with pytest.raises(LiveLossError) as exc:
        handle_live_loss_request(
            {'start': '2024-01-01', 'end': '2026-12-05'},
            _fake_run_query, verify_token=lambda t: {'id': 'u'}, provided_token='jwt', today=TODAY,
        )
    assert exc.value.status == 400
    assert exc.value.code == 'RANGE_TOO_LONG'


def test_handle_live_loss_request_fim_no_futuro_400():
    from src.live.loss_endpoint import LiveLossError, handle_live_loss_request

    with pytest.raises(LiveLossError) as exc:
        handle_live_loss_request(
            {'start': '2026-12-01', 'end': '2026-12-31'},
            _fake_run_query, verify_token=lambda t: {'id': 'u'}, provided_token='jwt', today=TODAY,
        )
    assert exc.value.status == 400
    assert exc.value.code == 'FUTURE_END'


def test_handle_live_loss_request_loja_invalida_400():
    from src.live.loss_endpoint import LiveLossError, handle_live_loss_request

    with pytest.raises(LiveLossError) as exc:
        handle_live_loss_request(
            {'start': '2026-12-01', 'end': '2026-12-05', 'stores': ['999']},
            _fake_run_query, verify_token=lambda t: {'id': 'u'}, provided_token='jwt', today=TODAY,
        )
    assert exc.value.status == 400
    assert exc.value.code == 'INVALID_STORE'


def test_route_matches_tolera_prefixo_do_funnel():
    from src.live.loss_server import route_matches

    # Direto no localhost, e montado em sub-path pelo Funnel (com/sem strip).
    for p in ('/api/perdas/live', '/perdas/api/perdas/live', '/live'):
        assert route_matches(p, 'live')
    assert route_matches('/api/perdas/health', 'health')
    assert route_matches('/perdas/api/perdas/live?x=1', 'live')
    # Não casa o que não é a rota.
    assert not route_matches('/api/perdas/live', 'health')
    assert not route_matches('/outra', 'live')


class _FakeResponse:
    def __init__(self, status: int, body: bytes = b'{}') -> None:
        self.status = status
        self._body = body

    def read(self) -> bytes:
        return self._body

    def __enter__(self) -> '_FakeResponse':
        return self

    def __exit__(self, *exc: Any) -> None:
        return None


def test_make_supabase_token_verifier_sem_config_devolve_none():
    from src.live.loss_server import make_supabase_token_verifier

    assert make_supabase_token_verifier(None, 'anon') is None
    assert make_supabase_token_verifier('https://x.supabase.co', None) is None


def test_make_supabase_token_verifier_200_autoriza_e_cacheia():
    from src.live.loss_server import make_supabase_token_verifier

    calls = {'n': 0}

    def fake_urlopen(request, timeout=None):
        calls['n'] += 1
        assert request.headers['Apikey'] == 'anon-key'
        assert request.headers['Authorization'] == 'Bearer jwt-bom'
        return _FakeResponse(200, b'{"id": "user-1"}')

    verify = make_supabase_token_verifier('https://x.supabase.co', 'anon-key', urlopen=fake_urlopen)
    assert verify('jwt-bom') == {'id': 'user-1'}
    # Segunda chamada vem do cache (não bate no Supabase de novo).
    assert verify('jwt-bom')
    assert calls['n'] == 1


def test_make_supabase_token_verifier_401_recusa():
    import urllib.error

    from src.live.loss_server import make_supabase_token_verifier

    def fake_urlopen(request, timeout=None):
        raise urllib.error.HTTPError(request.full_url, 401, 'Unauthorized', {}, None)

    verify = make_supabase_token_verifier('https://x.supabase.co', 'anon-key', urlopen=fake_urlopen)
    assert verify('jwt-ruim') is None
    assert verify('') is None


def test_resolve_allowed_origin_libera_localhost_e_origem_configurada():
    from src.live.loss_server import resolve_allowed_origin

    cfg = 'https://painel.primor.app, https://helioconde.github.io'
    # Origem configurada é ecoada.
    assert resolve_allowed_origin('https://painel.primor.app', cfg) == 'https://painel.primor.app'
    # Localhost (dev) sempre liberado, mesmo fora da lista.
    assert resolve_allowed_origin('http://localhost:5184', cfg) == 'http://localhost:5184'
    # Origem desconhecida não é ecoada: cai na primeira configurada.
    assert resolve_allowed_origin('https://evil.example', cfg) == 'https://painel.primor.app'
    # Sem config, cai no default local.
    assert resolve_allowed_origin('https://evil.example', None) == 'http://127.0.0.1:5184'
