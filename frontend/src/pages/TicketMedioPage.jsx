import { Receipt } from "lucide-react";
import { useState } from "react";
import { EmptyState, ErrorState, LoadingState } from "../components/States";
import useAsyncData from "../hooks/useAsyncData";
import { getAvailableDailyRange, getDailyStore } from "../services/liveSales";
import { money, percent } from "../utils/formatters";
import { rollupTicket } from "../utils/ticketMedio";
import { storeTag } from "../utils/losses";
import "./TicketMedioPage.css";

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

function labelMes(mes) {
  const [y, m] = String(mes).split("-").map(Number);
  if (!y || !m) return String(mes);
  return `${MESES[m - 1]}/${y}`;
}

function mesAnteriorDe(mes) {
  const [y, m] = String(mes).split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

function primeiroDia(mes) {
  return `${mes}-01`;
}

function ultimoDia(mes) {
  const [y, m] = String(mes).split("-").map(Number);
  const dia = new Date(y, m, 0).getDate();
  return `${mes}-${String(dia).padStart(2, "0")}`;
}

function mesCorrente() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

// Meses fechados (exclui o mês em curso), do mais recente ao mais antigo.
function mesesFechados(min, max) {
  if (!min || !max) return [];
  const limite = mesCorrente();
  const minMes = String(min).slice(0, 7);
  const out = [];
  let [y, m] = String(max).slice(0, 7).split("-").map(Number);
  while (true) {
    const mes = `${y}-${String(m).padStart(2, "0")}`;
    if (mes < minMes) break;
    if (mes < limite) out.push(mes);
    m -= 1;
    if (m === 0) { m = 12; y -= 1; }
  }
  return out;
}

function classeVar(v) {
  if (v === null || v === undefined) return "";
  return v >= 0 ? "tk-up" : "tk-down";
}

function inteiro(n) {
  return Number(n || 0).toLocaleString("pt-BR", { maximumFractionDigits: 0 });
}

function umaCasa(n) {
  if (n === null || n === undefined) return "—";
  return Number(n).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

export default function TicketMedioPage() {
  const [mesSel, setMesSel] = useState(null);

  const { data, loading, error, refresh } = useAsyncData(async () => {
    const range = await getAvailableDailyRange();
    const meses = mesesFechados(range.min, range.max);
    const mesAtual = mesSel && meses.includes(mesSel) ? mesSel : meses[0] || null;
    if (!mesAtual) return { meses, mesAtual: null, mesAnterior: null, rollup: null };
    const mesAnterior = mesAnteriorDe(mesAtual);
    const rows = await getDailyStore({ stores: [], start: primeiroDia(mesAnterior), end: ultimoDia(mesAtual) });
    return { meses, mesAtual, mesAnterior, rollup: rollupTicket(rows, { mesAtual, mesAnterior }) };
  }, [mesSel]);

  if (loading && !data) {
    return <div className="page page-tight"><LoadingState /></div>;
  }
  if (error && !data) {
    return <div className="page page-tight"><ErrorState error={error} onRetry={refresh} /></div>;
  }
  if (!data || !data.rollup || data.rollup.lojas.length === 0) {
    return (
      <div className="page page-tight">
        <EmptyState message="Sem dados de ticket para o mês selecionado." />
      </div>
    );
  }

  const { meses, mesAtual, mesAnterior, rollup } = data;
  const { rede, lojas } = rollup;
  const maxTicket = Math.max(0, ...lojas.map((l) => Number(l.ticket) || 0));

  return (
    <div className="page page-tight tk-page page-view-enter">
      <header className="tk-header">
        <div className="tk-title">
          <Receipt size={20} aria-hidden="true" />
          <div>
            <h1>Ticket médio</h1>
            <span className="tk-sub">
              {labelMes(mesAtual)} × {labelMes(mesAnterior)} (mês anterior)
            </span>
          </div>
        </div>
        <div className="tk-controls">
          <select className="tk-month" aria-label="Mês" value={mesAtual} onChange={(e) => setMesSel(e.target.value)}>
            {meses.map((m) => (
              <option key={m} value={m}>{labelMes(m)}</option>
            ))}
          </select>
          <div className="tk-network">
            <span className="tk-net-main">{money(rede.ticket)}</span>
            <span className="tk-net-sub">
              {inteiro(rede.clientes)} clientes
              <em className={"tk-netvar " + classeVar(rede.varTicket)}> · {percent(rede.varTicket)} ticket</em>
            </span>
          </div>
        </div>
      </header>

      <section className="tk-panel">
      <div className="tk-colhead" aria-hidden="true">
        <span>Loja</span>
        <span>Ticket médio</span>
        <span>Clientes</span>
        <span>Itens/cupom</span>
      </div>

      <ul className="tk-list" aria-label="Ticket médio por loja">
        {lojas.map((l) => (
          <li key={l.store_code} className="tk-row">
            <span className="tk-name">
              {storeTag(l.store_code)}
              <b className="tk-bar" aria-hidden="true"><i style={{ width: `${maxTicket ? Math.min(100, (Number(l.ticket) || 0) / maxTicket * 100) : 0}%` }} /></b>
            </span>
            <span className="tk-cell" data-label="Ticket médio">
              <strong>{money(l.ticket)}</strong>
              <em className={"tk-var " + classeVar(l.varTicket)}>{percent(l.varTicket)}</em>
            </span>
            <span className="tk-cell" data-label="Clientes">
              <strong>{inteiro(l.clientes)}</strong>
              <em className={"tk-var " + classeVar(l.varClientes)}>{percent(l.varClientes)}</em>
            </span>
            <span className="tk-cell tk-itens" data-label="Itens/cupom">{umaCasa(l.itensCupom)}</span>
          </li>
        ))}
      </ul>
      </section>
    </div>
  );
}
