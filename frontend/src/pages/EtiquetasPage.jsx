import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, LayoutGrid, Maximize2, Printer, Scissors, Store, Trash2, Wheat, Croissant, CakeSlice, Candy, Sandwich, Cookie } from 'lucide-react'
import { labelError, labelPrice, paginateLabels, readLabels, STORAGE_KEY, LABELS_PER_SHEET, isKgProduct, addProductToSource, readLabelDraft, DRAFT_STORAGE_KEY, labelsToSource, parseLabelSource, EXAMPLE_LABEL_SOURCE, BAKERY_STORAGE_KEY, BAKERY_DRAFT_KEY, BAKERY_EXAMPLE, bakerySaleUnit, bakeryLabelsToSource, bakeryCategory } from '../utils/etiquetas'
import { CUT_AREA, CUT_STORAGE_KEY, DEFAULT_CUT, readCutSettings, cutGeometry } from '../utils/etiquetaCut'
import ProductSearchBox from '../components/posters/ProductSearchBox'
import PosterInputActionsMenu from '../components/posters/PosterInputActionsMenu'
import CartazLojaPicker from '../components/posters/CartazLojaPicker'
import { getLojaSalva, salvarLoja } from '../utils/cartazLoja'
import primorLogo from '../assets/primor-logo-wide.png'
import '../styles/posters.css'
import '../styles/etiquetas.css'

const BAKERY_ICONS = { pao: Wheat, massa: Croissant, bolo: CakeSlice, doce: Candy, salgado: Sandwich, biscoito: Cookie }
const bakeryFilter = item => Boolean(bakerySaleUnit(item))

function Label({ label, model }) {
  const price = labelPrice(label.price) || ''
  const priceSize = price.length <= 4 ? 'short' : price.length <= 6 ? 'medium' : 'long'
  if (model === 'padaria') {
    const category = bakeryCategory(label.name)
    const Icon = BAKERY_ICONS[category] || Wheat
    return <div className="etiqueta-card etiqueta-padaria" data-category={category}>
      <div className="padaria-heading"><Icon aria-hidden="true" /><span>PADARIA E CONFEITARIA</span><Icon aria-hidden="true" /></div>
      <div className="padaria-brand"><img src={primorLogo} alt="Primor supermercado" /></div>
      <div className="padaria-name" data-long={label.name.length > 35}>{label.name}</div>
      <div className="padaria-price" data-price-size={priceSize}>R$ {price}</div>
      <div className="padaria-footer"><span>CÓD: {label.code}</span><span>{label.unit}</span></div>
    </div>
  }
  return <div className="etiqueta-card"><div className="etiqueta-name">{label.name}</div><div className="etiqueta-price" data-price-size={priceSize}>R$ {price}</div><div className="etiqueta-footer"><span>CÓD: {label.code}</span><span>{label.unit}</span></div></div>
}
function Sheet({ labels, cut, model }) {
  const { slots, marks } = cutGeometry(labels.length, cut.mode)
  return (
    <div className="etiqueta-sheet" data-cut-mode={cut.mode} data-rounded={cut.rounded}>
      {labels.map(label => <Label key={label.printId} label={label} model={model} />)}
      {cut.mode !== 'nenhum' && labels.length > 0 && (
        <svg className="etiqueta-cut-guides" viewBox={`0 0 ${CUT_AREA.width} ${CUT_AREA.height}`} aria-hidden="true">
          {cut.mode === 'tesoura' && slots.map((slot, index) => <rect key={index} {...slot} rx={cut.rounded ? 3 : 0} fill="none" stroke="#737373" strokeWidth=".22" strokeDasharray="1.6 1.1" />)}
          {marks.map(([x1, y1, x2, y2], index) => <line key={index} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#333" strokeWidth=".3" />)}
        </svg>
      )}
    </div>
  )
}

export default function EtiquetasPage({ visualQa = false }) {
  const [model, setModel] = useState('granel')
  return <EtiquetasWorkspace key={model} model={model} setModel={setModel} visualQa={visualQa} />
}

function EtiquetasWorkspace({ visualQa, model, setModel }) {
  const bakery = model === 'padaria'
  const storageKey = bakery ? BAKERY_STORAGE_KEY : STORAGE_KEY
  const draftKey = bakery ? BAKERY_DRAFT_KEY : DRAFT_STORAGE_KEY
  const example = bakery ? BAKERY_EXAMPLE : EXAMPLE_LABEL_SOURCE
  const [labels, setLabels] = useState(() => visualQa ? [] : readLabels(window.localStorage, storageKey))
  const [sourceText, setSourceText] = useState(() => visualQa ? '' : readLabelDraft(window.localStorage, bakery ? bakeryLabelsToSource(labels) : labelsToSource(labels), draftKey))
  const [page, setPage] = useState(0)
  const [storageError, setStorageError] = useState(false)
  const [loja, setLoja] = useState(() => visualQa ? { codigo: 2, nome: 'SUPERMERCADO PRIMOR 02 212 (QA)' } : getLojaSalva())
  const [lojaOpen, setLojaOpen] = useState(false)
  const [message, setMessage] = useState('')
  const [actionsOpen, setActionsOpen] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [cut, setCut] = useState(() => visualQa ? { ...DEFAULT_CUT } : readCutSettings(window.localStorage))
  const draftRef = useRef(sourceText)
  const sourceRef = useRef(null)
  const fileRef = useRef(null)
  const excelRef = useRef(null)
  const errors = useMemo(() => labels.map(labelError), [labels])
  const invalid = errors.some(Boolean)
  const pages = useMemo(() => paginateLabels(labels), [labels])
  const currentPage = Math.min(page, Math.max(0, pages.length - 1))
  const count = pages.reduce((total, items) => total + items.length, 0)
  const inputCount = sourceText.split(/\r?\n/).filter(line => line.trim()).length
  useEffect(() => {
    if (visualQa) return
    try { window.localStorage.setItem(storageKey, JSON.stringify(labels)); setStorageError(false) }
    catch { setStorageError(true) }
  }, [labels, visualQa, storageKey])
  useEffect(() => {
    if (visualQa) return
    try { window.localStorage.setItem(draftKey, sourceText) } catch { /* a entrada continua disponível na sessão */ }
  }, [sourceText, visualQa, draftKey])
  useEffect(() => {
    if (visualQa) return
    try { window.localStorage.setItem(CUT_STORAGE_KEY, JSON.stringify(cut)) } catch { /* preferências continuam disponíveis na sessão */ }
  }, [cut, visualQa])
  useEffect(() => {
    document.body.classList.add('etiquetas-active')
    return () => document.body.classList.remove('etiquetas-active')
  }, [])
  useEffect(() => {
    if (!expanded) return
    const close = e => { if (e.key === 'Escape') setExpanded(false) }
    document.addEventListener('keydown', close)
    return () => document.removeEventListener('keydown', close)
  }, [expanded])
  function update(id, field, value) {
    setLabels(rows => rows.map(row => row.id === id ? { ...row, [field]: value } : row))
  }
  function chooseStore(next) {
    if (!visualQa) salvarLoja(next)
    setLoja(next); setLojaOpen(false)
    setMessage('Loja alterada. Busque novamente os produtos para atualizar os preços.')
  }
  function changeSource(value) {
    draftRef.current = value
    setSourceText(value)
  }
  function handlePick(item) {
    const result = addProductToSource(draftRef.current, item, model)
    if (result.status === 'invalid') {
      setMessage(bakery ? 'Unidade de venda não identificada ou código inválido. Confira o cadastro.' : 'Produto não vendido por kg ou sem código válido. Nenhuma linha foi removida.')
      return
    }
    changeSource(result.source)
    setMessage('Produto ' + item.codigo + ' adicionado. Cada seleção gera mais uma etiqueta, inclusive do mesmo código.')
    requestAnimationFrame(() => {
      if (sourceRef.current) sourceRef.current.scrollTop = sourceRef.current.scrollHeight
    })
  }
  function generate() {
    const result = parseLabelSource(sourceText, labels, model)
    if (result.errors.length) { setMessage(result.errors.join(' ')); return }
    setLabels(result.rows); setPage(0); setMessage('')
  }
  function clear() { changeSource(''); setLabels([]); setPage(0); setMessage('') }
  function action(id) {
    if (id === 'file') fileRef.current?.click()
    if (id === 'excel') excelRef.current?.click()
    if (id === 'example') { changeSource(example); setMessage('Exemplo inserido. Clique em Gerar etiquetas.'); sourceRef.current?.focus() }
    if (id === 'clear') clear()
  }
  async function importFile(file) {
    if (!file) return
    try {
      let content
      if (/\.xlsx?$/i.test(file.name)) {
        const xlsx = await import('@e965/xlsx')
        const book = xlsx.read(await file.arrayBuffer(), { type: 'array' })
        const rows = xlsx.utils.sheet_to_json(book.Sheets[book.SheetNames[0]], { header: 1, defval: '', raw: false })
        content = rows.filter(row => row.some(x => String(x).trim())).filter((row, i) => !(i === 0 && /c[oó]digo/i.test(String(row[0])))).map(row => row.slice(0, 3).join(' | ')).join('\n')
      } else content = await file.text()
      changeSource(content); setMessage('Arquivo inserido. Confira código, nome, unidade de venda e preço antes de gerar.')
    } catch { setMessage('Não foi possível ler o arquivo.') }
  }
  const print = () => window.print()
  return (
    <div className="page page-cartazes page-etiquetas page-view-enter">
      <div className="poster-screen">
        <header className="poster-page-header">
          <div><span className="poster-page-kicker">Comunicação de preços</span><h1>Etiquetas</h1><p>Crie, confira e imprima etiquetas de empório e padaria.</p></div>
          <div className="poster-header-stat"><strong>{count}</strong><span>etiquetas para imprimir</span></div>
        </header>
        <nav className="poster-module-nav" aria-label="Etiquetas">
          <button type="button" className={bakery ? '' : 'active'} aria-pressed={!bakery} onClick={() => setModel('granel')}>Empório</button>
          <button type="button" className={bakery ? 'active' : ''} aria-pressed={bakery} onClick={() => setModel('padaria')}><Wheat size={16} /> Padaria e Confeitaria</button>
          <button type="button" onClick={clear}><LayoutGrid size={16} /> Nova lista</button>
          <button type="button" className="poster-format-chip">A4 · 90 × 40 mm</button>
          <button type="button" className="poster-format-chip poster-loja-chip" onClick={() => setLojaOpen(true)}><Store size={15} /> {loja ? 'Loja: ' + loja.nome : 'Definir loja'} <span>· Alterar</span></button>
        </nav>
        <div className="poster-workspace etiquetas-workspace">
          <div className="poster-editor-column">
            <section className="poster-panel poster-input-panel">
              <div className="poster-panel-heading poster-input-heading">
                <div><span className="poster-section-kicker">Entrada rápida</span><h2>Cole seus produtos</h2><p>{bakery ? 'Uma linha por etiqueta: código, nome KG ou UN e preço de venda. Produtos por KG são convertidos automaticamente para 100 g ao gerar. O ícone é identificado automaticamente.' : 'Uma linha por etiqueta: código, nome KG e preço por kg. Repita o código para imprimir mais etiquetas. A conversão para 100 g é automática.'}</p></div>
                <span className="poster-current-format">{bakery ? 'Padaria · A4' : 'Empório · A4'}</span>
              </div>
              <div className="poster-search-block">
                <span className="poster-input-subtitle">Buscar no sistema da loja · {bakery ? 'KG ou unidade de venda' : 'somente KG'}</span>
                <ProductSearchBox loja={loja?.codigo} disabled={!loja} onPick={handlePick} filterProduct={bakery ? bakeryFilter : isKgProduct} keepSearchFocus strictCode searchPlaceholder="Buscar por nome ou código interno…" emptyMessage={bakery ? "Nenhum produto com unidade de venda identificada." : "Nenhum produto vendido por kg encontrado."} />
                {loja ? <span className="poster-search-foot">Preço da loja <b>{loja.nome}</b> · {bakery ? 'preço final de venda antes da conversão para 100 g.' : 'preço final por kg.'}</span> : <button type="button" className="poster-search-foot poster-search-foot-link" onClick={() => setLojaOpen(true)}>Escolha a loja para buscar produtos.</button>}
              </div>
              <label className="poster-textarea-field"><span className="poster-input-subtitle">Uma linha por etiqueta (códigos podem repetir)</span>
                <textarea ref={sourceRef} value={sourceText} onChange={e => changeSource(e.target.value)} placeholder={example} rows={5} onKeyDown={e => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && inputCount) { e.preventDefault(); generate() } }} />
              </label>
              <input ref={fileRef} className="poster-visually-hidden" type="file" accept=".txt,.csv,.xls,.xlsx" onChange={e => { importFile(e.target.files?.[0]); e.target.value = '' }} />
              <input ref={excelRef} className="poster-visually-hidden" type="file" accept=".xls,.xlsx" onChange={e => { importFile(e.target.files?.[0]); e.target.value = '' }} />
              {message && <p className="etiquetas-message" role="status">{message}</p>}
              <div className="poster-input-footer"><div className="poster-input-meta"><PosterInputActionsMenu open={actionsOpen} onOpenChange={setActionsOpen} onAction={action} /><span><strong>{inputCount}</strong> {inputCount === 1 ? 'linha' : 'linhas'} · sem limite de lista · Ctrl+Enter</span></div>
                <button type="button" className="poster-button poster-button-primary" disabled={!inputCount} onClick={generate}><LayoutGrid size={17} /> {labels.length ? 'Atualizar pré-visualização' : 'Gerar etiquetas'}</button>
              </div>
            </section>
            <section className="poster-panel poster-products-panel etiquetas-products">
              <div className="poster-panel-heading poster-table-heading"><div><span className="poster-section-kicker">Conteúdo interpretado</span><h2>Lista de etiquetas</h2><p>{bakery ? 'Revise nome, código, preço por 100 g ou unidade e quantidade antes de imprimir.' : 'Revise nome, código, preço por 100 g e quantidade antes de imprimir.'}</p></div><span className="poster-product-badge">{labels.length}</span></div>
              {storageError && <p role="alert">Não foi possível salvar a lista neste navegador.</p>}
              {labels.length ? <div className="etiquetas-list">
                {labels.map((label, index) => <div className="etiquetas-edit-row" key={label.id}>
                  <label className="etiquetas-product-name">Produto<input maxLength={70} value={label.name} onChange={e => update(label.id, 'name', e.target.value.toLocaleUpperCase('pt-BR'))} /></label>
                  <label>Código<input inputMode="numeric" maxLength={12} value={label.code} onChange={e => update(label.id, 'code', e.target.value)} /></label>
                  <label>{label.unit === 'A CADA 100G' ? 'Preço / 100 g (R$)' : 'Preço de venda (R$)'}<input inputMode="decimal" maxLength={8} value={label.price} onChange={e => update(label.id, 'price', e.target.value)} /></label>
                  <label>Unidade<input value={label.unit} readOnly /></label>
                  {bakery && <small className="padaria-unit-review">{label.unit} · ícone automático</small>}
                  <label>Quantidade<input type="number" min="0" max="99" value={label.copies} onChange={e => update(label.id, 'copies', e.target.value)} /></label>
                  <button type="button" className="poster-button poster-button-danger" aria-label={'Excluir ' + label.name} onClick={() => setLabels(rows => rows.filter(row => row.id !== label.id))}><Trash2 size={16} /></button>
                  {errors[index] && <p className="etiquetas-error" role="alert">{errors[index]}</p>}
                </div>)}
              </div> : <div className="poster-empty-table poster-empty-table-guided"><LayoutGrid size={22} /><strong>Comece inserindo seus produtos</strong><span>Use a busca, cole a lista ou escolha um exemplo.</span></div>}
            </section>
          </div>
          <aside className="poster-preview-column">
            <section className="poster-panel poster-preview-panel etiquetas-preview">
              <div className="poster-preview-heading"><div><span className="poster-section-kicker">Pré-visualização</span><h2>Folha {pages.length ? currentPage + 1 : 0} de {pages.length}</h2><div className="poster-preview-meta"><span>A4</span><span>{LABELS_PER_SHEET} etiquetas por folha</span><span>90 × 40 mm</span></div></div><span>{count}</span></div>
              <fieldset className="etiquetas-cut-settings">
                <legend><Scissors size={14} /> Configurações de corte</legend>
                <label htmlFor="etiquetas-cut-mode">Tipo de corte</label>
                <select id="etiquetas-cut-mode" value={cut.mode} onChange={e => setCut(old => ({ ...old, mode: e.target.value }))}>
                  <option value="tesoura">Tesoura — linhas pontilhadas</option>
                  <option value="guilhotina">Guilhotina — cortes compartilhados</option>
                  <option value="nenhum">Sem guias de corte</option>
                </select>
                <label className="etiquetas-cut-rounded"><input type="checkbox" checked={cut.rounded} onChange={e => setCut(old => ({ ...old, rounded: e.target.checked }))} /> Cantos arredondados</label>
                <small>{cut.mode === 'tesoura' ? 'Contorno pontilhado em cada etiqueta, com 4 mm de separação.' : cut.mode === 'guilhotina' ? (cut.rounded ? 'Sem espaço entre etiquetas. Cortes retos deixam os cantos brancos; desmarque para cantos retos.' : 'Sem espaço entre etiquetas. Use as marcas nas extremidades para alinhar a guilhotina.') : 'Etiquetas separadas por 4 mm, sem marcas de corte.'}</small>
              </fieldset>
              <div className="etiquetas-preview-stage"><div className="etiquetas-paper-preview"><Sheet labels={pages[currentPage] || []} cut={cut} model={model} /></div>{!count && <div className="etiquetas-empty-preview">Sua prévia aparecerá aqui</div>}</div>
              {count > 0 && <button type="button" className="poster-preview-open" onClick={() => setExpanded(true)}><Maximize2 size={15} /> Ampliar folha</button>}
              <div className="poster-preview-nav"><button type="button" className="poster-icon-button" aria-label="Folha anterior" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}><ChevronLeft size={18} /></button><span><strong>{pages.length ? currentPage + 1 : 0}</strong> / {pages.length}</span><button type="button" className="poster-icon-button" aria-label="Próxima folha" disabled={currentPage >= pages.length - 1} onClick={() => setPage(currentPage + 1)}><ChevronRight size={18} /></button></div>
              {invalid && <p className="etiquetas-error">Corrija os campos antes de imprimir.</p>}
              <p>A4 · escala 100% · sem cabeçalhos e rodapés · gráficos de fundo ativados.</p>
            </section>
          </aside>
        </div>
      </div>
      <CartazLojaPicker open={lojaOpen} current={loja} onChoose={chooseStore} onClose={() => setLojaOpen(false)} moduleName="etiquetas" />
      {expanded && createPortal(<div className="poster-modal-backdrop etiquetas-expanded" onClick={e => { if (e.target === e.currentTarget) setExpanded(false) }}><section className="poster-modal" role="dialog" aria-modal="true" aria-label="Folha ampliada"><header><h2>Folha {currentPage + 1} de {pages.length}</h2><button type="button" className="poster-button poster-button-secondary" onClick={() => setExpanded(false)}>Fechar</button></header><div className="etiquetas-paper-preview"><Sheet labels={pages[currentPage] || []} cut={cut} model={model} /></div></section></div>, document.body)}
      {!expanded && !lojaOpen && createPortal(
        <div className="etiquetas-print-dock" role="region" aria-label="Impressão rápida">
          <div className="etiquetas-print-dock-summary">
            <strong>{count} {count === 1 ? 'etiqueta' : 'etiquetas'}</strong>
            <span>{pages.length} {pages.length === 1 ? 'folha' : 'folhas'} A4{invalid ? ' · Corrija os campos' : ''}</span>
          </div>
          <button type="button" className="poster-button poster-button-primary" disabled={invalid || !count} onClick={print}><Printer size={18} /> Imprimir etiquetas</button>
        </div>, document.body)}
      {createPortal(<div className="etiquetas-print-root" aria-hidden="true">{!invalid && pages.map((items, index) => <Sheet key={index} labels={items} cut={cut} model={model} />)}</div>, document.body)}
    </div>
  )
}
