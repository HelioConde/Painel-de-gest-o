// No celular as tabelas .manager-table viram cartões (CSS em management-intelligence.css):
// cada célula precisa saber o nome da sua coluna. Copia o texto do <thead> para data-label.
const SELECTOR = 'table.manager-table'

export function labelTable(table) {
  const heads = [...(table.tHead?.rows[0]?.cells || [])].map((cell) => cell.textContent.trim())
  if (!heads.length) return
  for (const body of table.tBodies) {
    for (const row of body.rows) {
      let col = 0
      for (const cell of row.cells) {
        const label = cell.colSpan === 1 ? heads[col] : ''
        if (label && cell.dataset.label !== label) cell.dataset.label = label
        col += cell.colSpan
      }
    }
  }
}

export function watchTableLabels(root) {
  const run = () => root.querySelectorAll(SELECTOR).forEach(labelTable)
  run()
  let frame = 0
  const observer = new MutationObserver(() => {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(run)
  })
  observer.observe(root, { childList: true, subtree: true })
  return () => { observer.disconnect(); cancelAnimationFrame(frame) }
}
