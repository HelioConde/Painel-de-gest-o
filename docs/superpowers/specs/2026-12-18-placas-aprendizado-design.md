# Placas que aprendem — Documento de Design

**Data:** 2026-12-18
**Autor:** Hélio Conde + Claude
**Área:** Painel de Gestão · frontend · Cartaz Rápido (Cartazes)

---

## 1. Intenção e porquê

Hoje, quando o operador cola uma lista de produtos em texto livre no Cartaz Rápido,
o parser (`frontend/src/poster-engine/parseProduct.js`) adivinha como quebrar cada
linha em **Descrição / Subdescrição / Complemento / Gramatura / Venda**. Medido contra
um gabarito real de 171 produtos, **só 41% das placas saem 100% certas**. O operador
corrige manualmente campo a campo antes de imprimir, toda vez, nos mesmos produtos.

A intenção: o sistema deve **aprender com as correções do operador** e, com o tempo,
acertar sozinho — "de acordo com o que a pessoa imprime".

### Diagnóstico (onde erra, com o gabarito de 171 linhas)

| Campo | Acerto hoje | Causa principal |
|---|---|---|
| Venda | 99% | ok |
| Gramatura | 96% | "Unidade" e faixas ("520 g / 530 g") não reconhecidas |
| Descrição | 57% | descrição composta cortada na 1ª palavra (AÇÚCAR **MASCAVO**, BARRA **DE CEREAL**) |
| Complemento | 49% | cascata do erro de subdescrição |
| Subdescrição | 42% | marca não reconhecida (LINEA, DUCOCO, NATURAL LIFE) → pega palavra errada |

O gargalo é o parser não "saber" (a) quais tipos de produto têm nome composto e
(b) quais palavras são marca. São justamente as duas coisas que a correção do operador
ensina — e que **generalizam** (ensinar que "Linea" é marca conserta adoçante,
gelatina e wafer de uma vez).

## 2. Metas / não-metas / anti-metas

**Metas**
- Subir o acerto de placa 100%-certa de ~41% para perto de 100% nos produtos já vistos,
  e melhorar sensivelmente nos inéditos via generalização.
- Aprender automaticamente a cada impressão, sem passo extra para o operador.
- Correções de uma loja beneficiarem todas as lojas.
- Tudo rastreável/reversível (versionado ou auditável).

**Não-metas**
- Não trocar o layout/visual da placa, nem o fluxo de impressão.
- Não mexer na busca do catálogo (ProductSearchBox) nesta etapa.
- Não reescrever o parser do zero — ele vira **orientado a dados**, não substituído.

**Anti-metas (seria falha mesmo "funcionando")**
- Uma generalização agressiva que conserta um produto e **quebra outro** que já saía certo.
- Qualquer escrita em produção sem aval do Hélio.
- Aprender rascunho (correção no meio do caminho que o operador ia desfazer).

## 3. Restrições

- Oracle é somente leitura.
- Escrita em produção no Supabase exige aval explícito do Hélio (o guard bloqueia sozinho).
- Site das placas é estático (GitHub Pages): **o navegador não dá commit no GitHub** —
  logo o GitHub serve de *leitura* (bundle no build), não de alvo de escrita ao vivo.
- Frontend já tem cliente Supabase (`src/supabaseClient.js`) e usuários autenticados
  (`AuthProvider`) — escrita ao vivo do navegador é viável sob RLS para o papel autenticado.
- Não commitar dados comerciais; o dicionário aprendido é metadado de formatação, não venda.

## 4. Abordagens consideradas

**A) Só memória exata por produto.** Guarda o layout final de cada produto impresso e
repete igual. 100% seguro, nunca erra o visto — mas não ajuda produto novo até corrigir.
*Rejeitada como solução única:* não generaliza; o maior ganho do diagnóstico (marcas/tipos
repetidos) ficaria de fora.

**B) Só dicionários que aprendem (tipos + marcas).** Generaliza bem, mas um produto
"exceção" pode voltar a sair torto e não há rede de segurança.
*Rejeitada como solução única:* sem trava para casos irredutíveis.

**C) Dicionários que aprendem + memória exata (ESCOLHIDA).** Os dicionários dão o salto
por generalização; a memória exata trava os casos que não seguem regra. Combina o ganho
de B com a segurança de A.

### Decisão de armazenamento (Hélio)

- **Dicionários que aprendem (tipos + marcas) → Supabase.** Escrita ao vivo no clique de
  imprimir; compartilhada entre lojas na hora.
- **Memória exata por produto → GitHub (JSON no repositório).** Versionada, "verdade
  curada", entra no build, atualizada por PR (com aval).

## 5. Arquitetura — três camadas consultadas na interpretação

Na hora de interpretar uma linha, em ordem de prioridade:

1. **Memória exata** (`frontend/src/data/placas-memoria.json`, no repo/GitHub):
   layout completo por produto conhecido. Se bater, usa igual. Semeada do gabarito;
   cresce por PR.
2. **Dicionários aprendidos** (Supabase, tabela nova): conjuntos `tipos` (descrições
   compostas) e `marcas`. Carregados na memória ao abrir a tela; consultados de forma
   síncrona na interpretação.
3. **Parser base** (atual `parseProduct.js` + semente embutida): a heurística posicional
   de hoje, como fallback.

A gramatura e o preço (já ~97%) ganham só ajustes pontuais: reconhecer `UNIDADE` como
unidade e aceitar faixa (`520 g / 530 g`, preço `5,99 a 39,90`).

### Aprendizado ao imprimir (escrita)

Em `printPosters` / `printCurrentSheet` (CartazesPage), **após** o operador confirmar a
impressão: para cada produto, comparar os campos finais (editados) com o que o parser
base teria produzido a partir da **linha original**. Da diferença, derivar:
- se a Descrição final tem mais palavras que a base → candidato a **tipo composto**;
- se a Subdescrição final é uma marca que a base não pegou → candidato a **marca**;
- o layout final completo → candidato a **memória exata** (vai para a fila de PR, não
  escreve no GitHub ao vivo).

Candidatos de tipo/marca sobem para o Supabase (upsert, com contador de confirmações).
Correção só é registrada na impressão (não a cada tecla), honrando "o que a pessoa imprime".

> **Mudança necessária no estado:** hoje `productData` não guarda a linha original colada.
> O parser passará a anexar `rawLine` a cada produto, para o aprendizado comparar base × final.

## 6. Modelo de dados

### Supabase — tabela `placas_dicionario`
| coluna | tipo | nota |
|---|---|---|
| id | uuid pk | |
| categoria | text | `tipo` \| `marca` |
| chave | text | termo normalizado (maiúsculas, sem acento) — índice único com categoria |
| exibicao | text | como renderizar (com acento) |
| confirmacoes | int | nº de impressões que confirmaram |
| loja | text null | quem aprendeu (auditoria); null = global |
| atualizado_em | timestamptz | |

RLS: leitura para autenticado; upsert para autenticado. Migração + seed = escrita de
produção → **pausa para aval do Hélio** antes de aplicar.

### GitHub — `frontend/src/data/placas-memoria.json`
Mapa `chaveProduto → { description, subdescription, complement, unit }`. `chaveProduto` =
código/EAN quando veio da busca, senão nome normalizado. Semeado com as 171 linhas do
gabarito. Atualizado por PR.

## 7. Semente (ganho no dia 1)

Do gabarito de 171 linhas:
- **Memória exata (GitHub):** as 171 entradas → esses produtos saem perfeitos imediatamente.
- **Dicionários (Supabase):** tipos e marcas derivados → generaliza para inéditos que
  compartilham tipo/marca.

Opcional (design posterior): semear `marcas` também do catálogo real da loja, se o cadastro
tiver campo de marca/fabricante — a confirmar.

## 8. O que fica para o builder

- Tornar `parseProduct.js` orientado a dados (injeção de tipos/marcas + memória exata),
  preservando a heurística atual como fallback — tudo sob TDD, usando o gabarito como
  conjunto de teste (harness já existe em scratchpad).
- Ajustes de gramatura/preço (UNIDADE, faixas).
- Camada de acesso ao Supabase (carregar na montagem, upsert na impressão).
- Arquivo de memória + loader (bundle).
- Gancho de aprendizado em `printPosters`.
- Migração + RLS + seed do Supabase — **aplicar só com aval do Hélio**.

## 9. Pergunta aberta

Além do gabarito (que já é um "ajuste" enorme), há **regras manuais específicas** que você
quer embutir de cara (ex.: abreviações, um tipo/marca que você sabe que sempre erra)? Se
sim, me manda a lista; sai como semente adicional.
