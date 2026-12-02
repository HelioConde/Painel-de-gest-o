# Venda em Tempo Real — Design

Data: 2026-12-02 · Projeto: Painel de Gestão (`C:\Painel de gestão`)

## Intenção e porquê
Dar ao Hélio e à gerência uma tela que mostra o **faturamento do dia em andamento, por loja**, comparado com o **mesmo dia da semana do ano passado** — espelhando o "Flash de PDV → Flash por Loja" do SUPERUS, só que dentro do Painel (GitHub Pages), acrescentando a comparação anual e o detalhe por setor sob demanda. O objetivo é acompanhar a venda subir ao longo do dia e ver, loja a loja, se está acima ou abaixo do ano passado.

## Metas
- Faturamento de hoje por loja, atualizando ao longo do dia (limite de atualização: 60s).
- Comparação com o mesmo dia da semana do ano passado (−364 dias), usando o **dia inteiro** do ano passado.
- Setores **escondidos**; abrem ao clicar na loja (accordion), com o mesmo comparativo.
- Consistência total com a Venda Diária e com o Flash (mesma base: `produtos_movimento`).
- Posição no menu: logo **depois de Eventos**.

## Não-metas
- Comparar "até o mesmo horário" do ano passado (opção B) — descartado.
- Tempo real por cupom/segundo — a granularidade é a do upload das lojas (minutos).
- Métricas fiscais, por finalizadora ou por operador (o Flash tem; aqui não).
- Cupons e ticket médio por loja — ficam para uma v2; a **v1 mostra só faturamento**.

## Anti-metas (seria fracasso mesmo "funcionando")
- Número que não bate com o Flash/Venda Diária.
- Travar ou poluir a sincronização diária das 5h ou o Consultor de Vendas.
- Quebrar cedo no dia, quando as lojas ainda não venderam (dado parcial) — tem que exibir o parcial sem erro.

## Restrições
- GitHub Pages é HTTPS e não fala com o Oracle → fluxo **Oracle → sync no PC → Supabase → frontend**.
- O PC do programa fica **24h ligado** (confirmado) → pode rodar sync frequente.
- `produtos_movimento` fica **vivo durante o dia** e bate exato com o Flash (coluna `valortotal`, filtro `flag='V'`). Verificado em 02/12 07:11: loja 212 = 300,72 e loja 033 = 361,86, idêntico ao Flash.
- `produtos_movimento.data` tem grão de **dia** (00:00:00), sem hora → por isso a comparação é dia × dia, não intradiária.

## Abordagens consideradas
1. **(Escolhida) Reusar a engrenagem da Venda Diária sobre `produtos_movimento`.** O coletor `src/oracle/report_hierarchy.py` já monta loja→setor→grupo→subgrupo a partir dessa tabela. Aponto o "atual" para **hoje** (dia corrente) e o "anterior" para a mesma quarta do ano passado (**dia inteiro**). Ganha consistência exata com Flash/Diária e reaproveita coletor, hierarquia e o frontend de snapshot.
2. (Descartada) Tabela de cupom `socin_capa_cupom`. Tem hora (permitiria intradiário), mas **não bate exato** com o número oficial, e como a comparação é com o dia inteiro do ano passado, a hora não agrega. Mais código, menos consistência.
3. (Descartada) Pipeline novo do zero. Desperdício — a hierarquia já existe.

## Como fica (decidido)

### Backend
- **Período "dia corrente":** `current = hoje 00:00 → agora`; `previous = hoje − 364 dias`, dia inteiro (reusa a convenção −364 da Diária). Ex.: 02/12/2026 (quarta) → 03/12/2025 (quarta).
- **Coletor:** reaproveita `collect_period_parsed` para montar a hierarquia de hoje e a do ano passado.
- **Quality gate relaxado:** ao contrário da Diária (que exige 6 lojas e 17 setores), o tempo real precisa **tolerar dado parcial** — lojas ainda fechadas, setores sem venda. O snapshot de tempo real **não** aplica o gate estrito; grava o que houver, registrando quantas lojas/setores já têm movimento.
- **Gravação:** uma linha dedicada em `superus_period_snapshots` (`snapshot_type='REALTIME'`, slug `tempo-real`), sempre **sobrescrita**, reusando a estrutura `details` (rede→lojas→setores→grupos→subgrupos) que o frontend já lê.
- **Comando novo:** `python main.py --sync-realtime`.
- **Agendamento:** nova tarefa no Windows que roda `--sync-realtime` a cada ~60s, janela **06:00–23:59** (fora disso não há venda nova). Aditivo: não derruba o job das 5h nem o Consultor.

### Frontend
- Nova página **`/tempo-real`**, permissão nova `vendaTempoReal` (perfis admin + gerência, como o Consultor), item no menu **logo depois de Eventos**.
- Lê o snapshot `tempo-real` do Supabase; **polling a cada 60s** (e ao focar a aba).
- **Lista de lojas:** faturamento de hoje × ano passado (dia inteiro), diferença e % atingido. Cabeçalho tipo "quarta 02/12 × quarta 03/12/2025 · atualizado às HH:MM".
- **Setores escondidos**; clicar na loja expande (accordion) mostrando os setores com o mesmo comparativo.
- **Início do dia** (lojas sem venda): mostrar "aguardando movimento" por loja, sem quebrar.
- Reaproveita componentes de snapshot existentes onde fizer sentido.

## O que fica a cargo do builder
- Nome/ícone exatos da rota e permissão no menu.
- Reusar `StoreTableCarousel`/`HierarchyExplorer` ou fazer uma lista própria mais enxuta para o accordion.
- Mecanismo exato do agendamento (nova tarefa do Task Scheduler × estender `run-daily-sync.ps1` com laço) — recomendação: **tarefa separada, a cada 1 min, 06–24h**.
- Selo de "última atualização" na tela.
- (v2, fora do escopo agora) cupons e ticket médio por loja (`produtos_movimento` tem `CUPOM`).
