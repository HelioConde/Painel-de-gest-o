// Geometria em milímetros, relativa à área útil A4 (190 × 277 mm).
export const CUT_STORAGE_KEY = 'primor-etiquetas-corte-v1'
export const DEFAULT_CUT = Object.freeze({ mode: 'tesoura', rounded: true })
export const CUT_MODES = ['tesoura', 'guilhotina', 'nenhum']
export const CUT_AREA = { width: 190, height: 269 }

export function readCutSettings(storage) {
  try {
    const value = JSON.parse(storage.getItem(CUT_STORAGE_KEY))
    return {
      mode: CUT_MODES.includes(value?.mode) ? value.mode : DEFAULT_CUT.mode,
      rounded: typeof value?.rounded === 'boolean' ? value.rounded : DEFAULT_CUT.rounded,
    }
  } catch { return { ...DEFAULT_CUT } }
}

export function cutGeometry(count, mode = 'tesoura') {
  const quantity = Math.min(12, Math.max(0, Math.floor(Number(count) || 0)))
  const shared = mode === 'guilhotina'
  const gap = shared ? 0 : 4
  const left = shared ? 5 : 3
  const top = 5
  const slots = Array.from({ length: quantity }, (_, i) => ({
    x: left + (i % 2) * (90 + gap),
    y: top + Math.floor(i / 2) * (40 + gap),
    width: 90, height: 40,
  }))
  const marks = []
  if (shared && quantity) {
    const columns = Math.min(2, quantity)
    const right = left + columns * 90
    const bottom = top + Math.ceil(quantity / 2) * 40
    // Marcas fora da área das etiquetas: nenhum traço cruza o texto.
    for (let i = 0; i <= columns; i++) {
      const x = left + i * 90
      marks.push([x, 1, x, top - 1], [x, bottom + 1, x, bottom + 4])
    }
    for (let i = 0; i <= Math.ceil(quantity / 2); i++) {
      const y = top + i * 40
      marks.push([left - 4, y, left - 1, y], [right + 1, y, right + 4, y])
    }
  }
  return { slots, marks, gap, left, top }
}
