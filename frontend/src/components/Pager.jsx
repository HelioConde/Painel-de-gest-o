import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { pageWindow } from "../utils/pager.js";

// Paginação de listas longas. `resetKey` muda quando filtro/busca mudam:
// a página volta para a primeira sem precisar de efeito.
export function usePager(total, size, resetKey = "") {
  const [state, setState] = useState({ key: resetKey, page: 0 });
  const requested = state.key === resetKey ? state.page : 0;
  const win = pageWindow(total, size, requested);
  return {
    ...win,
    total,
    setPage: (page) => setState({ key: resetKey, page }),
    inPage: (index) => index >= win.start && index < win.end,
  };
}

export function Pager({ pager, label = "itens" }) {
  if (pager.pageCount <= 1) return null;
  const { page, pageCount, start, end, total, setPage } = pager;
  return (
    <nav className="pager" aria-label={`Paginação de ${label}`}>
      <span className="pager-info">
        {start + 1}–{end} de {total} {label}
      </span>
      <div className="pager-buttons">
        {/* aria-disabled em vez de disabled: no fim da lista o botão continua focável
            e o foco do teclado não cai para o <body>. */}
        <button type="button" onClick={() => page > 0 && setPage(page - 1)} aria-disabled={page === 0} aria-label="Página anterior">
          <ChevronLeft size={16} aria-hidden="true" />
        </button>
        <span aria-live="polite">
          Página {page + 1} de {pageCount}
        </span>
        <button type="button" onClick={() => page < pageCount - 1 && setPage(page + 1)} aria-disabled={page >= pageCount - 1} aria-label="Próxima página">
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}
