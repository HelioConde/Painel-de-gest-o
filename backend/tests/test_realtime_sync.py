from __future__ import annotations

from datetime import date

from src.config.stores import STORES
from src.supabase.realtime_sync import build_realtime_row

HOJE = date(2026, 12, 2)


def _row(loja, setor_nome, grupo, grupo_nome, sub, sub_nome, venda):
    return {
        'LOJA': loja, 'SETOR': 1, 'SETOR_NOME': setor_nome,
        'GRUPO': grupo, 'GRUPO_NOME': grupo_nome,
        'SUBGRUPO': sub, 'SUBGRUPO_NOME': sub_nome,
        'VENDA': venda, 'QTD': 0, 'CUSTO': 0,
    }


def _ano_passado_cheio():
    return [
        _row(int(s.superus_code), 'ACOUGUE', 10, 'AVE', 3290, 'FRANGO', 1000.0)
        for s in STORES.values()
    ]


def test_realtime_row_tolera_dado_parcial():
    # hoje: só 2 lojas venderam; ano passado: as 6 lojas (dia inteiro)
    def run_query(sql, binds):
        if binds['ini'] == HOJE:
            return [
                _row(15608, 'ACOUGUE', 10, 'AVE', 3290, 'FRANGO', 300.72),
                _row(72731, 'ACOUGUE', 10, 'AVE', 3290, 'FRANGO', 361.86),
            ]
        return _ano_passado_cheio()

    row = build_realtime_row(run_query, today=HOJE)
    assert row['snapshot_type'] == 'REALTIME'
    assert row['slug'] == 'tempo-real'
    assert row['name'] == 'Venda em Tempo Real'
    assert row['current_end'] == '2026-12-02'
    assert row['previous_end'] == '2025-12-03'
    assert row['store_count'] == 6
    assert row['sector_count'] == 17
    assert row['current_value'] == 662.58   # 300.72 + 361.86
    assert row['previous_value'] == 6000.0   # 6 x 1000
    assert row['snapshot_key'] == '2026-12-02|REALTIME|tempo-real'


def test_realtime_row_sem_venda_hoje_nao_quebra():
    def run_query(sql, binds):
        if binds['ini'] == HOJE:
            return []  # ninguém vendeu ainda
        return _ano_passado_cheio()

    row = build_realtime_row(run_query, today=HOJE)
    assert row['current_value'] == 0.0
    assert row['previous_value'] == 6000.0
    assert row['store_count'] == 6
