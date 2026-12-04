// Loja escolhida para as placas: fica guardada no navegador do aparelho. Escolhida
// na 1ª vez que abre a Cartazes; depois só muda nas Configurações da placa.
export const CARTAZ_LOJA_KEY = 'primor.cartazes.loja'

const storagePadrao = () => (typeof globalThis !== 'undefined' ? globalThis.localStorage : null)

export function getLojaSalva(storage = storagePadrao()) {
  try {
    const bruto = storage?.getItem(CARTAZ_LOJA_KEY)
    if (!bruto) return null
    const loja = JSON.parse(bruto)
    return Number.isFinite(Number(loja?.codigo)) ? { codigo: Number(loja.codigo), nome: String(loja.nome || '') } : null
  } catch {
    return null
  }
}

export function salvarLoja(loja, storage = storagePadrao()) {
  if (!Number.isFinite(Number(loja?.codigo))) return
  try {
    storage?.setItem(CARTAZ_LOJA_KEY, JSON.stringify({ codigo: Number(loja.codigo), nome: String(loja.nome || '') }))
  } catch {
    // navegador sem storage (modo privado etc.) — a busca ainda funciona sem lembrar a loja.
  }
}
