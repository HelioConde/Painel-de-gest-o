import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, Plus, Printer, Trash2 } from 'lucide-react'
import { labelError, labelPrice, paginateLabels, readLabels, STORAGE_KEY, LABELS_PER_SHEET } from '../utils/etiquetas'
import '../styles/posters.css'
import '../styles/etiquetas.css'

function Label({ label }) {
  return (
    <div className="etiqueta-card">
      <div className="etiqueta-name">{label.name}</div>
      <div className="etiqueta-price">R$ {labelPrice(label.price)}</div>
      <div className="etiqueta-footer"><span>CÓD: {label.code}</span><span>{label.unit}</span></div>
    </div>
  )
}

function Sheet({ labels }) {
  return <div className="etiqueta-sheet">{labels.map(label => <Label key={label.printId} label={label} />)}</div>
}

export default function EtiquetasPage() {
  const [labels, setLabels] = useState(() => readLabels(window.localStorage))
  const [page, setPage] = useState(0)
  const [storageError, setStorageError] = useState(false)
  const errors = useMemo(() => labels.map(labelError), [labels])
  const invalid = errors.some(Boolean)
  const pages = useMemo(() => paginateLabels(labels), [labels])
  const currentPage = Math.min(page, Math.max(0, pages.length - 1))
  const count = pages.reduce((total, items) => total + items.length, 0)
  useEffect(() => {
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(labels)); setStorageError(false) }
    catch { setStorageError(true) }
  }, [labels])
  useEffect(() => {
    document.body.classList.add('etiquetas-active')
    return () => document.body.classList.remove('etiquetas-active')
  }, [])
  function update(id, field, value) {
    setLabels(rows => rows.map(row => row.id === id ? { ...row, [field]: value } : row))
  }
  function add() {
    setLabels(rows => [...rows, { id: globalThis.crypto?.randomUUID?.() || Date.now() + '-' + Math.random(), name: '', code: '', price: '', unit: 'A CADA 100G', copies: '1' }])
  }
  return (
    <div className="page page-etiquetas page-view-enter">
      <div className="poster-screen">
        <header className="poster-page-header">
          <div><span className="poster-page-kicker">Comunicação de preços</span><h1>Etiquetas</h1><p>Cadastre produtos, confira os valores e imprima várias etiquetas por folha A4.</p></div>
          <div className="poster-header-stat"><strong>{count}</strong><span>etiquetas para imprimir</span></div>
        </header>
        <div className="poster-workspace etiquetas-workspace">
          <section className="poster-panel">
            <div className="poster-panel-heading">
              <div><span className="poster-section-kicker">Modelo 01 · Granel</span><h2>Produtos e quantidades</h2><p>Use quantidade 0 para guardar o produto sem imprimir. Os dados ficam salvos neste navegador.</p></div>
              <button type="button" className="poster-button poster-button-secondary" onClick={add}><Plus size={17} /> Nova etiqueta</button>
            </div>
            {storageError && <p role="alert">Não foi possível salvar os dados neste navegador.</p>}
            <div className="etiquetas-list">
              {labels.map((label, index) => (
                <div className="etiquetas-edit-row" key={label.id}>
                  <label className="etiquetas-product-name">Produto<input maxLength={70} value={label.name} onChange={e => update(label.id, 'name', e.target.value.toLocaleUpperCase('pt-BR'))} placeholder="Nome do produto" /></label>
                  <label>Código<input inputMode="numeric" maxLength={12} value={label.code} onChange={e => update(label.id, 'code', e.target.value)} /></label>
                  <label>Preço (R$)<input inputMode="decimal" maxLength={8} value={label.price} onChange={e => update(label.id, 'price', e.target.value)} placeholder="7,99" /></label>
                  <label>Unidade<input maxLength={24} value={label.unit} onChange={e => update(label.id, 'unit', e.target.value.toLocaleUpperCase('pt-BR'))} /></label>
                  <label>Quantidade<input type="number" min="0" max="99" step="1" value={label.copies} onChange={e => update(label.id, 'copies', e.target.value)} /></label>
                  <button type="button" className="poster-button poster-button-danger" title="Excluir produto" aria-label={'Excluir ' + (label.name || 'etiqueta')} onClick={() => setLabels(rows => rows.filter(row => row.id !== label.id))}><Trash2 size={16} /></button>
                  {errors[index] && <p className="etiquetas-error" role="alert">{errors[index]}</p>}
                </div>
              ))}
              {!labels.length && <p>Nenhum produto cadastrado. Clique em Nova etiqueta.</p>}
            </div>
          </section>
          <section className="poster-panel etiquetas-preview">
            <div className="poster-panel-heading"><div><span className="poster-section-kicker">Pré-visualização</span><h2>Folha A4</h2><p>90 × 40 mm · até {LABELS_PER_SHEET} etiquetas por folha.</p></div></div>
            <div className="etiquetas-paper-preview">
              <Sheet labels={pages[currentPage] || []} />
            </div>
            <div className="etiquetas-pager">
              <button type="button" className="poster-button poster-button-secondary" aria-label="Folha anterior" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}><ChevronLeft size={16} /></button>
              <span>{pages.length ? currentPage + 1 : 0} de {pages.length} folhas</span>
              <button type="button" className="poster-button poster-button-secondary" aria-label="Próxima folha" disabled={currentPage >= pages.length - 1} onClick={() => setPage(currentPage + 1)}><ChevronRight size={16} /></button>
            </div>
            <button type="button" className="poster-button poster-button-primary etiquetas-print-button" disabled={invalid || !count} onClick={() => window.print()}><Printer size={17} /> Imprimir etiquetas</button>
            {invalid && <p className="etiquetas-error" role="status">Corrija os campos indicados antes de imprimir.</p>}
            <p>Na impressão, selecione A4, escala 100%, sem cabeçalhos e rodapés. Ative os gráficos de fundo para preservar o modelo preto.</p>
          </section>
        </div>
      </div>
      {createPortal(<div className="etiquetas-print-root" aria-hidden="true">{!invalid && pages.map((items, index) => <Sheet key={index} labels={items} />)}</div>, document.body)}
    </div>
  )
}
