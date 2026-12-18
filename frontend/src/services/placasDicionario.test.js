import assert from 'node:assert/strict'
import test from 'node:test'
import { carregarDicionario } from './placasDicionario.js'

test('carregarDicionario resolve vazio quando o Supabase falha', async () => {
  const fakeClient = { from: () => ({ select: () => Promise.reject(new Error('offline')) }) }
  const d = await carregarDicionario(fakeClient)
  assert.deepEqual(d, { tipos: [], marcas: [] })
})

test('carregarDicionario separa tipos e marcas das linhas', async () => {
  const fakeClient = {
    from: () => ({
      select: () => Promise.resolve({
        data: [
          { categoria: 'tipo', chave: 'ACUCAR MASCAVO', exibicao: 'AÇÚCAR MASCAVO' },
          { categoria: 'marca', chave: 'NATURAL LIFE', exibicao: 'NATURAL LIFE' },
        ],
        error: null,
      }),
    }),
  }
  const d = await carregarDicionario(fakeClient)
  assert.deepEqual(d, { tipos: ['ACUCAR MASCAVO'], marcas: ['NATURAL LIFE'] })
})
