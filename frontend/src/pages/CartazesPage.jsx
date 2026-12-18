import '../styles/posters.css'
import { ChevronLeft, ChevronRight, ClipboardPaste, History, LayoutGrid, Maximize2, Pencil, Printer, Settings, Trash2, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import PosterInputActionsMenu from '../components/posters/PosterInputActionsMenu'
import ProductSearchBox from '../components/posters/ProductSearchBox'
import CartazLojaPicker from '../components/posters/CartazLojaPicker'
import PosterPreview from '../components/posters/PosterPreview'
import PosterPrintDialog from '../components/posters/PosterPrintDialog'
import PosterFormatPickerModal from '../components/posters/PosterFormatPickerModal'
import PosterSheet from '../components/posters/PosterSheet'
import {
  getPageCount,
  getPosterFormat,
  POSTER_FORMAT_OPTIONS,
} from '../config/posterFormats'
import { getDefaultTemplateForFormat } from '../config/posterTemplates'
import { countProductLines, parseProducts } from '../utils/posterParser'
import { setPlacasDicionario } from '../poster-engine/parseProduct.js'
import { memoriaDivergente } from '../poster-engine/placasMemoria.js'
import { derivarCorrecoes } from '../poster-engine/placasAprendizado.js'
import { carregarDicionario, registrarCorrecoes } from '../services/placasDicionario.js'
import { appendProductLine, productToLine } from '../utils/posterSearch'
import { getLojaSalva, salvarLoja } from '../utils/cartazLoja'
import { deletePosterJob, listPosterJobs, savePosterJob } from '../utils/posterHistoryStorage'
import { loadPosterTemplate } from '../utils/posterTemplateStorage'
import { createPosterLayouts } from '../poster-engine/layoutPlan'
import { createAppTitleLayouts } from '../poster-engine/appTitleLayout.js'
import { resolveActivePosterTemplate } from '../poster-engine/resolveActivePosterTemplate.js'
import { createBrowserTextMeasure } from '../utils/posterBrowserMeasure'
import { useAuth } from '../auth/AuthProvider'

const PRINT_STYLE_ID = 'poster-dynamic-page'
const FIELD_COLUMNS = [
  ['description', 'Descrição'],
  ['subdescription', 'Subdescrição'],
  ['complement', 'Complemento'],
  ['unit', 'Gramatura'],
  ['price', 'Venda'],
]
const APP_FIELD_COLUMNS = [
  ['description', 'Descrição'],
  ['subdescription', 'Subdescrição'],
  ['complement', 'Complemento'],
  ['unit', 'Gramatura'],
  ['price', 'Preço App'],
  ['validity', 'Validade'],
  ['regularPrice', 'Preço fora do App'],
]
const EXAMPLE_PRODUCTS = 'Cerveja Heineken Long Neck 300ml 5,99\nPão Francês kg 10,90\nPão de queijo kg 20,90'

function normalizeImportedPrice(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value.toFixed(2).replace('.', ',')
  return String(value || '').trim().replace(/^R\$\s*/i, '').replace(/^(\d+)\.(\d{2})$/, '$1,$2')
}

function isHeaderRow(values) {
  const text = values.join(' ').toLocaleLowerCase('pt-BR')
  return /descri[cç][aã]o|produto|pre[cç]o|venda|gramatura|unidade/.test(text)
}

function spreadsheetRowsToSource(rows) {
  const contentRows = rows
    .map((row) => row.filter((value) => String(value ?? '').trim()))
    .filter((row) => row.length)
  const dataRows = isHeaderRow((contentRows[0] || []).map((value) => String(value).trim())) ? contentRows.slice(1) : contentRows

  return dataRows.map((row) => {
    if (row.length === 1) return String(row[0]).trim()
    const values = row.map((value) => String(value ?? '').trim())
    values[values.length - 1] = normalizeImportedPrice(row.at(-1))
    return values.join(' ')
  }).join('\n')
}

function splitIntoPages(products, perPage) {
  if (!products.length) return [[]]
  return Array.from({ length: Math.ceil(products.length / perPage) }, (_, index) => (
    products.slice(index * perPage, (index + 1) * perPage)
  ))
}

function productDisplayName(product) {
  return [product?.description, product?.subdescription, product?.complement, product?.unit].filter(Boolean).join(' ') || 'Cartazes'
}

function applyPosterPrintPage(format, includeBackground = false) {
  let style = document.getElementById(PRINT_STYLE_ID)
  if (!style) {
    style = document.createElement('style')
    style.id = PRINT_STYLE_ID
    document.head.appendChild(style)
  }
  // Dimensões explícitas: o navegador não precisa reconhecer o nome do papel SRA3.
  style.textContent = `@page { size: ${format.widthMm}mm ${format.heightMm}mm; margin: 0; }`
  document.body.classList.add('poster-printing')
  document.body.classList.toggle('poster-print-with-background', Boolean(includeBackground))
}

function clearPosterPrintPage() {
  document.getElementById(PRINT_STYLE_ID)?.remove()
  document.body.classList.remove('poster-printing', 'poster-print-with-background')
}

const FILA_MEMORIA_KEY = 'placas-memoria-fila'

// Enfileira (localStorage) a memória exata nova/alterada para virar PR do JSON
// versionado. Log no console para export. Tolerante: nunca bloqueia a impressão.
function enfileirarMemoria(novas) {
  const chaves = Object.keys(novas || {})
  if (!chaves.length) return
  try {
    const atual = JSON.parse(window.localStorage.getItem(FILA_MEMORIA_KEY) || '{}')
    const combinada = { ...atual, ...novas }
    window.localStorage.setItem(FILA_MEMORIA_KEY, JSON.stringify(combinada))
    console.info(`[placas] memória nova para PR: ${chaves.length} produto(s) na fila "${FILA_MEMORIA_KEY}"`, novas)
  } catch {
    /* silencioso de propósito */
  }
}

export default function CartazesPage() {
  const { hasPermission } = useAuth()
  const navigate = useNavigate()
  const [sourceText, setSourceText] = useState('')
  const sourceTextareaRef = useRef(null)
  const generalFileInputRef = useRef(null)
  const excelFileInputRef = useRef(null)
  const [productData, setProductData] = useState([])
  const [formatId, setFormatId] = useState(null)
  const [templateId, setTemplateId] = useState(null)
  const [templateConfig, setTemplateConfig] = useState(() => loadPosterTemplate(getDefaultTemplateForFormat('A4X4').id))
  const [currentPage, setCurrentPage] = useState(0)
  const [printDialogOpen, setPrintDialogOpen] = useState(false)
  const [printConfig, setPrintConfig] = useState({ copies: 1, includeBackground: false })
  const [activeSection, setActiveSection] = useState('create')
  const [historyItems, setHistoryItems] = useState(() => listPosterJobs())
  const [currentJobId, setCurrentJobId] = useState(null)
  const [selectedProductId, setSelectedProductId] = useState(null)
  const [checkedProductIds, setCheckedProductIds] = useState([])
  const [fontAvailable, setFontAvailable] = useState(null)
  const [formatPickerOpen, setFormatPickerOpen] = useState(true)
  const [inputActionsOpen, setInputActionsOpen] = useState(false)
  const [importError, setImportError] = useState('')
  const [previewDialogOpen, setPreviewDialogOpen] = useState(false)
  const [printOnlyCurrentPage, setPrintOnlyCurrentPage] = useState(false)
  const [loja, setLoja] = useState(() => getLojaSalva())
  const [lojaPickerOpen, setLojaPickerOpen] = useState(false)
  const [lojaPickerRequired, setLojaPickerRequired] = useState(false)
  // Dicionário aprendido já conhecido nesta sessão (evita reenviar termos ao imprimir).
  const dicionarioRef = useRef({ tipos: [], marcas: [] })

  // Carrega o dicionário aprendido (Supabase) e injeta no parser. Tolerante a falha.
  useEffect(() => {
    let ativo = true
    carregarDicionario().then((dic) => {
      if (!ativo) return
      setPlacasDicionario(dic)
      dicionarioRef.current = dic
    })
    return () => { ativo = false }
  }, [])

  useEffect(() => {
    const modalOpen = formatPickerOpen || previewDialogOpen || printDialogOpen
    if (!modalOpen) return undefined

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    document.body.classList.add('poster-modal-scroll-lock')

    return () => {
      document.body.style.overflow = previousOverflow
      document.body.classList.remove('poster-modal-scroll-lock')
    }
  }, [formatPickerOpen, previewDialogOpen, printDialogOpen])

  const hasFormat = Boolean(formatId)
  const formatConfig = getPosterFormat(formatId)
  // A troca de formato deve usar as caixas e estilos certos no mesmo render.
  // Não depende do useEffect que recarrega o modelo salvo após a atualização.
  const activeTemplate = useMemo(
    () => resolveActivePosterTemplate(formatConfig, templateConfig,
      (id) => loadPosterTemplate(getDefaultTemplateForFormat(id).id)),
    [formatConfig, templateConfig],
  )
  const posterTextMeasure = useMemo(() => createBrowserTextMeasure(), [fontAvailable])
  const layoutPlans = useMemo(
    () => formatConfig.specialLayout === 'app-offer'
      ? createAppTitleLayouts(productData, activeTemplate, formatConfig, posterTextMeasure)
      : createPosterLayouts(productData, activeTemplate, formatConfig, posterTextMeasure),
    [activeTemplate, formatConfig, posterTextMeasure, productData],
  )
  const inputCount = countProductLines(sourceText)
  const pages = useMemo(
    () => splitIntoPages(productData, formatConfig.postersPerSheet),
    [formatConfig.postersPerSheet, productData],
  )
  const pageCount = getPageCount(productData.length, formatConfig)
  const pageProducts = pages[currentPage] || pages[0]
  const firstPoster = productData.length ? currentPage * formatConfig.postersPerSheet + 1 : 0
  const lastPoster = productData.length
    ? Math.min(productData.length, firstPoster + pageProducts.length - 1)
    : 0

  useEffect(() => {
    setCurrentPage((page) => Math.min(page, pageCount - 1))
  }, [pageCount])

  useEffect(() => {
    if (!templateId) return
    setTemplateConfig(loadPosterTemplate(templateId))
  }, [templateId])

  useEffect(() => {
    if (!templateId) return undefined
    const refreshTemplate = () => setTemplateConfig(loadPosterTemplate(templateId))
    window.addEventListener('focus', refreshTemplate)
    return () => window.removeEventListener('focus', refreshTemplate)
  }, [templateId])

  useEffect(() => {
    let active = true
    document.fonts.load('16px "Burbank Big Cd Bk"').then(() => {
      if (active) setFontAvailable(document.fonts.check('16px "Burbank Big Cd Bk"'))
    }).catch(() => {
      if (active) setFontAvailable(false)
    })
    return () => { active = false }
  }, [])

  const persistCurrentJob = useCallback((products = productData, forcedId = currentJobId, jobSource = sourceText) => {
    if (!products.length) return null
    const saved = savePosterJob({
      id: forcedId,
      sourceText: jobSource,
      formatId,
      templateId,
      productCount: products.length,
      pageCount: getPageCount(products.length, getPosterFormat(formatId)),
      products,
    })
    setCurrentJobId(saved.id)
    setHistoryItems(listPosterJobs())
    return saved
  }, [currentJobId, formatId, productData, sourceText, templateId])

  useEffect(() => {
    if (!currentJobId || !productData.length) return undefined
    const timer = window.setTimeout(() => persistCurrentJob(), 350)
    return () => window.clearTimeout(timer)
  }, [currentJobId, formatId, persistCurrentJob, productData, templateId])

  const applyProductSource = (nextSource) => {
    if (!hasFormat) { setFormatPickerOpen(true); return }
    const appTemplate = getDefaultTemplateForFormat(formatConfig.id)
    // rawLine = a linha original colada, pareada por índice (parse ignora linhas vazias).
    const linhas = nextSource.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
    const products = parseProducts(nextSource).map((product, i) => {
      const comRaw = { ...product, rawLine: linhas[i] || '' }
      return formatConfig.specialLayout === 'app-offer' ? ({
        ...comRaw,
        validity: appTemplate.appValidityText.replace(/^OFERTA VÁLIDA ATÉ\s*/i, ''),
        regularLabel: appTemplate.appRegularLabel,
        regularPrice: '',
      }) : comRaw
    })
    setSourceText(nextSource)
    setProductData(products)
    setCurrentPage(0)
    setSelectedProductId(products[0]?.id || null)
    setCheckedProductIds([])
    persistCurrentJob(products, currentJobId, nextSource)
  }

  const generatePosters = () => applyProductSource(sourceText)

  // Busca no servidor da loja: acrescenta a linha "nome preço" ao texto atual
  // (o preço promocional, se houver, já vem resolvido do servidor). A pessoa
  // revisa e clica em Gerar cartazes como de costume.
  const handlePickProduct = (item) => {
    setSourceText((atual) => appendProductLine(atual, productToLine(item)))
    window.requestAnimationFrame(() => {
      const el = sourceTextareaRef.current
      if (el) { el.focus(); el.selectionStart = el.value.length; el.selectionEnd = el.value.length }
    })
  }

  const handleChooseLoja = (nova) => {
    setLoja(nova)
    salvarLoja(nova)
    setLojaPickerOpen(false)
    setLojaPickerRequired(false)
  }

  const abrirSeletorLoja = () => { setLojaPickerRequired(false); setLojaPickerOpen(true) }

  const clearProductList = () => {
    setSourceText('')
    setProductData([])
    setCurrentJobId(null)
    setSelectedProductId(null)
    setCheckedProductIds([])
    setCurrentPage(0)
    setImportError('')
    window.requestAnimationFrame(() => sourceTextareaRef.current?.focus())
  }

  const importProductFile = async (file) => {
    if (!file) return
    setImportError('')
    try {
      const extension = file.name.split('.').pop()?.toLocaleLowerCase('pt-BR')
      let importedSource = ''
      if (extension === 'txt') {
        importedSource = await file.text()
      } else if (extension === 'csv' || extension === 'xls' || extension === 'xlsx') {
        const XLSX = await import('@e965/xlsx')
        const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' })
        const firstSheet = workbook.Sheets[workbook.SheetNames[0]]
        importedSource = spreadsheetRowsToSource(XLSX.utils.sheet_to_json(firstSheet, { header: 1, raw: true, defval: '' }))
      } else {
        throw new Error('Formato não suportado.')
      }
      if (!importedSource.trim()) throw new Error('O arquivo não possui produtos para importar.')
      applyProductSource(importedSource)
      window.requestAnimationFrame(() => sourceTextareaRef.current?.focus())
    } catch (error) {
      setImportError(error instanceof Error ? error.message : 'Não foi possível importar o arquivo.')
    }
  }

  const handleInputAction = (action) => {
    if (action === 'file') generalFileInputRef.current?.click()
    if (action === 'excel') excelFileInputRef.current?.click()
    if (action === 'example') applyProductSource(EXAMPLE_PRODUCTS)
    if (action === 'clear') clearProductList()
  }

  const updateProduct = (id, field, value) => {
    const normalized = ['price', 'regularPrice'].includes(field) ? value : value.toLocaleUpperCase('pt-BR')
    setProductData((products) => products.map((product) => (
      product.id === id ? { ...product, [field]: normalized } : product
    )))
  }

  const selectProduct = (id) => {
    const index = productData.findIndex((product) => product.id === id)
    if (index < 0) return
    setSelectedProductId(id)
    setCurrentPage(Math.floor(index / formatConfig.postersPerSheet))
    window.requestAnimationFrame(() => document.querySelector(`tr[data-product-id="${id}"]`)?.scrollIntoView({ block: 'nearest' }))
  }

  const goToPage = (nextPage) => {
    const bounded = Math.max(0, Math.min(pageCount - 1, nextPage))
    setCurrentPage(bounded)
    setSelectedProductId(productData[bounded * formatConfig.postersPerSheet]?.id || null)
  }

  const toggleCheckedProduct = (id) => setCheckedProductIds((current) => (
    current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
  ))

  const deleteSelectedProducts = () => {
    const selected = new Set(checkedProductIds)
    const remaining = productData.filter((product) => !selected.has(product.id))
    setProductData(remaining)
    setCheckedProductIds([])
    setSelectedProductId(remaining[0]?.id || null)
    setCurrentPage(0)
  }

  const startNewPosterJob = () => {
    persistCurrentJob()
    setSourceText('')
    setProductData([])
    setCurrentJobId(null)
    setSelectedProductId(null)
    setCheckedProductIds([])
    setCurrentPage(0)
    setActiveSection('create')
    setFormatId(null)
    setTemplateId(null)
    setFormatPickerOpen(true)
    window.requestAnimationFrame(() => sourceTextareaRef.current?.focus())
  }

  const openHistoryJob = (job) => {
    const cloned = savePosterJob({ ...job, id: undefined, createdAt: undefined, updatedAt: undefined })
    setSourceText(job.sourceText || '')
    setProductData(job.products || [])
    const historyFormat = getPosterFormat(job.formatId)
    const historyTemplateId = getDefaultTemplateForFormat(historyFormat.id).id
    setFormatId(historyFormat.id)
    setTemplateId(historyTemplateId)
    setTemplateConfig(loadPosterTemplate(historyTemplateId))
    setCurrentJobId(cloned.id)
    setCurrentPage(0)
    setSelectedProductId(job.products?.[0]?.id || null)
    setCheckedProductIds([])
    setHistoryItems(listPosterJobs())
    setActiveSection('create')
  }

  const removeHistoryJob = (id) => {
    deletePosterJob(id)
    setHistoryItems(listPosterJobs())
  }

  const closePrintDialog = useCallback(() => setPrintDialogOpen(false), [])
  const closeFormatPicker = () => setFormatPickerOpen(false)
  const selectFormat = (nextFormat) => {
    const nextTemplateId = getDefaultTemplateForFormat(nextFormat).id
    setFormatId(nextFormat)
    setTemplateId(nextTemplateId)
    setTemplateConfig(loadPosterTemplate(nextTemplateId))
    setCurrentPage(0)
    setPreviewDialogOpen(false)
    setPrintDialogOpen(false)
    if (getPosterFormat(nextFormat).specialLayout === 'app-offer') {
      const appTemplate = getDefaultTemplateForFormat(nextFormat)
      setProductData((products) => products.map((product) => ({
        ...product,
        validity: product.validity || appTemplate.appValidityText.replace(/^OFERTA VÁLIDA ATÉ\s*/i, ''),
        regularLabel: product.regularLabel || appTemplate.appRegularLabel,
        regularPrice: product.regularPrice || '',
      })))
    }
    setFormatPickerOpen(false)
    // 1ª vez: sem loja escolhida, pede a loja (o preço vem dela).
    if (!loja) { setLojaPickerRequired(true); setLojaPickerOpen(true) }
  }

  // Aprende com a impressão: dos produtos revisados, deriva tipos/marcas novos
  // (não os já conhecidos) e sobe pro Supabase. Fire-and-forget, nunca bloqueia.
  const aprenderComImpressao = useCallback(() => {
    const tiposSet = new Set(dicionarioRef.current.tipos)
    const marcasSet = new Set(dicionarioRef.current.marcas)
    const filaMemoria = {}
    for (const produto of productData) {
      if (!produto.rawLine) continue
      let correcoes
      try { correcoes = derivarCorrecoes(produto.rawLine, produto) } catch { continue }
      // Memória exata nova/alterada: enfileira para PR (independe de tipo/marca novos).
      const mem = correcoes.memoria
      if (mem && memoriaDivergente(mem.chave, mem.layout)) filaMemoria[mem.chave] = mem.layout
      const tipos = correcoes.tipos.filter((t) => !tiposSet.has(t.chave))
      const marcas = correcoes.marcas.filter((m) => !marcasSet.has(m.chave))
      if (tipos.length || marcas.length) {
        tipos.forEach((t) => tiposSet.add(t.chave))
        marcas.forEach((m) => marcasSet.add(m.chave))
        registrarCorrecoes({ tipos, marcas }, loja?.codigo)
      }
    }
    dicionarioRef.current = { tipos: [...tiposSet], marcas: [...marcasSet] }
    enfileirarMemoria(filaMemoria)
  }, [productData, loja])

  const printPosters = (confirmedConfig) => {
    if (fontAvailable === false) return
    aprenderComImpressao()
    const effectiveConfig = { ...confirmedConfig, includeBackground: Boolean(confirmedConfig.includeBackground) }
    setPrintConfig(effectiveConfig)
    closePrintDialog()
    applyPosterPrintPage(formatConfig, effectiveConfig.includeBackground)
    const cleanup = () => {
      clearPosterPrintPage()
      window.removeEventListener('afterprint', cleanup)
    }
    window.addEventListener('afterprint', cleanup)
    requestAnimationFrame(() => requestAnimationFrame(() => window.print()))
    window.setTimeout(cleanup, 2000)
  }

  const printCurrentSheet = () => {
    setPrintOnlyCurrentPage(true)
    printPosters({ ...printConfig, copies: 1 })
    window.setTimeout(() => setPrintOnlyCurrentPage(false), 2200)
  }

  const editPreviewProduct = () => {
    setPreviewDialogOpen(false)
    if (selectedProductId) selectProduct(selectedProductId)
    window.requestAnimationFrame(() => document.querySelector('.poster-products-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }

  return (
    <div className="page page-cartazes page-view-enter">
      <div className="poster-screen">
        <header className="poster-page-header">
          <div>
            <span className="poster-page-kicker">Comunicação de ofertas</span>
            <h1>Cartaz Rápido</h1>
            <p>Crie, confira e imprima placas promocionais.</p>
          </div>
          <div className="poster-header-stat">
            <strong>{productData.length}</strong>
            <span>{productData.length === 1 ? 'cartaz pronto' : 'cartazes prontos'}</span>
          </div>
        </header>

        <nav className="poster-module-nav" aria-label="Cartaz Rápido">
          <button type="button" className={activeSection === 'create' ? 'active' : ''} onClick={startNewPosterJob}><LayoutGrid size={16} /> Novo cartaz</button>
          <button type="button" className={activeSection === 'history' ? 'active' : ''} onClick={() => { setHistoryItems(listPosterJobs()); setActiveSection('history') }}><History size={16} /> Histórico</button>
          {hasPermission('cartazesAdmin') ? <button type="button" onClick={() => navigate('/cartazes/admin-layout')}><Settings size={16} /> Configurações</button> : null}
          <button type="button" className="poster-format-chip" onClick={() => setFormatPickerOpen(true)}>{hasFormat ? formatConfig.label : 'Escolher formato'} <span>· Alterar formato</span></button>
          <button type="button" className="poster-format-chip poster-loja-chip" onClick={abrirSeletorLoja}>{loja ? `Loja: ${loja.nome}` : 'Definir loja'} <span>· {loja ? 'Alterar' : 'Preço da busca'}</span></button>
        </nav>

        {fontAvailable === false ? <div className="poster-font-error" role="alert">Fonte Burbank Big Cd Bk não encontrada.</div> : null}

        {activeSection === 'create' ? <div className="poster-workspace">
          <main className="poster-editor-column">
            <section className="poster-panel poster-input-panel">
              <div className="poster-panel-heading poster-input-heading">
                <div>
                  <span className="poster-section-kicker">Entrada rápida</span>
                  <h2>Cole seus produtos</h2>
                  <p>Uma linha por produto. Nós separamos descrição, complemento, gramatura e preço para você revisar.</p>
                </div>
                <span className="poster-current-format">{hasFormat ? `Formato: ${formatConfig.label}` : 'Escolha um formato'}</span>
              </div>

              <div className="poster-search-block">
                <span className="poster-input-subtitle">Buscar no sistema da loja</span>
                <ProductSearchBox loja={loja?.codigo} disabled={!loja} onPick={handlePickProduct} />
                {loja
                  ? <span className="poster-search-foot">Preço da loja <b>{loja.nome}</b> · o produto escolhido vira uma linha abaixo para revisar.</span>
                  : <button type="button" className="poster-search-foot poster-search-foot-link" onClick={abrirSeletorLoja}>Escolha a loja para buscar preços.</button>}
              </div>

              {formatId === 'SRA3' ? (
                <div className="poster-sra3-format-hint" role="note">
                  <strong>SRA3 · 320 × 450 mm</strong>
                  <span>Placa ampliada com o mesmo fundo A3. Este formato deve estar selecionado aqui no painel <b>antes</b> de abrir a impressão. Escolher SRA3 apenas no Chrome não amplia uma placa A3.</span>
                </div>
              ) : null}

              {formatConfig.specialLayout === 'app-offer' ? (
                <div className="poster-app-format-hint">
                  <strong>Modelo App</strong>
                  <span>Este formato adiciona preço App, validade e preço fora do App na revisão.</span>
                </div>
              ) : null}

              <label className="poster-textarea-field">
                <span className="poster-input-subtitle">Uma linha por produto</span>
                <textarea
                  ref={sourceTextareaRef}
                  value={sourceText}
                  onChange={(event) => setSourceText(event.target.value)}
                  placeholder={'Pão Francês kg 10,90\nCerveja Heineken Long Neck 300ml 5,99\nCoca Cola Zero 2L 9,99'}
                  rows={7}
                  onKeyDown={(event) => {
                    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && inputCount) generatePosters()
                  }}
                />
              </label>
              <input ref={generalFileInputRef} className="poster-visually-hidden" type="file" accept=".txt,.csv,.xls,.xlsx,text/plain,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(event) => { importProductFile(event.target.files?.[0]); event.target.value = '' }} />
              <input ref={excelFileInputRef} className="poster-visually-hidden" type="file" accept=".xls,.xlsx,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(event) => { importProductFile(event.target.files?.[0]); event.target.value = '' }} />
              {importError ? <p className="poster-import-error" role="alert">{importError}</p> : null}

              <div className="poster-input-footer">
                <div className="poster-input-meta">
                  <PosterInputActionsMenu open={inputActionsOpen} onOpenChange={setInputActionsOpen} onAction={handleInputAction} />
                  <span><strong>{inputCount}</strong> {inputCount === 1 ? 'produto identificado' : 'produtos identificados'} · Ctrl+Enter</span>
                </div>
                <button type="button" className="poster-button poster-button-primary" onClick={generatePosters} disabled={!inputCount || !hasFormat}>
                  <LayoutGrid size={17} /> {productData.length ? 'Atualizar pré-visualização' : 'Gerar cartazes'}
                </button>
              </div>
            </section>

            <section className="poster-panel poster-products-panel">
              <div className="poster-panel-heading poster-table-heading">
                <div>
                  <span className="poster-section-kicker">Conteúdo interpretado</span>
                  <h2>Lista de placas</h2>
                  <p>Revise os campos antes de imprimir. Alterações são refletidas automaticamente na prévia.</p>
                </div>
                <div className="poster-table-actions">
                  {checkedProductIds.length ? <button type="button" className="poster-button poster-button-danger" onClick={deleteSelectedProducts}><Trash2 size={15} /> Excluir {checkedProductIds.length}</button> : null}
                  <span className="poster-product-badge">{productData.length}</span>
                </div>
              </div>

              {productData.length ? (
                <div className="poster-table-wrap">
                  <table className={`poster-product-table ${formatConfig.specialLayout === 'app-offer' ? 'poster-product-table-app' : ''}`}>
                    <thead><tr><th className="poster-select-column"><span className="sr-only">Selecionar</span></th>{(formatConfig.specialLayout === 'app-offer' ? APP_FIELD_COLUMNS : FIELD_COLUMNS).map(([, label]) => <th key={label}>{label}</th>)}</tr></thead>
                    <tbody>
                      {productData.map((product) => (
                        <tr key={product.id} data-product-id={product.id} className={selectedProductId === product.id ? 'selected' : ''} onClick={() => selectProduct(product.id)}>
                          <td className="poster-select-column" data-label="Selecionar">
                            <input type="checkbox" aria-label={`Selecionar ${product.description || 'produto'}`} checked={checkedProductIds.includes(product.id)} onClick={(event) => event.stopPropagation()} onChange={() => toggleCheckedProduct(product.id)} />
                          </td>
                          {(formatConfig.specialLayout === 'app-offer' ? APP_FIELD_COLUMNS : FIELD_COLUMNS).map(([field, label]) => (
                            <td key={field} data-label={label}>
                              <input
                                aria-label={`${label} de ${product.description || 'produto'}`}
                                value={product[field] || ''}
                                onFocus={() => selectProduct(product.id)}
                                onChange={(event) => updateProduct(product.id, field, event.target.value)}
                              />
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="poster-empty-table poster-empty-table-guided">
                  <span className="poster-empty-icon"><ClipboardPaste size={24} /></span>
                  <strong>Comece colando seus produtos</strong>
                  <span>Use uma linha por produto e clique em <b>Gerar cartazes</b> para revisar a interpretação e visualizar as placas.</span>
                  <div>
                    <button type="button" className="poster-button poster-button-secondary" onClick={() => handleInputAction('example')}>Usar exemplo</button>
                    <button type="button" className="poster-button poster-button-secondary" onClick={() => handleInputAction('file')}>Importar arquivo</button>
                  </div>
                </div>
              )}
            </section>
          </main>

          <aside className="poster-preview-column">
            <section className="poster-panel poster-preview-panel">
              <div className="poster-preview-heading">
                <div>
                  <span className="poster-section-kicker">Pré-visualização</span>
                  <h2>Folha {currentPage + 1} de {pageCount}</h2>
                  <div className="poster-preview-meta">
                    <span>{formatConfig.label}</span>
                    <span>{formatConfig.postersPerSheet} {formatConfig.postersPerSheet === 1 ? 'placa por folha' : 'placas por folha'}</span>
                  </div>
                </div>
                <span>{firstPoster === lastPoster ? `${firstPoster} / ${productData.length}` : `${firstPoster}–${lastPoster} / ${productData.length}`}</span>
              </div>

              <PosterPreview
                format={formatConfig}
                products={pageProducts}
                template={activeTemplate}
                layoutPlans={layoutPlans}
                showBackground
                startIndex={currentPage * formatConfig.postersPerSheet}
                selectedProductId={selectedProductId}
                onSelectProduct={selectProduct}
                onOpen={() => productData.length && setPreviewDialogOpen(true)}
              />
              {!productData.length ? (
                <div className="poster-preview-empty">
                  <LayoutGrid size={20} />
                  <strong>Sua prévia aparecerá aqui</strong>
                  <span>Gere os cartazes para conferir exatamente como cada folha será impressa.</span>
                </div>
              ) : null}
              {productData.length ? <button type="button" className="poster-preview-open" onClick={() => setPreviewDialogOpen(true)}><Maximize2 size={15} /> Ampliar placa</button> : null}

              <div className="poster-preview-nav">
                <button type="button" className="poster-icon-button" onClick={() => goToPage(currentPage - 1)} disabled={currentPage === 0} aria-label="Folha anterior"><ChevronLeft size={18} /></button>
                <span><strong>{currentPage + 1}</strong> / {pageCount}</span>
                <button type="button" className="poster-icon-button" onClick={() => goToPage(currentPage + 1)} disabled={currentPage >= pageCount - 1} aria-label="Próxima folha"><ChevronRight size={18} /></button>
              </div>

              {formatConfig.invertedSlots.length ? <p className="poster-format-note">A placa superior já sai invertida neste formato.</p> : null}

              <button type="button" className="poster-button poster-button-primary poster-print-action" onClick={() => setPrintDialogOpen(true)} disabled={!productData.length || fontAvailable === false}>
                <Printer size={17} /> Revisar e imprimir
              </button>
            </section>
          </aside>
        </div> : null}

        {activeSection === 'create' && productData.length ? (
          <button
            type="button"
            className="poster-mobile-preview-fab"
            onClick={() => setPreviewDialogOpen(true)}
            aria-label={`Ver pré-visualização dos ${productData.length} cartazes`}
          >
            <Maximize2 size={18} />
            <span>Ver prévia</span>
            <b>{productData.length}</b>
          </button>
        ) : null}

        {activeSection === 'history' ? (
          <section className="poster-panel poster-history-panel">
            <div className="poster-panel-heading">
              <div><span className="poster-section-kicker"><History size={14} /> Trabalhos salvos</span><h2>Histórico</h2></div>
              <span className="poster-product-badge">{historyItems.length}</span>
            </div>
            {historyItems.length ? <div className="poster-history-list">
              {historyItems.map((job) => (
                <article key={job.id}>
                  <button type="button" className="poster-history-open" onClick={() => openHistoryJob(job)}>
                    <strong>{productDisplayName(job.products?.[0])}</strong>
                    <span>{new Date(job.updatedAt).toLocaleString('pt-BR')} · {getPosterFormat(job.formatId).label}</span>
                    <small>{job.productCount} cartazes · {job.pageCount} folhas</small>
                  </button>
                  <button type="button" className="poster-icon-button" aria-label={`Excluir ${productDisplayName(job.products?.[0])}`} onClick={() => removeHistoryJob(job.id)}><Trash2 size={17} /></button>
                </article>
              ))}
            </div> : <div className="poster-empty-table"><History size={22} /><strong>Nenhum trabalho salvo</strong><span>Os trabalhos aparecem aqui depois de gerar ou atualizar placas.</span></div>}
          </section>
        ) : null}

      </div>

      <div className="poster-print-root" aria-hidden="true">
        {Array.from({ length: printConfig.copies }, (_, copyIndex) => (printOnlyCurrentPage ? [pageProducts] : pages).map((products, pageIndex) => (
          <PosterSheet
            key={`${copyIndex}-${pageIndex}`}
            className="poster-print-sheet"
            format={formatConfig}
            products={products}
            template={activeTemplate}
            layoutPlans={layoutPlans}
            showBackground
          />
        )))}
      </div>

      <PosterPrintDialog
        open={printDialogOpen}
        format={formatConfig}
        productCount={productData.length}
        pageCount={pageCount}
        printConfig={printConfig}
        onClose={closePrintDialog}
        onPrint={printPosters}
      />
      <PosterFormatPickerModal
        open={formatPickerOpen}
        currentFormatId={formatId}
        formats={POSTER_FORMAT_OPTIONS}
        onClose={closeFormatPicker}
        onSelect={selectFormat}
        required={!hasFormat}
      />
      <CartazLojaPicker
        open={lojaPickerOpen}
        current={loja}
        required={lojaPickerRequired}
        onChoose={handleChooseLoja}
        onClose={() => setLojaPickerOpen(false)}
      />
      {previewDialogOpen ? createPortal(
        <div className="poster-modal-backdrop poster-preview-dialog-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setPreviewDialogOpen(false)}>
          <section className="poster-modal poster-preview-dialog" role="dialog" aria-modal="true" aria-label="Visualização ampliada da folha">
            <header><div><span className="poster-modal-kicker">Visualização · {formatConfig.label}</span><h2>{productDisplayName(pageProducts[0])}</h2></div><button type="button" className="poster-icon-button" onClick={() => setPreviewDialogOpen(false)} aria-label="Fechar visualização"><X size={18} /></button></header>
            <div className="poster-preview-dialog-canvas"><PosterPreview fitViewport format={formatConfig} products={pageProducts} template={activeTemplate} layoutPlans={layoutPlans} showBackground startIndex={currentPage * formatConfig.postersPerSheet} selectedProductId={selectedProductId} onSelectProduct={selectProduct} /></div>
            <div className="poster-preview-nav"><button type="button" className="poster-icon-button" onClick={() => goToPage(currentPage - 1)} disabled={currentPage === 0} aria-label="Folha anterior"><ChevronLeft size={18} /></button><span><strong>{currentPage + 1}</strong> / {pageCount}</span><button type="button" className="poster-icon-button" onClick={() => goToPage(currentPage + 1)} disabled={currentPage >= pageCount - 1} aria-label="Próxima folha"><ChevronRight size={18} /></button></div>
            <footer><button type="button" className="poster-button poster-button-secondary" onClick={editPreviewProduct}><Pencil size={16} /> Editar</button><button type="button" className="poster-button poster-button-secondary" onClick={printCurrentSheet}><Printer size={16} /> Imprimir esta folha</button><button type="button" className="poster-button poster-button-primary" onClick={printCurrentSheet}><Printer size={16} /> Imprimir / Salvar PDF</button></footer>
          </section>
        </div>,
        document.body,
      ) : null}
    </div>
  )
}
