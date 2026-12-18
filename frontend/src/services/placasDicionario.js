// Acesso ao dicionário aprendido das placas (Supabase). Tolerante a falha:
// se o banco estiver indisponível, a interpretação segue com memória + heurística.

async function obterCliente() {
  try {
    const mod = await import('../supabaseClient.js')
    return mod.supabase || null
  } catch {
    return null
  }
}

// Lê a tabela placas_dicionario e devolve as chaves por categoria.
// Em qualquer erro (offline, tabela ausente), resolve { tipos: [], marcas: [] }.
export async function carregarDicionario(client) {
  const db = client || (await obterCliente())
  if (!db) return { tipos: [], marcas: [] }
  try {
    const { data, error } = await db.from('placas_dicionario').select('categoria,chave,exibicao')
    if (error) throw error
    const tipos = []
    const marcas = []
    for (const row of data || []) {
      if (row.categoria === 'tipo') tipos.push(row.chave)
      else if (row.categoria === 'marca') marcas.push(row.chave)
    }
    return { tipos, marcas }
  } catch {
    return { tipos: [], marcas: [] }
  }
}

// Sobe os tipos/marcas corrigidos (upsert + incremento via RPC placas_aprender).
// Nunca lança: a impressão não pode quebrar por causa do aprendizado.
export async function registrarCorrecoes(correcoes, loja, client) {
  const db = client || (await obterCliente())
  if (!db || !correcoes) return
  try {
    const termos = [
      ...(correcoes.tipos || []).map((t) => ['tipo', t]),
      ...(correcoes.marcas || []).map((m) => ['marca', m]),
    ]
    for (const [categoria, termo] of termos) {
      await db.rpc('placas_aprender', {
        p_categoria: categoria,
        p_chave: termo.chave,
        p_exibicao: termo.exibicao,
        p_loja: loja || null,
      })
    }
  } catch {
    /* silencioso de propósito */
  }
}
