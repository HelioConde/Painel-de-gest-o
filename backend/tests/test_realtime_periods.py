from __future__ import annotations

from datetime import date

from src.business.periods import ReportPeriod, realtime_periods
from src.business.planner import ReportKind


def test_realtime_periods_hoje_e_mesmo_dia_semana_ano_passado():
    current, previous = realtime_periods(date(2026, 12, 2))
    assert current == ReportPeriod(date(2026, 12, 2), date(2026, 12, 2))
    # -364 dias = a mesma quarta-feira do ano passado
    assert previous == ReportPeriod(date(2025, 12, 3), date(2025, 12, 3))


def test_report_kind_realtime_existe():
    assert ReportKind.REALTIME.value == 'REALTIME'
