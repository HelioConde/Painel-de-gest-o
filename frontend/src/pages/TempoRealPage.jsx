import { Radio, ChevronDown } from "lucide-react";
import { useEffect, useState } from "react";
import { EmptyState, ErrorState, LoadingState } from "../components/States";
import useAsyncData from "../hooks/useAsyncData";
import { getRealtimeSnapshot } from "../services/sales";
import { money, percent, isoDate } from "../utils/formatters";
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
        {network && (
          <div className="realtime-network">
            <span className="realtime-network-main">{money(network.current_value)}</span>
            <span className="realtime-network-prev">
              Ano passado: {money(network.previous_value)}
              {network.attained_percent !== null ? ` · ${network.attained_percent}% atingido` : ""}
            </span>
            <span className="realtime-network-var">{percent(network.variation_percent)}</span>
          </div>
        )}
      </header>

      <ul className="realtime-stores" aria-label="Vendas por loja em tempo real">
        {rows.map((store) => {
          const open = expanded.has(store.store_code);
          const sectors = withMovement(store.sectors);
          return (
            <li key={store.store_code} className="realtime-store">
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
                  {store.store_code} · {store.store_name}
                </span>
                <span className="realtime-store-current">{money(store.current_value)}</span>
                <span className="realtime-store-prev">{money(store.previous_value)}</span>
                <span className="realtime-store-pct">
                  {store.attained_percent !== null ? `${store.attained_percent}%` : "—"}
                </span>
                <span className="realtime-store-var">{percent(store.variation_percent)}</span>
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
                        <td>{percent(sector.variation_percent)}</td>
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
