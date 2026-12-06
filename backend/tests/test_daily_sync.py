from __future__ import annotations

from contextlib import contextmanager
from datetime import date
import inspect
import os
from pathlib import Path

import pytest

from src.automation.daily_sync import (
    DailySyncAlreadyRunning,
    DailySyncError,
    DailySyncLock,
    DailySyncLogger,
    DailySynchronizer,
    SyncCheck,
    SyncPeriod,
    sync_losses_from_oracle,
)
from src.automation import daily_sync as daily_sync_module
from src.config.settings import Settings


def _check(kind: str, period: SyncPeriod, exists: bool) -> SyncCheck:
    return SyncCheck(kind, period, exists, 6 if exists else 0, (), 'ok' if exists else 'pendente')


@pytest.mark.parametrize(
    ('reference', 'expected_start', 'expected_end'),
    [
        (date(2026, 9, 24), date(2026, 9, 1), date(2026, 9, 23)),
        (date(2026, 10, 1), date(2026, 9, 1), date(2026, 9, 30)),
    ],
)
def test_period_uses_the_month_of_yesterday(reference, expected_start, expected_end):
    period = SyncPeriod.for_reference_date(reference)
    assert (period.start, period.end) == (expected_start, expected_end)


@pytest.mark.parametrize(
    ('sales_present', 'losses_present', 'expected_sales', 'expected_losses'),
    [
        (True, True, 0, 0),
        (False, True, 1, 0),
        (True, False, 0, 1),
        (False, False, 1, 1),
    ],
)
def test_syncs_only_the_missing_source(tmp_path: Path, sales_present, losses_present, expected_sales, expected_losses):
    state = {'sales': sales_present, 'losses': losses_present, 'sales_calls': 0, 'loss_calls': 0}
    logger = DailySyncLogger(tmp_path, date(2026, 9, 24))

    def sales_check(_settings, period):
        return _check('VENDAS', period, state['sales'])

    def losses_check(_settings, period):
        return _check('PERDAS', period, state['losses'])

    def tabloid_check(_settings, reference):
        return _check('TABLOIDE', SyncPeriod.for_reference_date(reference), True)

    def sync_sales(_reference):
        state['sales_calls'] += 1
        state['sales'] = True

    def sync_losses(_period):
        state['loss_calls'] += 1
        state['losses'] = True

    result = DailySynchronizer(
        Settings(), logger, sales_check=sales_check, tabloid_check=tabloid_check, losses_check=losses_check,
        sales_sync=sync_sales, tabloid_sync=lambda _: None, losses_sync=sync_losses, sleep=lambda _: None,
    ).execute(date(2026, 9, 24))

    assert result.success
    assert state['sales_calls'] == expected_sales
    assert state['loss_calls'] == expected_losses


def test_retries_then_validates_upload(tmp_path: Path):
    state = {'sales': False, 'calls': 0}
    logger = DailySyncLogger(tmp_path, date(2026, 9, 24))

    def sales_check(_settings, period):
        return _check('VENDAS', period, state['sales'])

    def losses_check(_settings, period):
        return _check('PERDAS', period, True)

    def tabloid_check(_settings, reference):
        return _check('TABLOIDE', SyncPeriod.for_reference_date(reference), True)

    def sync_sales(_reference):
        state['calls'] += 1
        if state['calls'] == 2:
            state['sales'] = True

    result = DailySynchronizer(
        Settings(), logger, sales_check=sales_check, tabloid_check=tabloid_check, losses_check=losses_check,
        sales_sync=sync_sales, tabloid_sync=lambda _: None, losses_sync=lambda _: None, sleep=lambda _: None,
    ).execute(date(2026, 9, 24))

    assert result.sales_action == 'SYNCED'
    assert state['calls'] == 2
    assert 'tentativa 2/3' in logger.path.read_text(encoding='utf-8')


def test_runs_sales_tabloid_and_losses_in_that_order(tmp_path: Path):
    state = {'sales': False, 'tabloid': False, 'losses': False}
    execution_order: list[str] = []
    logger = DailySyncLogger(tmp_path, date(2026, 9, 24))

    def sales_check(_settings, period):
        return _check('VENDAS', period, state['sales'])

    def tabloid_check(_settings, reference):
        return _check('TABLOIDE', SyncPeriod.for_reference_date(reference), state['tabloid'])

    def losses_check(_settings, period):
        return _check('PERDAS', period, state['losses'])

    def sync_sales(_reference):
        execution_order.append('VENDAS')
        state['sales'] = True

    def sync_tabloid(_reference):
        execution_order.append('TABLOIDE')
        state['tabloid'] = True

    def sync_losses(_period):
        execution_order.append('PERDAS')
        state['losses'] = True

    result = DailySynchronizer(
        Settings(), logger,
        sales_check=sales_check,
        tabloid_check=tabloid_check,
        losses_check=losses_check,
        sales_sync=sync_sales,
        tabloid_sync=sync_tabloid,
        losses_sync=sync_losses,
        sleep=lambda _: None,
    ).execute(date(2026, 9, 24))

    assert result.success
    assert execution_order == ['VENDAS', 'TABLOIDE', 'PERDAS']


def test_lock_rejects_concurrent_execution_and_recovers_stale_file(tmp_path: Path):
    path = tmp_path / 'daily-sync.lock'
    first = DailySyncLock(path)
    first.acquire()
    with pytest.raises(DailySyncAlreadyRunning):
        DailySyncLock(path).acquire()
    first.release()

    path.write_text('{"pid": -1}', encoding='utf-8')
    with DailySyncLock(path):
        assert path.exists()
    assert not path.exists()


def test_lock_treats_windows_invalid_pid_error_as_stale(monkeypatch):
    def invalid_pid(*_args):
        raise OSError(87, 'Parâmetro incorreto')

    monkeypatch.setattr(os, 'kill', invalid_pid)
    assert DailySyncLock._pid_is_alive(15172) is False


# --- Task 4: Perdas vêm do Oracle (sem abrir a janela do SUPERUS) ---


def test_default_losses_sync_is_the_oracle_source():
    """A fiação padrão do daily usa a fonte Oracle, não a raspagem de tela."""
    sig = inspect.signature(DailySynchronizer.__init__)
    assert sig.parameters['losses_sync'].default is sync_losses_from_oracle


def test_sync_losses_from_oracle_wires_oracle_to_repository_with_inclusive_end():
    period = SyncPeriod(date(2026, 11, 1), date(2026, 11, 15))
    seen: dict[str, object] = {}

    @contextmanager
    def fake_run_query_factory(settings):
        seen['cm_opened'] = True
        yield 'RUNQ'
        seen['cm_closed'] = True

    class FakeRepo:
        def __init__(self, settings):
            seen['repo_settings'] = settings

    def fake_sync(run_query, repository, *, today, stores=None):
        seen['run_query'] = run_query
        seen['repository'] = repository
        seen['today'] = today
        return {'status': 'PASS', 'store_count': 6}

    settings = Settings()
    sync_losses_from_oracle(
        period,
        settings=settings,
        run_query_factory=fake_run_query_factory,
        repository_factory=FakeRepo,
        sync=fake_sync,
    )

    assert seen['cm_opened'] and seen['cm_closed']
    assert seen['run_query'] == 'RUNQ'
    assert isinstance(seen['repository'], FakeRepo)
    assert seen['repo_settings'] is settings
    # O fim do período (ontem, inclusivo) é o 'today' do sync ao vivo.
    assert seen['today'] == date(2026, 11, 15)


def test_sync_losses_from_oracle_raises_when_sync_not_pass():
    period = SyncPeriod(date(2026, 11, 1), date(2026, 11, 15))

    @contextmanager
    def fake_run_query_factory(_settings):
        yield 'RUNQ'

    def failing_sync(_run_query, _repository, *, today, stores=None):
        return {'status': 'FAIL', 'store_count': 0}

    with pytest.raises(DailySyncError):
        sync_losses_from_oracle(
            period,
            settings=Settings(),
            run_query_factory=fake_run_query_factory,
            repository_factory=lambda _s: object(),
            sync=failing_sync,
        )


def test_oracle_losses_path_does_not_touch_superus_scrape(monkeypatch):
    """Garante que a coleta Oracle de perdas não chama run_losses_auto (SUPERUS)."""
    import src.app.controller as controller

    def explode(*_args, **_kwargs):  # pragma: no cover - só dispara se regredir
        raise AssertionError('run_losses_auto não deve ser chamado pela fonte Oracle')

    monkeypatch.setattr(controller, 'run_losses_auto', explode)

    period = SyncPeriod(date(2026, 11, 1), date(2026, 11, 15))

    @contextmanager
    def fake_run_query_factory(_settings):
        yield 'RUNQ'

    sync_losses_from_oracle(
        period,
        settings=Settings(),
        run_query_factory=fake_run_query_factory,
        repository_factory=lambda _s: object(),
        sync=lambda *a, **k: {'status': 'PASS'},
    )
    assert daily_sync_module.sync_losses_from_superus is not sync_losses_from_oracle
