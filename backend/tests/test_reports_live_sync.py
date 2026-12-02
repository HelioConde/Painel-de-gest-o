from __future__ import annotations

from datetime import date
from typing import Any

from src.business.periods import ReportPeriod
from src.config.stores import STORES
from src.oracle import report_hierarchy as rh


def _row(loja, setor, setor_nome, grupo, grupo_nome, sub, sub_nome, venda, qtd=0, custo=0):
    return {
        'LOJA': loja, 'SETOR': setor, 'SETOR_NOME': setor_nome,
        'GRUPO': grupo, 'GRUPO_NOME': grupo_nome,
        'SUBGRUPO': sub, 'SUBGRUPO_NOME': sub_nome,
        'VENDA': venda, 'QTD': qtd, 'CUSTO': custo,
    }


def _fake(rows: list[dict[str, Any]]):
    def run_query(sql: str, binds: dict[str, Any]):
        assert 'produtos_movimento' in sql
        assert 'ini' in binds and 'fim' in binds
        return rows
    return run_query


PERIOD = ReportPeriod(date(2026, 11, 30), date(2026, 11, 30))


def test_monta_hierarquia_e_rollup():
    loja17 = int(STORES['307'].superus_code)
    rows = [
        _row(loja17, 1, 'ACOUGUE', 10, 'AVE  ', 3290, 'FRANGO', 100.0, 5, 70.0),
        _row(loja17, 1, 'ACOUGUE', 10, 'AVE  ', 6987, 'RESFRIADOS', 50.0, 2, 40.0),
        _row(loja17, 1, 'ACOUGUE', 20, 'BOVINO', 3282, 'PRIMEIRA', 200.0, 8, 150.0),
    ]
    parsed = rh.collect_period_parsed(_fake(rows), PERIOD)

    # Sempre as 6 lojas presentes.
    assert len(parsed['stores']) == 6
    loja = next(s for s in parsed['stores'] if s['store_code'] == '307')
    assert loja['store_name'] == 'SUPERMERCADO PRIMOR 01 307'
    assert loja['sales_value'] == 350.0  # 100+50+200

    acougue = next(sec for sec in loja['sectors'] if sec['name'] == 'ACOUGUE')
    assert acougue['sales_value'] == 350.0
    grupos = {g['name']: g for g in acougue['groups']}
    assert grupos['AVE']['sales_value'] == 150.0        # grupo com nome "trimado"
    assert grupos['BOVINO']['sales_value'] == 200.0
    subs = {s['name']: s for s in grupos['AVE']['subgroups']}
    assert subs['FRANGO']['sales_value'] == 100.0
    assert subs['FRANGO']['quantity'] == 5.0
    assert subs['FRANGO']['cost'] == 70.0
    assert subs['RESFRIADOS']['code'] == 6987

    assert parsed['quality'] == {'status': 'PASS', 'origin': 'oracle'}
    assert parsed['source']['sha256']


def test_ignora_setor_administrativo_e_desconhecido():
    loja17 = int(STORES['307'].superus_code)
    rows = [
        _row(loja17, 1, 'ACOUGUE', 10, 'AVE', 3290, 'FRANGO', 100.0),
        _row(loja17, 99, 'SERVICO', 0, 'X', 0, 'Y', 999.0),       # administrativo -> fora
        _row(loja17, 98, 'SETOR ZEBRA', 0, 'X', 0, 'Y', 777.0),   # desconhecido -> fora
    ]
    parsed = rh.collect_period_parsed(_fake(rows), PERIOD)
    loja = next(s for s in parsed['stores'] if s['store_code'] == '307')
    assert loja['sales_value'] == 100.0  # só o setor canônico entra
    assert [sec['name'] for sec in loja['sectors']] == ['ACOUGUE']


def test_setor_oracle_com_acento_mapeia_para_canonico():
    loja17 = int(STORES['307'].superus_code)
    rows = [_row(loja17, 1, 'AÇOUGUE', 10, 'AVE', 3290, 'FRANGO', 10.0)]
    parsed = rh.collect_period_parsed(_fake(rows), PERIOD)
    loja = next(s for s in parsed['stores'] if s['store_code'] == '307')
    assert loja['sectors'][0]['name'] == 'ACOUGUE'
