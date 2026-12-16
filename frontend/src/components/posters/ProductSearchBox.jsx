import { Loader2, Search } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { buscarProdutos } from '../../lib/coletor'
import { ordenarPromoPrimeiro } from '../../utils/posterSearch'

const MIN_LETRAS = 4
const DEBOUNCE_MS = 300

// Busca de produto para a Cartazes: digita nome ou código de barras, vai listando
// do servidor da loja. O dropdown mostra só o NOME (o preço entra ao selecionar).
export default function ProductSearchBox({ loja, onPick, disabled, filterProduct, emptyMessage = 'Nenhum produto encontrado.', searchPlaceholder }) {
  const [termo, setTermo] = useState('')
  const [itens, setItens] = useState([])
  const [aberto, setAberto] = useState(false)
  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState('')
  const [ativo, setAtivo] = useState(-1)
  const abortRef = useRef(null)
  const boxRef = useRef(null)

  useEffect(() => {
    const t = termo.trim()
    if (disabled || t.length < MIN_LETRAS) {
      setItens([]); setAberto(false); setErro(''); setCarregando(false)
      return undefined
    }
    const ac = new AbortController()
    abortRef.current = ac
    setItens([]); setAberto(false); setAtivo(-1)
    const timer = window.setTimeout(async () => {
      setCarregando(true); setErro('')
      try {
        const products = await buscarProdutos(t, loja, { signal: ac.signal })
        if (ac.signal.aborted) return
        const res = ordenarPromoPrimeiro(filterProduct ? products.filter(filterProduct) : products)
        setItens(res); setAberto(true); setAtivo(res.length ? 0 : -1)
      } catch (e) {
        if (!ac.signal.aborted && e.name !== 'AbortError') {
          setErro('Sem conexão com o servidor da loja. O PC da loja está ligado?')
          setItens([]); setAberto(true)
        }
      } finally {
        if (abortRef.current === ac) setCarregando(false)
      }
    }, DEBOUNCE_MS)
    return () => { window.clearTimeout(timer); ac.abort() }
  }, [termo, loja, disabled, filterProduct])

  useEffect(() => {
    const aoClicarFora = (e) => { if (boxRef.current && !boxRef.current.contains(e.target)) setAberto(false) }
    document.addEventListener('mousedown', aoClicarFora)
    return () => document.removeEventListener('mousedown', aoClicarFora)
  }, [])

  const escolher = (item) => {
    onPick?.(item)
    setTermo(''); setItens([]); setAberto(false); setAtivo(-1)
  }

  const aoTeclar = (e) => {
    if (!aberto || !itens.length) return
    if (e.key === 'ArrowDown') { e.preventDefault(); setAtivo((i) => Math.min(itens.length - 1, i + 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setAtivo((i) => Math.max(0, i - 1)) }
    else if (e.key === 'Enter') { e.preventDefault(); if (itens[ativo]) escolher(itens[ativo]) }
    else if (e.key === 'Escape') { setAberto(false) }
  }

  const curto = termo.trim().length > 0 && termo.trim().length < MIN_LETRAS

  return (
    <div className="poster-search" ref={boxRef}>
      <div className={`poster-search-field ${disabled ? 'is-disabled' : ''}`}>
        <Search size={16} aria-hidden="true" />
        <input
          type="search"
          value={termo}
          disabled={disabled}
          placeholder={disabled ? 'Escolha a loja para buscar produtos' : (searchPlaceholder || 'Buscar por nome ou código de barras…')}
          onChange={(e) => setTermo(e.target.value)}
          onKeyDown={aoTeclar}
          onFocus={() => itens.length && setAberto(true)}
          role="combobox"
          aria-expanded={aberto}
          aria-controls="poster-search-list"
          aria-autocomplete="list"
          autoComplete="off"
        />
        {carregando ? <Loader2 size={16} className="poster-search-spin" aria-hidden="true" /> : null}
      </div>
      {curto ? <span className="poster-search-hint">Digite ao menos {MIN_LETRAS} letras</span> : null}
      {aberto ? (
        <ul className="poster-search-results" id="poster-search-list" role="listbox">
          {erro ? (
            <li className="poster-search-msg" role="alert">{erro}</li>
          ) : itens.length ? itens.map((item, i) => (
            <li key={`${item.codigo}-${i}`} role="option" aria-selected={i === ativo}>
              <button
                type="button"
                className={i === ativo ? 'ativo' : ''}
                onMouseEnter={() => setAtivo(i)}
                onClick={() => escolher(item)}
              >
                <span className="poster-search-nome">{item.nome}</span>
                {item.precoPromocional != null ? (
                  <span className="poster-search-promo">Promoção{item.promoFim ? ` · até ${item.promoFim}` : ''}</span>
                ) : null}
              </button>
            </li>
          )) : (
            <li className="poster-search-msg">{emptyMessage}</li>
          )}
        </ul>
      ) : null}
    </div>
  )
}
