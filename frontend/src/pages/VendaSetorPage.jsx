import { Store, ChevronDown, AlertTriangle, TrendingDown, TrendingUp } from "lucide-react";
import { SectorIcon } from "../components/dashboard/DashboardPrimitives";
import { useState } from "react";
import { EmptyState, ErrorState, LoadingState } from "../components/States";
import useAsyncData from "../hooks/useAsyncData";
import { getMonthlySector, getMonthlySectorRange } from "../services/liveSales";
import { money, percent } from "../utils/formatters";
import { rollupSetores } from "../utils/vendaSetor";
import { storeTag } from "../utils/losses";
import { detectAnomalias } from "../utils/anomalias";
import "./VendaSetorPage.css";

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

function labelMes(iso) {
  const [y, m] = String(iso).slice(0, 10).split("-").map(Number);
  if (!y || !m) return String(iso);
  return `${MESES[m - 1]}/${y}`;
}

function mesAnoAnterior(iso) {
  const [y, m] = String(iso).slice(0, 10).split("-").map(Number);
  return `${y - 1}-${String(m).padStart(2, "0")}-01`;
}

function mesCorrente() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
}

// Meses fechados (exclui o mês em curso, parcial), do mais recente ao mais antigo.
function mesesFechados(min, max) {
  if (!min || !max) return [];
  const limite = mesCorrente();
  const minIso = String(min).slice(0, 10);
  const out = [];
  let [y, m] = String(max).slice(0, 10).split("-").map(Number);
  while (true) {
    const iso = `${y}-${String(m).padStart(2, "0")}-01`;
    if (iso < minIso) break;
    if (iso < limite) out.push(iso);
    m -= 1;
    if (m === 0) { m = 12; y -= 1; }
  }
  return out;
}

function classeVar(v) {
  if (v === null || v === undefined) return "";
  return v >= 0 ? "vs-up" : "vs-down";
}

function labelPart(p) {
  return `${Number(p).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
}

export default function VendaSetorPage() {
  const [mesSel, setMesSel] = useState(null);
  const [expanded, setExpanded] = useState(() => new Set());

  const { data, loading, error, refresh } = useAsyncData(async () => {
    const range = await getMonthlySectorRange();
    const meses = mesesFechados(range.min, range.max);
    const mesAtual = mesSel && meses.includes(mesSel) ? mesSel : meses[0] || null;
    if (!mesAtual) return { meses, mesAtual: null, mesAnterior: null, rollup: null };
    const mesAnterior = mesAnoAnterior(mesAtual);
    const rows = await getMonthlySector({ stores: [], months: [mesAtual, mesAnterior] });
    return { meses, mesAtual, mesAnterior, rollup: rollupSetores(rows, { mesAtual, mesAnterior }) };
  }, [mesSel]);

  if (loading && !data) {
    return <div className="page page-tight"><LoadingState /></div>;
  }
  if (error && !data) {
    return <div className="page page-tight"><ErrorState error={error} onRetry={refresh} /></div>;
  }
  if (!data || !data.rollup || data.rollup.setores.length === 0) {
    return (
      <div className="page page-tight">
        <EmptyState message="Sem venda por setor para o mês selecionado." />
      </div>
    );
  }

  const { meses, mesAtual, mesAnterior, rollup } = data;
  const { rede, setores } = rollup;
  const anomalias = detectAnomalias(rollup);
  // Barra relativa ao maior setor: com 17 setores, a maior fatia fica perto de 25%.
  const maxPart = Math.max(...setores.map((x) => Number(x.participacao) || 0), 1);

  function toggle(nome) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(nome)) next.delete(nome);
      else next.add(nome);
      return next;
    });
  }

  return (
    <div className="page page-tight vs-page page-view-enter">
      <header className="vs-header">
        <div className="vs-title">
          <Store size={20} aria-hidden="true" />
          <div>
            <h1>Venda por Setor</h1>
            <span className="vs-sub">
              {labelMes(mesAtual)} × {labelMes(mesAnterior)} (ano passado)
            </span>
          </div>
        </div>
        <div className="vs-controls">
          <select
            className="vs-month"
            aria-label="Mês"
            value={mesAtual}
            onChange={(e) => setMesSel(e.target.value)}
          >
            {meses.map((m) => (
              <option key={m} value={m}>{labelMes(m)}</option>
            ))}
          </select>
          <div className="vs-network">
            <span className="vs-network-main">{money(rede.atual)}</span>
            <span className="vs-network-prev">Ano passado: {money(rede.anterior)}</span>
            <span className={"vs-network-var " + classeVar(rede.variacao)}>{percent(rede.variacao)}</span>
          </div>
        </div>
      </header>

      {anomalias.length > 0 && (
        <section className="vs-anomalias" aria-label="Alertas de anomalia">
          <div className="vs-anomalias-head">
            <AlertTriangle size={16} aria-hidden="true" />
            <span>Anomalias do mês — setores que destoam da rede ({percent(rede.variacao)})</span>
          </div>
          <ul>
            {anomalias.slice(0, 4).map((a) => (
              <li key={a.sector_name} className={"vs-anom vs-anom--" + a.severidade}>
                <span className={"vs-anom-dir " + (a.direcao === "queda" ? "vs-down" : "vs-up")} aria-hidden="true">{a.direcao === "queda" ? <TrendingDown size={15} /> : <TrendingUp size={15} />}</span>
                <strong className="vs-anom-name">{a.sector_name}</strong>
                <span className={"vs-anom-var " + classeVar(a.variacao)}>{percent(a.variacao)}</span>
                <span className="vs-anom-impacto">{money(a.impacto)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="vs-panel">
      <div className="vs-colhead" aria-hidden="true">
        <span />
        <span>Setor</span>
        <span>Venda</span>
        <span>Ano passado</span>
        <span>Variação</span>
        <span>Partic.</span>
      </div>

      <ul className="vs-list" aria-label="Venda por setor">
        {setores.map((s) => {
          const open = expanded.has(s.sector_name);
          return (
            <li key={s.sector_name} className="vs-item">
              <button
                type="button"
                className="vs-row"
                aria-expanded={open}
                onClick={() => toggle(s.sector_name)}
              >
                <ChevronDown className={"vs-chevron" + (open ? " open" : "")} size={16} aria-hidden="true" />
                <span className="vs-name"><SectorIcon name={s.sector_name} size={15} />{s.sector_name}</span>
                <span className="vs-cur">{money(s.atual)}</span>
                <span className="vs-prev">{money(s.anterior)}</span>
                <span className={"vs-var " + classeVar(s.variacao)}>{percent(s.variacao)}</span>
                <span className="vs-part">
                  <b className="vs-part-track" aria-hidden="true"><i style={{ width: `${Math.min(100, ((Number(s.participacao) || 0) / maxPart) * 100)}%` }} /></b>
                  {labelPart(s.participacao)}
                </span>
              </button>
              {open && (
                <table className="vs-lojas">
                  <thead>
                    <tr>
                      <th>Loja</th>
                      <th>Venda</th>
                      <th>Ano passado</th>
                      <th>Variação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {s.lojas.map((l) => (
                      <tr key={l.store_code}>
                        <td>{storeTag(l.store_code)}</td>
                        <td>{money(l.atual)}</td>
                        <td>{money(l.anterior)}</td>
                        <td className={classeVar(l.variacao)}>{percent(l.variacao)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </li>
          );
        })}
      </ul>
      </section>
    </div>
  );
}
