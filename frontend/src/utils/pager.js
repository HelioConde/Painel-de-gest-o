// Conta da paginação (pura, testada em tests/pager.test.mjs).
// Página é 0-based e sempre presa ao intervalo válido.
export function pageWindow(total, size, page) {
  const pageCount = Math.max(1, Math.ceil(total / size))
  const current = Math.min(Math.max(0, page), pageCount - 1)
  const start = current * size
  return { page: current, pageCount, start, end: Math.min(start + size, total) }
}
