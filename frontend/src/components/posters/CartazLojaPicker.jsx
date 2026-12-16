import { Store, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { listarLojas } from '../../lib/coletor'

// Escolha da loja das placas. Aparece na 1ª vez (obrigatório) e também nas
// Configurações da placa para trocar depois. O preço vem da loja escolhida.
export default function CartazLojaPicker({ open, current, onChoose, onClose, required, moduleName = 'cartazes' }) {
  const [lojas, setLojas] = useState([])
  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState('')

  useEffect(() => {
    if (!open) return undefined
    let ativo = true
    const ac = new AbortController()
    setCarregando(true); setErro('')
    listarLojas({ signal: ac.signal })
      .then((l) => { if (ativo) setLojas(l) })
      .catch((e) => { if (ativo && e.name !== 'AbortError') setErro('Não foi possível carregar as lojas. O PC da loja está ligado?') })
      .finally(() => { if (ativo) setCarregando(false) })
    return () => { ativo = false; ac.abort() }
  }, [open])

  if (!open) return null

  return createPortal(
    <div
      className="poster-modal-backdrop"
      role="presentation"
      onMouseDown={(e) => { if (e.target === e.currentTarget && !required) onClose?.() }}
    >
      <section className="poster-modal poster-loja-modal" role="dialog" aria-modal="true" aria-label={"Escolher loja de " + moduleName}>
        <header>
          <div>
            <span className="poster-modal-kicker"><Store size={14} /> Preço por loja</span>
            <h2>Escolha a loja</h2>
          </div>
          {required ? null : <button type="button" className="poster-icon-button" onClick={onClose} aria-label="Fechar"><X size={18} /></button>}
        </header>
        <p className="poster-loja-help">O preço de {moduleName === 'etiquetas' ? 'cada etiqueta' : 'cada cartaz'} vem da loja escolhida. Você pode trocar de loja depois.</p>
        {erro ? <p className="poster-import-error" role="alert">{erro}</p> : null}
        {carregando ? (
          <p className="poster-loja-loading">Carregando lojas…</p>
        ) : (
          <ul className="poster-loja-list">
            {lojas.map((l) => (
              <li key={l.codigo}>
                <button
                  type="button"
                  className={current?.codigo === l.codigo ? 'ativo' : ''}
                  onClick={() => onChoose?.({ codigo: Number(l.codigo), nome: l.nome })}
                >
                  {l.nome}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>,
    document.body,
  )
}
