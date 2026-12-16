import { Loader2, Search } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { buscarProdutos } from '../../lib/coletor'
import { ordenarPromoPrimeiro, labelSearchResults } from '../../utils/posterSearch'

const MIN_LETRAS = 4
const DEBOUNCE_MS = 300

// Busca de produto para a Cartazes: digita nome ou código de barras, vai listando
// do servidor da loja. O dropdown mostra só o NOME (o preço entra ao selecionar).
export default function ProductSearchBox({ loja, onPick, disabled, filterProduct, emptyMessage = 'Nenhum produto encontrado.', searchPlaceholder, keepSearchFocus = false, strictCode = false }) {
  const [termo, setTermo] = useState('')
  const [itens, setItens] = useState([])
  const [aberto, setAberto] = useState(false)
  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState('')
  const [ativo, setAtivo] = useState(-1)
  const abortRef = useRef(null)
  const boxRef = useRef(null)
  const inputRef = useRef(null)
  const queryRef = useRef('')
  const resultsTermRef = useRef('')
  const listId = useId()
  const optionId = index => listId + '-option-' + index

  useEffect(() => {
    const t = termo.trim()
    const minLength = keepSearchFocus && /^\d+$/.test(t) ? 1 : MIN_LETRAS
    if (disabled || t.length < minLength) {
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
        if (ac.signal.aborted || (strictCode && queryRef.current.trim() !== t)) return
        const res = strictCode ? labelSearchResults(products, t, filterProduct) : ordenarPromoPrimeiro(filterProduct ? products.filter(filterProduct) : products)
        resultsTermRef.current = t
        // Para códigos, prioriza correspondência exata em vez de promoção de outro produto.
        const exact = keepSearchFocus && /^\d+$/.test(t) ? res.findIndex(item => String(item.codigo).trim() === t) : -1
        setItens(res); setAberto(true); setAtivo(exact >= 0 ? exact : res.length ? 0 : -1)
      } catch (e) {
        if (!ac.signal.aborted && e.name !== 'AbortError') {
          setErro('Sem conexão com o servidor da loja. O PC da loja está ligado?')
          setItens([]); setAberto(true)
        }
      } finally {
        if (abortRef.current === ac) setCarregando(false)
      }
    }, keepSearchFocus && /^\d+$/.test(t) ? 120 : DEBOUNCE_MS)
    return () => { window.clearTimeout(timer); ac.abort() }
  }, [termo, loja, disabled, filterProduct, keepSearchFocus, strictCode])

  useEffect(() => {
    const aoClicarFora = (e) => { if (boxRef.current && !boxRef.current.contains(e.target)) setAberto(false) }
    document.addEventListener('mousedown', aoClicarFora)
    return () => document.removeEventListener('mousedown', aoClicarFora)
  }, [])

  const escolher = (item) => {
    if (strictCode) {
      const query = queryRef.current.trim()
      if (resultsTermRef.current !== query || (/^\d+$/.test(query) && String(item?.codigo ?? '').trim() !== query)) return
      queryRef.current = ''
      resultsTermRef.current = ''
    }
    onPick?.(item)
    abortRef.current?.abort()
    setTermo(''); setItens([]); setAberto(false); setAtivo(-1)
    if (keepSearchFocus) inputRef.current?.focus({ preventScroll: true })
  }

  const aoTeclar = (e) => {
    if (e.nativeEvent?.isComposing) return
    if (e.key === 'Escape') { setAberto(false); return }
    if (!aberto || !itens.length) return
    if (e.key === 'ArrowDown') { e.preventDefault(); setAtivo((i) => Math.min(itens.length - 1, i + 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setAtivo((i) => Math.max(0, i - 1)) }
    else if (e.key === 'Enter') { e.preventDefault(); if (itens[ativo]) escolher(itens[ativo]) }

  }

  const curto = termo.trim().length > 0 && termo.trim().length < MIN_LETRAS && !(keepSearchFocus && /^\d+$/.test(termo.trim()))

  return (
    <div className="poster-search" ref={boxRef}>
      <div className={`poster-search-field ${disabled ? 'is-disabled' : ''}`}>
        <Search size={16} aria-hidden="true" />
        <input
          ref={inputRef}
          type="search"
          aria-label="Buscar produto"
          value={termo}
          disabled={disabled}
          placeholder={disabled ? 'Escolha a loja para buscar produtos' : (searchPlaceholder || 'Buscar por nome ou código de barras…')}
          onChange={(e) => {
            const next = e.target.value
            if (strictCode) {
              queryRef.current = next
              resultsTermRef.current = ''
              abortRef.current?.abort()
              setItens([]); setAberto(false); setAtivo(-1); setErro(''); setCarregando(false)
            }
            setTermo(next)
          }}
          onKeyDown={aoTeclar}
          onFocus={() => itens.length && setAberto(true)}
          role="combobox"
          aria-expanded={aberto}
          aria-controls={listId}
          aria-activedescendant={aberto && ativo >= 0 ? optionId(ativo) : undefined}
          aria-autocomplete="list"
          autoComplete="off"
        />
        {carregando ? <Loader2 size={16} className="poster-search-spin" aria-hidden="true" /> : null}
      </div>
      {curto ? <span className="poster-search-hint">Digite ao menos {MIN_LETRAS} letras</span> : null}
      {aberto ? (
        <ul className="poster-search-results" id={listId} role="listbox">
          {erro ? (
            <li className="poster-search-msg" role="alert">{erro}</li>
          ) : itens.length ? itens.map((item, i) => (
            <li key={`${item.codigo}-${i}`} id={optionId(i)} role="option" aria-selected={i === ativo}>
              <button
                type="button"
                className={i === ativo ? 'ativo' : ''}
                onMouseEnter={() => setAtivo(i)}
                tabIndex={keepSearchFocus ? -1 : undefined}
                onMouseDown={keepSearchFocus ? e => e.preventDefault() : undefined}
                onClick={() => escolher(item)}
              >
                <span className="poster-search-nome">{strictCode ? 'CÓD: ' + item.codigo + ' · ' : ''}{item.nome}</span>
                {item.precoPromocional != null ? (
                  <span className="poster-search-promo">Promoção{item.promoFim ? ` · até ${item.promoFim}` : ''}</span>
                ) : null}
              </button>
            </li>
          )) : (
            <li className="poster-search-msg">{strictCode && /^\d+$/.test(termo.trim()) ? 'Código interno ' + termo.trim() + ' não encontrado para este modelo. Nenhum outro produto será inserido.' : emptyMessage}</li>
          )}
        </ul>
      ) : null}
    </div>
  )
}
