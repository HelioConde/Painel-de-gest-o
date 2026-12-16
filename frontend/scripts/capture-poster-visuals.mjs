import { chromium } from 'playwright'
import fs from 'node:fs/promises'
import path from 'node:path'

const baseUrl = process.env.CAPTURE_BASE_URL || 'http://127.0.0.1:5183'
const outDir = path.resolve('screenshots/cartazes')
await fs.mkdir(outDir, { recursive: true })

const browser = await chromium.launch({ headless: true })

async function openQaPage(page) {
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(`${baseUrl}/#/visual-qa/cartazes`, { waitUntil: 'networkidle' })
  await page.locator('[data-fonts-ready="true"]').waitFor({ state: 'visible', timeout: 20_000 })
  await page.locator('.poster-visual-qa-card').first().waitFor({ state: 'visible' })
  return errors
}

const desktop = await browser.newPage({ viewport: { width: 1440, height: 1100 }, deviceScaleFactor: 1 })
const desktopErrors = await openQaPage(desktop)
await desktop.screenshot({ path: path.join(outDir, 'latest-desktop-full.png'), fullPage: true })

const samples = await desktop.locator('.poster-visual-qa-card').evaluateAll((cards) => cards.map((card) => card.dataset.sample))
for (const sample of samples) {
  const card = desktop.locator(`[data-sample="${sample}"]`)
  await card.screenshot({ path: path.join(outDir, `latest-${sample}.png`) })
}

const metrics = await desktop.locator('.poster-visual-qa-card').evaluateAll((cards) => cards.map((card) => {
  const sample = card.dataset.sample
  const poster = card.querySelector('.poster-card')
  const content = card.querySelector('.poster-content-box')
  const price = card.querySelector('.poster-price-box')
  const description = card.querySelector('.poster-field-description')
  const subdescription = card.querySelector('.poster-field-subdescription')
  const unit = card.querySelector('.poster-field-unit')
  const priceText = card.querySelector('.poster-field-price')

  const relative = (element) => {
    if (!element || !poster) return null
    const root = poster.getBoundingClientRect()
    const box = element.getBoundingClientRect()
    return {
      x: Number((((box.left - root.left) / root.width) * 100).toFixed(2)),
      y: Number((((box.top - root.top) / root.height) * 100).toFixed(2)),
      width: Number(((box.width / root.width) * 100).toFixed(2)),
      height: Number(((box.height / root.height) * 100).toFixed(2)),
      fontPx: Number.parseFloat(getComputedStyle(element).fontSize || '0'),
    }
  }

  return {
    sample,
    contentBox: relative(content),
    priceBox: relative(price),
    description: relative(description),
    subdescription: relative(subdescription),
    unit: relative(unit),
    price: relative(priceText),
    overflow: [content, price].some((element) => element && (
      element.scrollWidth > element.clientWidth + 1 ||
      element.scrollHeight > element.clientHeight + 1
    )),
  }
}))

const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 })
const mobileErrors = await openQaPage(mobile)
await mobile.screenshot({ path: path.join(outDir, 'latest-mobile-full.png'), fullPage: true })

await fs.writeFile(
  path.join(outDir, 'visual-state.json'),
  JSON.stringify({
    generatedAt: new Date().toISOString(),
    commit: process.env.GITHUB_SHA || null,
    desktopErrors,
    mobileErrors,
    samples,
    metrics,
  }, null, 2),
)

// Etiquetas usa o mesmo fluxo de entrada e revisão, com dados fictícios e sem autenticação apenas no build QA.
for (const [device, viewport] of [['desktop', { width: 1366, height: 768 }], ['mobile', { width: 390, height: 844 }]]) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(baseUrl + '/#/visual-qa/etiquetas', { waitUntil: 'networkidle' })
  await page.locator('.page-etiquetas textarea').waitFor()
  // Teste de busca em sequência com respostas fictícias, sem depender da loja.
  await page.route('**/api/buscar?**', async route => {
    const code = new URL(route.request().url()).searchParams.get('q')
    const produtos = [
      { codigo: Number(code), nome: 'Produto QA ' + code + ' granel kg', precoFinal: 39.9, unidade: 'KG' },
      { codigo: 9999, nome: 'Pacote 5 kg', precoFinal: 9.9, unidade: 'UN' },
    ]
    await route.fulfill({ json: { produtos }, headers: { 'access-control-allow-origin': '*' } })
  })
  const search = page.getByRole('combobox', { name: 'Buscar produto' })
  const textarea = page.locator('.page-etiquetas textarea')
  await search.fill('2501')
  await page.getByRole('option').first().waitFor()
  if (await page.getByRole('option').count() !== 1) throw new Error('Filtro KG incorreto')
  await search.press('Enter')
  if (await search.inputValue() !== '' || !(await search.evaluate(el => document.activeElement === el))) throw new Error('Busca perdeu foco após Enter')
  await page.keyboard.type('2502')
  await page.getByRole('option').first().waitFor()
  await page.keyboard.press('Enter')
  if (!(await search.evaluate(el => document.activeElement === el)) || !(await textarea.inputValue()).includes('2501') || !(await textarea.inputValue()).includes('2502')) throw new Error('Busca consecutiva falhou')
  await page.keyboard.type('2503')
  await page.getByRole('option').first().waitFor()
  await page.getByRole('option').first().locator('button').click()
  if (!(await search.evaluate(el => document.activeElement === el)) || !(await textarea.inputValue()).includes('2503')) throw new Error('Busca perdeu foco após clique')

  // Ultrapassa o ponto relatado (15) usando apenas teclado e valida todas as folhas.
  for (let i = 4; i <= 30; i++) {
    await page.keyboard.type(String(2500 + i))
    await page.getByRole('option').first().waitFor()
    await page.keyboard.press('Enter')
    if (!(await search.evaluate(el => document.activeElement === el))) throw new Error('Foco perdido no produto ' + i)
  }
  if ((await textarea.inputValue()).trim().split(/\r?\n/).length !== 30) throw new Error('Entrada truncada antes de 30 produtos')
  await page.getByRole('button', { name: 'Gerar etiquetas' }).click()
  if (await page.locator('.etiquetas-edit-row').count() !== 30) throw new Error('Lista truncada')
  if (await page.locator('.etiquetas-print-root .etiqueta-sheet').count() !== 3) throw new Error('Paginação incorreta para 30 produtos')
  const printButton = page.getByRole('button', { name: 'Imprimir etiquetas' })
  const assertPrintVisible = async () => {
    const visible = await printButton.evaluate(el => {
      const r = el.getBoundingClientRect()
      return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth && !el.disabled && el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
    })
    if (!visible) throw new Error('Botão imprimir fora da tela ou obstruído: ' + device)
  }
  for (const index of [0, 14, 29]) {
    await page.locator('.etiquetas-edit-row').nth(index).evaluate(el => el.scrollIntoView({ block: 'center' }))
    await assertPrintVisible()
  }
  await page.screenshot({ path: path.join(outDir, 'latest-etiquetas-' + device + '-imprimir-fixo.png') })
  await page.evaluate(() => { window.__qaPrintCalls = 0; window.print = () => { window.__qaPrintCalls++ } })
  await printButton.click()
  if (await page.evaluate(() => window.__qaPrintCalls) !== 1) throw new Error('Botão fixo não chamou impressão')
  await page.getByRole('button', { name: 'Próxima folha' }).click()
  await page.getByRole('button', { name: 'Próxima folha' }).click()
  if (await page.locator('.etiquetas-paper-preview .etiqueta-card').count() !== 6) throw new Error('Última folha incorreta')
  await page.screenshot({ path: path.join(outDir, 'latest-etiquetas-' + device + '-30-produtos.png'), fullPage: true })
  // Repetir o mesmo código adiciona uma linha e uma etiqueta a cada seleção.
  await search.fill('2501')
  await page.getByRole('option').first().waitFor()
  await page.keyboard.press('Enter')
  await page.keyboard.type('2501')
  await page.getByRole('option').first().waitFor()
  await page.keyboard.press('Enter')
  if ((await textarea.inputValue()).trim().split(/\r?\n/).length !== 32) throw new Error('Código repetido não foi adicionado')
  await page.getByRole('button', { name: 'Atualizar pré-visualização' }).click()
  if (await page.locator('.etiquetas-edit-row').count() !== 32) throw new Error('Lista eliminou códigos repetidos')
  if (await page.locator('.etiquetas-print-root .etiqueta-card').count() !== 32) throw new Error('Impressão eliminou etiquetas repetidas')
  await page.getByRole('button', { name: 'Nova lista' }).click()
  await page.getByRole('button', { name: 'Mais ações para a lista de produtos' }).click()
  await page.screenshot({ path: path.join(outDir, 'latest-etiquetas-' + device + '-menu.png'), fullPage: true })
  await page.getByRole('menuitem', { name: /Usar exemplo/ }).click()
  if (await page.locator('.etiquetas-edit-row').count() !== 0) throw new Error('Exemplo gerou lista antes do clique')
  await page.screenshot({ path: path.join(outDir, 'latest-etiquetas-' + device + '-entrada.png'), fullPage: true })
  await page.getByRole('button', { name: 'Gerar etiquetas' }).click()
  if (await page.locator('.etiquetas-edit-row').count() !== 3) throw new Error('Lista de etiquetas incorreta')
  if (await page.locator('.etiquetas-paper-preview .etiqueta-card').count() !== 3) throw new Error('Prévia incorreta')
  const overflow = await page.locator('.page-etiquetas').evaluate(el => el.scrollWidth > el.clientWidth + 2)
  await page.screenshot({ path: path.join(outDir, 'latest-etiquetas-' + device + '-geradas.png'), fullPage: true })
  await page.locator('.etiquetas-paper-preview').screenshot({ path: path.join(outDir, 'latest-etiquetas-' + device + '-folha.png') })
  const sheet = page.locator('.etiquetas-paper-preview .etiqueta-sheet')
  const priceMetrics = await sheet.locator('.etiqueta-card').evaluateAll(cards => cards.map(card => {
    const price = card.querySelector('.etiqueta-price')
    const name = card.querySelector('.etiqueta-name')
    return { ratio: parseFloat(getComputedStyle(price).fontSize) / card.clientWidth, larger: parseFloat(getComputedStyle(price).fontSize) > parseFloat(getComputedStyle(name).fontSize), overflow: price.scrollWidth > card.clientWidth + 1 }
  }))
  if (priceMetrics.some(m => m.ratio < .10 || !m.larger || m.overflow)) throw new Error('Preço da etiqueta: ' + JSON.stringify(priceMetrics))
  const select = page.getByLabel('Tipo de corte')
  const rounded = page.getByLabel('Cantos arredondados')
  if (await select.inputValue() !== 'tesoura' || !(await rounded.isChecked())) throw new Error('Padrão de corte incorreto')
  if (await sheet.locator('.etiqueta-cut-guides rect').count() !== 3) throw new Error('Contornos da tesoura ausentes')
  await select.selectOption('guilhotina')
  await rounded.uncheck()
  if (await sheet.locator('.etiqueta-cut-guides line').count() !== 12) throw new Error('Marcas da guilhotina incorretas')
  const gap = await sheet.evaluate(el => parseFloat(getComputedStyle(el).columnGap))
  if (gap !== 0 || await sheet.getAttribute('data-rounded') !== 'false') throw new Error('Geometria da guilhotina incorreta')
  await page.locator('.etiquetas-paper-preview').screenshot({ path: path.join(outDir, 'latest-etiquetas-' + device + '-guilhotina.png') })
  await select.selectOption('nenhum')
  if (await sheet.locator('.etiqueta-cut-guides').count()) throw new Error('Guias indevidas no modo sem corte')
  await page.locator('.etiquetas-paper-preview').screenshot({ path: path.join(outDir, 'latest-etiquetas-' + device + '-sem-guias.png') })
  await select.selectOption('tesoura')
  await rounded.check()
  await page.emulateMedia({ media: 'print' })
  if (await page.locator('.etiquetas-print-dock').isVisible()) throw new Error('Barra de impressão apareceu no papel')
  const printSheet = page.locator('.etiquetas-print-root .etiqueta-sheet').first()
  const dimensions = await printSheet.locator('.etiqueta-card').first().evaluate(el => { const r = el.getBoundingClientRect(); return [r.width, r.height] })
  if (Math.abs(dimensions[0] - 90 * 96 / 25.4) > 1 || Math.abs(dimensions[1] - 40 * 96 / 25.4) > 1) throw new Error('Dimensões de impressão incorretas: ' + dimensions)
  if (await printSheet.locator('.etiqueta-cut-guides rect').count() !== 3) throw new Error('Guias ausentes na impressão')
  if (errors.length || overflow) throw new Error('Etiquetas ' + device + ': ' + JSON.stringify({ errors, overflow }))
  await page.close()
}
// Padaria: verifica logo original, ícones, conversão para 100 g, unidade e impressão.
for (const [device, viewport] of [['desktop', { width: 1366, height: 768 }], ['mobile', { width: 390, height: 844 }]]) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(baseUrl + '/#/visual-qa/etiquetas', { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: 'Padaria e Confeitaria' }).click()
  // Reproduz a situação relatada: um produto similar em promoção não pode
  // substituir o código solicitado; KG pode estar no meio do nome.
  let includeCorrect = false
  await page.route('**/api/buscar?**', async route => {
    const wrong = { codigo: 704, nome: 'Salgado Quibe Frito KG', precoFinal: 25.9, precoPromocional: 25.9 }
    const correct = { codigo: 3890, nome: 'SALG QUIBE KG FRITO', precoFinal: 31.9 }
    await route.fulfill({ json: { produtos: includeCorrect ? [wrong, correct] : [wrong] }, headers: { 'access-control-allow-origin': '*' } })
  })
  const bakerySearch = page.getByRole('combobox', {name: 'Buscar produto'})
  const bakerySource = page.locator('.page-etiquetas textarea')
  await bakerySearch.fill('3890')
  await page.getByText('Código interno 3890 não encontrado', {exact: false}).waitFor()
  await bakerySearch.press('Enter')
  if (await bakerySource.inputValue()) throw new Error('Código semelhante foi inserido incorretamente')
  includeCorrect = true
  await bakerySearch.fill('')
  await bakerySearch.fill('3890')
  await page.getByRole('option').filter({hasText:'3890'}).waitFor()
  if (await page.getByRole('option').count() !== 1) throw new Error('Busca não filtrou código exato')
  await bakerySearch.press('Enter')
  if (!(await bakerySource.inputValue()).startsWith('3890 |') || !(await bakerySearch.evaluate(el => document.activeElement === el))) throw new Error('Código 3890 ou foco incorreto')

  await page.locator('.page-etiquetas textarea').fill('500 | PÃO FRANCÊS KG | 10,90\n1290 | ROSCA CREME KG | 35,90\n999001 | SONHO DE CREME UN | 3,99\n999002 | BOLO DE CHOCOLATE KG | 36,90')
  await page.getByRole('button', { name: 'Gerar etiquetas' }).click()
  const cards = page.locator('.etiquetas-paper-preview .etiqueta-padaria')
  if (await cards.count() !== 4) throw new Error('Etiquetas padaria ausentes')
  const actual = await cards.evaluateAll(elements => elements.map(el => [el.dataset.category, el.querySelector('.padaria-price').textContent, el.querySelector('.padaria-footer span:last-child').textContent]))
  if (JSON.stringify(actual) !== JSON.stringify([['pao','R$ 1,09','A CADA 100G'],['massa','R$ 3,59','A CADA 100G'],['doce','R$ 3,99','UNIDADE'],['bolo','R$ 3,69','A CADA 100G']])) throw new Error('Categorias ou preços incorretos: ' + JSON.stringify(actual))
  await page.waitForFunction(() => [...document.querySelectorAll('.etiquetas-paper-preview .padaria-brand img')].every(img => img.complete && img.naturalWidth > 0))
  await page.locator('.etiquetas-paper-preview').screenshot({ path: path.join(outDir, 'latest-padaria-' + device + '-folha.png') })
  await page.screenshot({ path: path.join(outDir, 'latest-padaria-' + device + '-tela.png'), fullPage: true })
  await page.emulateMedia({ media: 'print' })
  const printed = page.locator('.etiquetas-print-root .etiqueta-padaria')
  if (await printed.count() !== 4) throw new Error('Impressão padaria incompleta')
  if (await printed.first().locator('.padaria-price').textContent() !== 'R$ 1,09' || await printed.first().locator('.padaria-footer span:last-child').textContent() !== 'A CADA 100G') throw new Error('Conversão ausente na impressão')
  const background = await printed.first().evaluate(el => getComputedStyle(el).backgroundColor)
  if (background !== 'rgb(255, 245, 226)') throw new Error('Fundo da padaria incorreto na impressão: ' + background)
  if (errors.length) throw new Error('Padaria: ' + errors.join('; '))
  await page.close()
}
await browser.close()

// O SRA3 deve renderizar tipografia fisicamente maior que o A3,
 // sem deslocar textos para fora das áreas da placa.
const a3Sample = metrics.find((item) => item.sample === 'cerveja-a3')
const sra3Sample = metrics.find((item) => item.sample === 'cerveja-sra3')
const largePaperMetrics = {
  a3DescriptionFontPx: a3Sample?.description?.fontPx ?? null,
  sra3DescriptionFontPx: sra3Sample?.description?.fontPx ?? null,
  a3PriceFontPx: a3Sample?.price?.fontPx ?? null,
  sra3PriceFontPx: sra3Sample?.price?.fontPx ?? null,
}
const largePaperRegression = !a3Sample || !sra3Sample ||
  !Number.isFinite(largePaperMetrics.a3DescriptionFontPx) ||
  !Number.isFinite(largePaperMetrics.sra3DescriptionFontPx) ||
  !Number.isFinite(largePaperMetrics.a3PriceFontPx) ||
  !Number.isFinite(largePaperMetrics.sra3PriceFontPx) ||
  // A descrição pode atingir primeiro o limite de largura; 2,5% é o mínimo realista
  // com CERVEJA/HEINEKEN/LONG NECK/300ML, enquanto o preço precisa crescer >= 10%.
  largePaperMetrics.sra3DescriptionFontPx <= largePaperMetrics.a3DescriptionFontPx * 1.025 ||
  largePaperMetrics.sra3PriceFontPx <= largePaperMetrics.a3PriceFontPx * 1.10

const overflow = metrics.filter((item) => item.overflow)
if (desktopErrors.length || mobileErrors.length || largePaperRegression) {
  console.error(JSON.stringify({ desktopErrors, mobileErrors, overflow, largePaperRegression, largePaperMetrics }, null, 2))
  process.exit(1)
}

console.log(JSON.stringify({
  samples: samples.length,
  screenshots: samples.length + 2,
  overflowWarnings: overflow.map((item) => item.sample),
  largePaperMetrics,
  metrics,
}, null, 2))
