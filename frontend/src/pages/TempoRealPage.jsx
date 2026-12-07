import { Radio, ChevronDown } from "lucide-react";
import { useEffect, useState } from "react";
import { EmptyState, ErrorState, LoadingState } from "../components/States";
import useAsyncData from "../hooks/useAsyncData";
import { getRealtimeSnapshot } from "../services/sales";
import { money, percent, isoDate } from "../utils/formatters";
import { storeTag } from "../utils/losses";
import {
  getRealtimeNetwork,
  getRealtimeStoreRows,
  getRealtimeUpdatedAt,
  isSnapshotFromToday,
} from "../utils/realtime";
import "./TempoRealPage.css";

const REFRESH_MS = 60000;

function updatedLabel(iso, withDate = false) {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  const time = parsed.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  if (!withDate) return time;
  const date = parsed.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
  return `${date} ${time}`;
}

// Só mostra setores com algum movimento (hoje ou no ano passado); evita 17
// linhas zeradas cedo no dia.
function withMovement(sectors) {
  return (sectors || []).filter(
    (s) => Number(s.current_value) || Number(s.previous_value),
  );
}

// Fração 0–1 da barra de "atingido" (para transform: scaleX), tolerando null.
function pctScale(attained) {
  const n = Number(attained);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1, n / 100));
}

// "64.6" -> "64,6%" (o banco devolve número com ponto).
function attainedLabel(attained) {
  const n = Number(attained);
  return `${n.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
}


// Tom da variação: só fica negativo/positivo com valor real; null é neutro.
function varTone(variation) {
  const n = Number(variation);
  if (!Number.isFinite(n)) return "neutral";
  if (n > 0) return "up";
  if (n < 0) return "down";
  return "neutral";
}

export default function TempoRealPage() {
  const { data, loading, error, refresh } = useAsyncData(getRealtimeSnapshot, []);
  const [expanded, setExpanded] = useState(() => new Set());

  // Atualização automática a cada 60s e ao voltar o foco para a aba.
  useEffect(() => {
    const id = setInterval(refresh, REFRESH_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  if (loading && !data) {
    return <div className="page page-tight"><LoadingState /></div>;
  }
  if (error && !data) {
    return <div className="page page-tight"><ErrorState error={error} onRetry={refresh} /></div>;
  }
  if (!data) {
    return (
      <div className="page page-tight">
        <EmptyState message="Ainda não há venda de hoje sincronizada." />
      </div>
    );
  }

  const network = getRealtimeNetwork(data);
  const rows = getRealtimeStoreRows(data);
  const fromToday = isSnapshotFromToday(data);
  const updatedAt = updatedLabel(getRealtimeUpdatedAt(data), !fromToday);

  function toggle(code) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  }

  return (
    <div className="page page-tight page-realtime page-view-enter">
      {!fromToday && (
        <div className="realtime-stale" role="alert">
          Mostrando o último dado disponível ({isoDate(data.current_end)}). A venda de hoje
          ainda não foi sincronizada.
        </div>
      )}
      <header className="realtime-header">
        <div className="realtime-title">
          <Radio size={20} aria-hidden="true" />
          <div>
            <h1>Venda em Tempo Real</h1>
            <span className="realtime-sub">
              {fromToday ? "Hoje" : "Último dado"} {isoDate(data.current_end)} × {isoDate(data.previous_end)} (ano passado, dia todo)
              {updatedAt ? ` · atualizado ${fromToday ? "às" : "em"} ${updatedAt}` : ""}
            </span>
          </div>
        </div>
      </header>

      {network && (
        <section className="realtime-hero" aria-label="Venda da rede hoje" aria-live="polite">
          <div className="realtime-hero-top">
            <span className="realtime-hero-label">
              <span className="realtime-live" aria-hidden="true"><span /></span>
              Venda de hoje · rede
            </span>
            <span className={"realtime-pill " + varTone(network.variation_percent)}>
              {percent(network.variation_percent)}
            </span>
          </div>
          <span className="realtime-hero-value">{money(network.current_value)}</span>
          <div
            className="realtime-progress"
            role="progressbar"
            aria-valuenow={network.attained_percent ?? 0}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div className="realtime-progress-fill" style={{ transform: `scaleX(${pctScale(network.attained_percent)})` }} />
          </div>
          <dl className="realtime-hero-stats">
            <div>
              <dt>Atingido</dt>
              <dd>{network.attained_percent !== null ? attainedLabel(network.attained_percent) : "—"}</dd>
            </div>
            <div>
              <dt>Ano passado (dia todo)</dt>
              <dd>{money(network.previous_value)}</dd>
            </div>
            <div>
              <dt>Falta para igualar</dt>
              <dd>{money(Math.max(0, Number(network.previous_value || 0) - Number(network.current_value || 0)))}</dd>
            </div>
          </dl>
        </section>
      )}

      <ul className="realtime-stores" aria-label="Vendas por loja em tempo real">
        {rows.map((store) => {
          const open = expanded.has(store.store_code);
          const sectors = withMovement(store.sectors);
          return (
            <li key={store.store_code} className={"realtime-store" + (open ? " open is-open" : "")} data-store={store.store_code}>
              <button
                type="button"
                className="realtime-store-row"
                aria-expanded={open}
                onClick={() => toggle(store.store_code)}
              >
                <ChevronDown
                  className={"realtime-chevron" + (open ? " open" : "")}
                  size={16}
                  aria-hidden="true"
                />
                <span className="realtime-store-name">
                  <b>{storeTag(store.store_code)}</b>
                </span>
                <span className="realtime-store-current">{money(store.current_value)}</span>
                <span className={"realtime-pill " + varTone(store.variation_percent)}>
                  {percent(store.variation_percent)}
                </span>
                <div className="realtime-store-track" aria-hidden="true">
                  <div className="realtime-store-fill" style={{ transform: `scaleX(${pctScale(store.attained_percent)})` }} />
                </div>
                <span className="realtime-store-foot">
                  {store.attained_percent !== null ? `${attainedLabel(store.attained_percent)} de ` : "sem base · "}
                  {money(store.previous_value)}
                </span>
              </button>
              {open && (
                <table className="realtime-sectors">
                  <thead>
                    <tr>
                      <th>Setor</th>
                      <th>Hoje</th>
                      <th>Ano passado</th>
                      <th>Variação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sectors.length === 0 && (
                      <tr>
                        <td colSpan={4} className="realtime-sectors-empty">
                          Sem venda nos setores ainda.
                        </td>
                      </tr>
                    )}
                    {sectors.map((sector) => (
                      <tr key={sector.name}>
                        <td>{sector.name}</td>
                        <td>{money(sector.current_value)}</td>
                        <td>{money(sector.previous_value)}</td>
                        <td className={Number(sector.variation_percent) > 0 ? "rt-up" : Number(sector.variation_percent) < 0 ? "rt-down" : ""}>{percent(sector.variation_percent)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
