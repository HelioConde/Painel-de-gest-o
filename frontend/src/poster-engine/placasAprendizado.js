import { getPlacasDicionario, parseProductLine, setPlacasDicionario } from './parseProduct.js'
import { chaveProduto, normalizarChave } from './placasMemoria.js'

const up = (value) => String(value || '').toLocaleUpperCase('pt-BR').replace(/\s+/g, ' ').trim()

// Deriva o que ensinar comparando o parse "burro" (sem dicionário e sem memória)
// contra os campos finais que o operador deixou antes de imprimir.
export function derivarCorrecoes(rawLine, finalFields) {
  // Base = heurística pura: desliga a memória e o dicionário, depois restaura.
  // try/finally garante a restauração mesmo se o parse lançar (não deixa o
  // dicionário desligado pelo resto da sessão).
  const fonte = getPlacasDicionario()
  let base
  setPlacasDicionario(null)
  try {
    base = parseProductLine(rawLine, 0, { ignorarMemoria: true })
  } finally {
    setPlacasDicionario(fonte)
  }

  const descFinal = up(finalFields.description)
  const subFinal = up(finalFields.subdescription)

  const tipos = []
  if (descFinal.includes(' ') && descFinal !== up(base.description)) {
    tipos.push({ chave: normalizarChave(descFinal), exibicao: descFinal })
  }

  const marcas = []
  if (subFinal && subFinal !== up(base.subdescription)) {
    marcas.push({ chave: normalizarChave(subFinal), exibicao: subFinal })
  }

  return {
    tipos,
    marcas,
    memoria: {
      chave: chaveProduto(rawLine),
      layout: {
        description: descFinal,
        subdescription: subFinal,
        complement: up(finalFields.complement),
        unit: up(finalFields.unit),
      },
    },
  }
}
