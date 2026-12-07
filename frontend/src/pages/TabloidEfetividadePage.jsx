import { BadgePercent } from "lucide-react";
import { useState } from "react";
import { EmptyState, ErrorState, LoadingState } from "../components/States";
import { Pager, usePager } from "../components/Pager";
import useAsyncData from "../hooks/useAsyncData";
import {
  getTabloidCampaigns,
  getTabloidEfetividade,
  getTabloidProdutos,
  tabloidCampaignName,
} from "../services/tabloid";
import { money } from "../utils/formatters";
import { storeTag } from "../utils/losses";
import { rollupEfetividade } from "../utils/tabloidEfetividade";
import "./TabloidEfetividadePage.css";

const lojaNome = storeTag;

function share(frac) {
  if (frac === null || frac === undefined || !Number.isFinite(Number(frac))) return "—";
  return `${(Number(frac) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
}

function inteiro(n) {
  return Number(n || 0).toLocaleString("pt-BR", { maximumFractionDigits: 0 });
}

function diaMes(value) {
  const [, m, d] = String(value ?? "").slice(0, 10).split("-");
  return m && d ? `${d}/${m}` : "—";
}

export default function TabloidEfetividadePage() {
  const [campSel, setCampSel] = useState(null);

  const { data, loading, error, refresh } = useAsyncData(async () => {
    const campanhas = await getTabloidCampaigns();
    const camp = (campSel && campanhas.find((c) => c.id === campSel)) || campanhas[0] || null;
    if (!camp) return { campanhas, camp: null };
    const [efRows, produtos] = await Promise.all([
      getTabloidEfetividade(camp.id),
      getTabloidProdutos(camp.id, 50),
    ]);
    return { campanhas, camp, ef: rollupEfetividade(efRows), periodo: efRows[0] || null, produtos };
  }, [campSel]);
  const pager = usePager(data?.produtos?.length || 0, 10, data?.camp?.id || "");

  if (loading && !data) {
    return <div className="page page-tight"><LoadingState /></div>;
  }
  if (error && !data) {
    return <div className="page page-tight"><ErrorState error={error} onRetry={refresh} /></div>;
  }
  if (!data || !data.camp) {
    return <div className="page page-tight"><EmptyState message="Nenhuma campanha de tabloide cadastrada." /></div>;
  }

  const { campanhas, camp, ef, periodo, produtos } = data;
  const periodoLabel = periodo ? `${diaMes(periodo.period_start)} a ${diaMes(periodo.period_end)}` : null;

  return (
    <div className="page page-tight tef-page page-view-enter">
      <header className="tef-header">
        <div className="tef-title">
          <BadgePercent size={20} aria-hidden="true" />
          <div>
            <h1>Efetividade de tabloide</h1>
            <span className="tef-sub">
              Quanto o tabloide pesou na venda total
              {periodoLabel ? ` · ${periodoLabel}` : ""}
              {camp.active ? " (em andamento — parcial)" : ""}
            </span>
          </div>
        </div>
        <select
          className="tef-select"
          aria-label="Campanha"
          value={camp.id}
          onChange={(e) => setCampSel(e.target.value)}
        >
          {campanhas.map((c) => (
            <option key={c.id} value={c.id}>
              {tabloidCampaignName(c.start_date, c.end_date)}
            </option>
          ))}
        </select>
      </header>

      {ef.lojas.length === 0 ? (
        <EmptyState message="Esta campanha ainda não tem vendas coletadas." />
      ) : (
        <>
          <section className="tef-hero" aria-label="Participação da rede">
            <div className="tef-hero-main">
              <strong className="tef-hero-pct">{share(ef.rede.participacao)}</strong>
              <span className="tef-hero-label">da venda da rede veio do tabloide</span>
            </div>
            <div className="tef-hero-money">
              <span>{money(ef.rede.vendaTab)}</span>
              <em>de {money(ef.rede.vendaTotal)} no período</em>
            </div>
          </section>

          <section className="tef-panel" aria-label="Participação por loja">
            <h2 className="tef-h2">Por loja</h2>
            <ul className="tef-list">
              {ef.lojas.map((l) => (
                <li key={l.store_code} className="tef-row">
                  <span className="tef-loja">{lojaNome(l.store_code)}</span>
                  <span className="tef-bar-wrap" aria-hidden="true">
                    <span
                      className="tef-bar"
                      style={{ width: `${Math.min(100, (Number(l.participacao) || 0) * 100 * 4)}%` }}
                    />
                  </span>
                  <span className="tef-pct">{share(l.participacao)}</span>
                  <span className="tef-val">{money(l.vendaTab)}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="tef-panel" aria-label="Produtos que mais venderam">
            <h2 className="tef-h2">Produtos que mais venderam no tabloide</h2>
            <div className="tef-colhead" aria-hidden="true">
              <span>Produto</span>
              <span>Qtd.</span>
              <span>Venda</span>
            </div>
            <ul className="tef-list">
              {produtos.slice(pager.start, pager.end).map((p) => (
                <li key={p.product_code} className="tef-prod-row">
                  <span className="tef-prod">{p.product_name}</span>
                  <span className="tef-qtd">{inteiro(p.quantidade)}</span>
                  <span className="tef-val">{money(p.venda)}</span>
                </li>
              ))}
            </ul>
            <Pager pager={pager} label="produtos" />
          </section>
        </>
      )}
    </div>
  );
}
