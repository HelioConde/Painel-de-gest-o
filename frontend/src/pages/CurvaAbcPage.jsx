import { Boxes, ClipboardCheck } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { EmptyState, ErrorState, LoadingState } from "../components/States";
import useAsyncData from "../hooks/useAsyncData";
import {
  getMonthlyProductRange,
  getProductAbcResumo,
  getProductAbcTop,
  getSemGiro,
} from "../services/liveSales";
import { money } from "../utils/formatters";
import { montarResumoAbc, totalSemGiro } from "../utils/curvaAbc";
import { planoAcaoHref } from "../utils/planoAcaoLink";
import "./CurvaAbcPage.css";

const STORES = [
  ["307", "Loja 01"],
  ["212", "Loja 02"],
  ["600", "Loja 03"],
  ["120", "Loja 04"],
  ["033", "Loja 05"],
  ["018", "Loja 06"],
];

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

function labelMes(mes) {
  const [y, m] = String(mes).split("-").map(Number);
  if (!y || !m) return String(mes);
  return `${MESES[m - 1]}/${y}`;
}

function mesCorrente() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
}

// Meses fechados (exclui o mês em curso), como 'YYYY-MM-01', do mais recente ao mais antigo.
function mesesFechados(min, max) {
  if (!min || !max) return [];
  const limite = mesCorrente();
  const minMes = String(min).slice(0, 7) + "-01";
  const out = [];
  let [y, m] = String(max).slice(0, 7).split("-").map(Number);
  while (true) {
    const mes = `${y}-${String(m).padStart(2, "0")}-01`;
    if (mes < minMes) break;
    if (mes < limite) out.push(mes);
    m -= 1;
    if (m === 0) { m = 12; y -= 1; }
  }
  return out;
}

function share(frac) {
  if (frac === null || frac === undefined || !Number.isFinite(Number(frac))) return "—";
  return `${(Number(frac) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
}

function inteiro(n) {
  return Number(n || 0).toLocaleString("pt-BR", { maximumFractionDigits: 0 });
}

const CLASSE_INFO = {
  A: { titulo: "Classe A", nota: "puxam a venda" },
  B: { titulo: "Classe B", nota: "venda média" },
  C: { titulo: "Classe C", nota: "cauda longa" },
};

export default function CurvaAbcPage() {
  const [store, setStore] = useState("307");
  const [mesSel, setMesSel] = useState(null);
  const [aba, setAba] = useState("abc");

  const { data, loading, error, refresh } = useAsyncData(async () => {
    const range = await getMonthlyProductRange();
    const meses = mesesFechados(range.min, range.max);
    const mes = mesSel && meses.includes(mesSel) ? mesSel : meses[0] || null;
    if (!mes) return { meses, mes: null };
    const [resumoRows, top, semGiroRows] = await Promise.all([
      getProductAbcResumo({ store, month: mes }),
      getProductAbcTop({ store, month: mes, limit: 50 }),
      getSemGiro({ store, month: mes, limit: 100 }),
    ]);
    return {
      meses,
      mes,
      resumo: montarResumoAbc(resumoRows),
      top,
      semGiro: semGiroRows,
      semGiroTotal: totalSemGiro(semGiroRows),
    };
  }, [store, mesSel]);

  if (loading && !data) {
    return <div className="page page-tight"><LoadingState /></div>;
  }
  if (error && !data) {
    return <div className="page page-tight"><ErrorState error={error} onRetry={refresh} /></div>;
  }
  if (!data || !data.mes) {
    return <div className="page page-tight"><EmptyState message="Sem meses fechados disponíveis." /></div>;
  }

  const { meses, mes, resumo, top, semGiro, semGiroTotal } = data;

  return (
    <div className="page page-tight abc-page page-view-enter">
      <header className="abc-header">
        <div className="abc-title">
          <Boxes size={20} aria-hidden="true" />
          <div>
            <h1>Curva ABC / Sem giro</h1>
            <span className="abc-sub">Concentração de venda e produtos que pararam de girar</span>
          </div>
        </div>
      </header>

      <div className="abc-toolbar">
        <div className="abc-field">
          <span className="abc-field-label">Loja</span>
          <div className="abc-stores" role="group" aria-label="Selecionar loja">
            {STORES.map(([code, nome]) => (
              <button
                key={code}
                type="button"
                className={"abc-store-pill" + (store === code ? " active" : "")}
                aria-pressed={store === code}
                onClick={() => setStore(code)}
              >
                {nome}
              </button>
            ))}
          </div>
        </div>
        <div className="abc-field abc-field-month">
          <span className="abc-field-label">Mês</span>
          <select className="abc-select" aria-label="Mês" value={mes} onChange={(e) => setMesSel(e.target.value)}>
            {meses.map((m) => (
              <option key={m} value={m}>{labelMes(m)}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="abc-tabs" role="tablist" aria-label="Visões">
        <button
          type="button"
          role="tab"
          aria-selected={aba === "abc"}
          className={"abc-tab" + (aba === "abc" ? " active" : "")}
          onClick={() => setAba("abc")}
        >
          Curva ABC
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={aba === "semgiro"}
          className={"abc-tab" + (aba === "semgiro" ? " active" : "")}
          onClick={() => setAba("semgiro")}
        >
          Sem giro
        </button>
      </div>

      {aba === "abc" ? (
        <section className="abc-panel" aria-label="Curva ABC">
          <div className="abc-cards">
            {["A", "B", "C"].map((c) => (
              <div key={c} className={"abc-card abc-card-" + c}>
                <span className="abc-card-classe">{CLASSE_INFO[c].titulo}</span>
                <strong className="abc-card-pct">{share(resumo[c].pct)}</strong>
                <span className="abc-card-meta">
                  {inteiro(resumo[c].produtos)} produtos · {CLASSE_INFO[c].nota}
                </span>
              </div>
            ))}
          </div>

          <div className="abc-colhead" aria-hidden="true">
            <span>#</span>
            <span>Produto</span>
            <span>Venda</span>
            <span>Acum.</span>
          </div>
          <ul className="abc-list" aria-label="Produtos por venda">
            {top.map((p, i) => (
              <li key={p.product_code} className="abc-row">
                <span className={"abc-badge abc-badge-" + p.classe}>{p.classe}</span>
                <span className="abc-prod">
                  <strong>{p.product_name}</strong>
                  <em>{p.sector_name}</em>
                </span>
                <span className="abc-venda">{money(p.gross_sales)}</span>
                <span className="abc-acum">{share(p.pct_acum)}</span>
              </li>
            ))}
          </ul>
          {top.length === 0 ? <EmptyState message="Sem produtos no mês selecionado." /> : null}
        </section>
      ) : (
        <section className="abc-panel" aria-label="Sem giro">
          <div className="abc-semgiro-summary">
            <div className="abc-sg-metric">
              <strong>{inteiro(semGiroTotal.produtos)}</strong>
              <span>produtos pararam de girar</span>
            </div>
            <div className="abc-sg-metric abc-sg-money">
              <strong>{money(semGiroTotal.vendaMesParado)}</strong>
              <span>por mês que deixou de vender</span>
            </div>
          </div>
          <p className="abc-sg-nota">
            Vendiam nos 3 meses anteriores e zeraram em {labelMes(mes)} — provável ruptura ou produto fora de linha.
          </p>

          <div className="abc-colhead abc-colhead-sg" aria-hidden="true">
            <span>Produto</span>
            <span>Venda/mês</span>
            <span>Ação</span>
          </div>
          <ul className="abc-list" aria-label="Produtos sem giro">
            {semGiro.map((p) => (
              <li key={p.product_code} className="abc-row abc-row-sg">
                <span className="abc-prod">
                  <strong>{p.product_name}</strong>
                  <em>{p.sector_name}</em>
                </span>
                <span className="abc-venda">{money(p.venda_media_mes)}</span>
                <Link
                  className="abc-plano"
                  to={planoAcaoHref({
                    department: "VENDAS",
                    store_code: store,
                    sector: p.sector_name,
                    title: `Avaliar ruptura: ${p.product_name}`,
                    baseline_value: p.venda_media_mes,
                  })}
                  title="Criar plano de ação para este produto"
                >
                  <ClipboardCheck size={14} aria-hidden="true" /> plano
                </Link>
              </li>
            ))}
          </ul>
          {semGiro.length === 0 ? <EmptyState message="Nenhum produto constante parou de girar neste mês." /> : null}
        </section>
      )}
    </div>
  );
}
