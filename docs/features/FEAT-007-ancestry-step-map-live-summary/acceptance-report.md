# Acceptance Report: FEAT-007 — Etapa Ancestry, mapa de etapas e resumo vivo

> Veredito: Accepted · Data: 2026-11-12
> Padrão: technical-design.md §6 @ `7c0883e` · Fontes: srs.md, use-cases.md (UC-003), ui-design.md, design-manifest.json
> Estado auditado: `33330d9` (código de `7c0883e` mais as correções de teste abaixo)
> Re-verificação: Accepted · 2026-11-13 · DEF-001 e DEF-002 (ver a seção no fim)
> Re-verificação: Accepted · 2026-11-13 · DEF-003, DEF-004 e DEF-005, com o DEF-006 aberto (ver a seção no fim)
> Re-verificação: Accepted · 2026-11-14 · DEF-006 (ver a seção no fim)
> Re-verificação: Accepted · 2026-11-15 · DEF-011 e DEF-012 (ver a seção no fim)
> Re-verificação: Accepted · 2026-12-08 · DEF-016 e DEF-018, com o DEF-022 aberto (ver a seção no fim)
> Re-verificação: Accepted · 2026-12-09 · DEF-022 (ver a seção no fim)

## Veredito

Aceita. Os 13 critérios têm teste fiel, depois de corrigidos sete testes fracos (só arquivos de teste). Todas as suítes passaram nesta execução, e o UC-003 foi percorrido só com teclado no build, no desktop e a 390 e 320 px. Ficam três achados menores, sem bloqueio: dois vão para a FEAT-022 e a FEAT-003, e um é só registro.

## Tabela de auditoria

| AC | Codifica | Teste(s) | Auditoria | Observado |
| :- | :-- | :-- | :-- | :-- |
| AC-1 | FR-FLOW-004, 005; UC-001 5 | `evaluate.test` (FR-FLOW-004/005); `router.test` (FR-FLOW-005); `ancestry.spec` (FR-FLOW-004, 005) | fiel | verde |
| AC-2 | FR-STEP-001, FR-SRC-010, FR-CONT-009 | `core-view.test` (FR-STEP-001…); `ancestry.spec` (FR-STEP-001…) | fiel | verde |
| AC-3 | FR-STEP-002, FR-FLOW-014; UC-003 2–3 | `core-view.test` (FR-STEP-002, FR-FLOW-014); `ancestry.spec` (FR-STEP-002, FR-FLOW-014: selecting…) | fraco, corrigido | verde |
| AC-4 | FR-STEP-003, FR-DEC-011, FR-FLOW-010, 011; UC-003 4a | `evaluate.test` (FR-DEC-011, FR-FLOW-010); `ancestry.spec` (FR-STEP-001, FR-FLOW-012…) | fraco, corrigido | verde |
| AC-5 | FR-FLOW-001, 002, 006, 007, 008 | `evaluate.test` (FR-FLOW-002, 007); `ancestry.spec` | fiel | verde |
| AC-6 | FR-FLOW-009 | `evaluate.test` (FR-FLOW-010, contadores); `ancestry.spec` (FR-FLOW-004…) | fiel | verde |
| AC-7 | FR-FLOW-012, 013, FR-CALC-001 | `core-view.test`; `session.test` (FR-CALC-001: the saved document…); `schemas.test` (FR-CALC-001); `ancestry.spec` | fraco, corrigido | verde |
| AC-8 | FR-FLOW-003, 004, 007, D8; UC-003 4c | `session.test` (FR-FLOW-003 ×3); `evaluate.test` (FR-FLOW-007); `Builder.test` (FR-FLOW-003); `ancestry.spec` (FR-FLOW-003, D8) | fraco, corrigido | verde |
| AC-9 | FR-FLOW-018 | `ancestry.spec` e `skeleton.spec` nos projetos `mobile-*` | fiel | verde |
| AC-10 | FR-CONT-006, NFR-REL-001 | `session.test` (FR-CONT-006: renaming… after reopening); `core-view.test` (FR-CONT-006); `ancestry.spec` (recarregar) | fraco, corrigido | verde |
| AC-11 | FR-HELP-004, 005, NFR-USE-001 | `session.test` (open ×5); `Builder.test` (as 4 razões, 5 casos) | fraco, corrigido | verde |
| AC-12 | FR-CHAR-010 | `session.test` (FR-CHAR-010); `Builder.test` (FR-CHAR-010) | fraco, corrigido | verde |
| AC-13 | FR-CONT-003 (parcial), FR-CONT-004; ADR-004 §2 | `schemas.test` (FR-CONT-004 ×2, ADR-004 ×4); `core-pack.test`; `npm run packs:check` | fiel | verde |

Padrão conferido contra as fontes: todo FR do plano para a FEAT-007 tem critério; UC-003 1–5, 4a e 4c (recusa D8 até a FEAT-011) estão representados; 4b (Clockwork) é da FEAT-017. Nenhum critério estreita o FR que codifica.

## Testes corrigidos

- **AC-11** (`caf74fa`): só `storage-unavailable` era testado na tela. Agora cada razão (`storage-unavailable`, `not-found`, `unreadable`, `pack-load-failed` por pacote ausente e por id em dois livros) mostra o texto do ui-design, o título e o link de volta, nunca "Loading…", e nada é gravado.
- **AC-12** (`caf74fa`): o teste só via a chamada a `retrySave`. Agora confere que a falha não gravou nada e que "Try again" grava o documento com a escolha da tela.
- **AC-8** (`caf74fa`, `33330d9`): a recusa só era testada com pacote fictício, sem conferir gravação. Agora a tela confirma que o Size decidido continua e que nada foi gravado, e um E2E com o pacote real faz Human com Size decidido → Dwarf: confere o texto exato do aviso, a escolha, o Size e o resumo, antes e depois de recarregar.
- **AC-10** (`0849569`): o teste avaliava em memória um documento montado à mão. Agora a sessão grava a decisão e o personagem é reaberto com um pacote em que a entidade mudou de nome: escolha e subdecisão continuam vivas, com o nome novo.
- **AC-7** (`0849569`): `toMatchObject` aceitava valores derivados a mais. Agora o documento gravado é comparado inteiro.
- **AC-4** (`33330d9`): o E2E só via a contagem "3". Agora confere as três pendências e a etapa de cada uma.
- **AC-3** (`33330d9`): o E2E só via o nível 4 e uma linha da prévia. Agora confere todos os blocos do detalhe, as linhas da prévia, a pendência de idioma ou profissão do Human e que selecionar não grava nada.

Teste de mutação: aceitar `EngineError` como erro inesperado, gravar outro documento no retry e anular os dependentes deixam os testes corrigidos vermelhos.

## Execução independente

Do zero, com os comandos do AGENTS.md:

- `npm ci`, `typecheck`, `lint` (fronteiras), `packs:check` e `build`: verdes.
- `npm test`: 72 testes antes das correções e 78 depois, 16 arquivos, todos verdes.
- `npm run e2e`: 40/40 nos 5 projetos (8 testes × 5), sem retry, numa porta nova (`E2E_PORT`), então sem reaproveitar servidor. Na primeira rodada, o E2E novo do AC-8 falhou nos 5 projetos porque o teste clicava no input escondido sob o rótulo do segmento. Era erro do teste, não do código: corrigido para clicar no rótulo, como já se faz com os cartões.
- `npm run lighthouse`: asserções verdes (ver NFR-PERF-001).
- Migrações: não se aplicam (IndexedDB v1 sem mudança, §4).

## Verificação direta

- **UC-003 só com teclado** no build (`vite preview` com a base do Pages, Chromium), a 1280, 390 e 320 px: criar; setas na grade; Tab até "Choose Dwarf" e Enter (o foco vai ao título do detalhe); trocar para Human; Next com o Size em aberto; Back; Disclosure da composição com Enter; atalho de Open decisions, que põe o foco no Size; Size decidido com Espaço. No celular, o seletor abre com Enter e foco na etapa atual, Esc devolve o foco ao gatilho, o resumo abre com Enter, e não há rolagem horizontal a 320 px. Ordem de foco: cabeçalho → mapa → etapa no desktop; voltar → More → seletor → etapa no celular. Os controles do resumo (botões e links nativos) foram focados direto e acionados pelo teclado.
- **Telas contra o manifesto:** os estados `default`, `selected`, `chosen`, `size-open`, `size-decided`, `dependents-blocked`, `save-failed` e `error` (as 4 razões) renderizam, pelo percurso e pelos testes. `loading` dura pouco; o código o renderiza com esqueletos e texto oculto. No SCR-WEB-016, `collapsed`, `selector-open` e `summary-open` renderizam.
- **Contratos:** `Snapshot`, `DecideResult` e as razões do `open` conferem com a §3.2; `CharacterView` confere com a §3.3.
- **Propriedade intelectual:** as strings de `packs/` são só ids, nomes de entidade, `abbr`, enums e páginas. Em `src/`, as strings longas são texto do app ou nomes de teste. Nenhum texto descritivo dos livros.

**NFRs:**

| NFR | Medida (local, Windows, Chromium headless; indicativa) | Resultado |
| :-- | :-- | :-- |
| NFR-PERF-001 | LCP da Home, mediana de 3: 209 ms no desktop (limite 2,5 s) e 759 ms no celular com 4G simulado (limite 4 s). A Home não busca pacotes (`skeleton.spec`). | passa |
| NFR-ACC-001 | axe sem violação grave no construtor com escolha, nos 5 projetos E2E e no percurso (desktop, `selector-open`). Com `summary-open` no celular, o axe acusou contraste 3,64:1 nos rótulos, mas só no meio da animação de abertura: assentado (1,5 s) ou com `prefers-reduced-motion`, 0 violações. Teclado: ver percurso. A revisão manual WCAG completa das telas do MVP fica para antes da publicação. | passa |
| NFR-USE-001 / NFR-L10N-001 | Varredura do texto visível em todos os estados do percurso, nas 3 larguras: nenhum id, enum, `null`/`undefined` nem texto fora do inglês. Mensagens e rótulos conferem com o ui-design §Textos. | passa |
| NFR-REL-001 | O documento está no IndexedDB 7–11 ms depois da atualização da tela (10 decisões; limite 1 s). Fechando a aba 10 a 250 ms depois do clique: 9/9 mantidas. Fechando no mesmo instante (0 ms, por automação): 2/2 perdidas, porque a gravação ainda não tinha terminado. | passa (ver achado menor 3) |
| NFR-PERF-002 | Indicativo: a tela mostra a escolha 6–8 ms depois do "Choose" (p95 8,2 ms, 10 amostras). A medição formal é da FEAT-008 (design §6). | registrada, sem veredito |

## Achados

**Rework:** nenhum.

**Defeito de design:** nenhum.

**Menores:**

1. **`session.open` relança erro inesperado e deixa a tela em "Loading…"** (`src/app/session.ts`, `open`; `src/ui/useCharacterSession.ts`, `void session.open(id)`). Um erro que não é `PackLoadError` nem `EngineError` (por exemplo, um `TypeError` num bug do `evaluate`) vira rejeição não tratada. O `ErrorBoundary` não pega erro assíncrono, então o snapshot fica em `loading` para sempre. Confirmado por mutação: o Vitest reportou a rejeição não tratada, e o teste ficou esperando. Não fere a FEAT-007: a §3.2 define só as falhas esperadas, e todas viram razão. Mas fere a FR-HELP-005, que é da FEAT-022. **Para:** detailed-design da FEAT-022. O design deve levar o erro inesperado do `open` (e de comandos futuros) a um estado que o boundary ou a tela mostrem.
2. **Conferência de fórmulas entre livros** (`technical-design` §3.1, `scaffold-notes`). Hoje a carga confere as referências só dentro de cada livro; ciclos que só aparecem com livros combinados caem no `EngineError` → `pack-load-failed`. Sem efeito na FEAT-007, que só tem o core. Já registrada. **Para:** FEAT-003, que precisa fechá-la antes do segundo livro.
3. **Janela de menos de 10 ms entre a tela e a gravação** (D11). Fechar a aba antes de a gravação de ~9 ms terminar perde a decisão. Ninguém fecha uma aba nesse tempo, então a NFR-REL-001 passa. Só registro; nenhuma ação.

## RTM

Test ref acrescentado (`features/FEAT-007-ancestry-step-map-live-summary/acceptance-report.md`) em: FR-SRC-010; FR-FLOW-001 a 014 e 018; FR-DEC-011; FR-STEP-001, 002, 003; FR-CALC-001; FR-CONT-006, 009; FR-CONT-003 com `(partial)`.

## Re-verificação de 2026-11-13: DEF-001 e DEF-002

> Veredito: Accepted · Estado auditado: `6c2b188` · Padrão: technical-design.md §6 (sem mudança) e ui-design.md emendado em `3beb2ff` (SCR-WEB-016, região fixa)

**Veredito.** Aceita de novo. As duas correções de manutenção na região fixa do celular (`docs/defects.md`) atendem a emenda do ui-design. Todas as suítes passaram nesta execução, sem retry. A instabilidade encontrada no caminho foi eliminada.

**Padrão.** Os 13 critérios da §6 continuam valendo; a manutenção toca o AC-9 (FR-FLOW-018) e a NFR-ACC-001. A emenda acrescenta ao SCR-WEB-016:
- "Summary" em linha própria, de largura total, quando a barra não cabe;
- foco não escondido pela região fixa (WCAG 2.4.11).

Nenhum critério foi mudado.

**Testes auditados** (`e2e/builder-dock.spec.ts`, novo; nenhum teste existente mudou em `fe419b5..6c2b188`):

| Teste | Codifica | Auditoria | Observado |
| :-- | :-- | :-- | :-- |
| DEF-001, a 320 e 360 px | Controles da região dentro do gutter de 16 px, alvo de 44 px, sem rolagem horizontal; Ancestry sem e com escolha, Attributes com o +1 pendente, Review (`design.md` §3 e §5) | fiel | verde |
| Tab pela etapa, a 320 e 412 px | Cada parada do corpo termina acima do topo da região, medida pelo contêiner visível do anel | fiel | verde |
| DEF-002, pior caso, a 320 e 412 px | Contêiner do anel (`option-card`, segmento) com o topo visível e a base sob a região; depois do Tab, inteiro acima dela | fiel | verde |
| DEF-002, toque e clique, a 320 e 412 px | Ponteiro não rola a página | fiel; mutação conferida: sem `:focus-visible`, 4/4 vermelhos | verde |

**Execução independente** (do zero): `npm ci`, `typecheck`, `lint`, `packs:check`, `build` e `npm test` (111) verdes. `npm run e2e` numa porta nova, sem retry: 88 passaram, 27 pulados, 0 falhas, 0 instáveis. Os 27 pulados são os 8 testes da região fixa nos 3 projetos de desktop, mais os 3 do `perf.spec`, que já existiam. A Lighthouse passou nas asserções. Antes, na mesma árvore: o spec da região com `--repeat-each=10` nos dois projetos de celular deu 160/160, e a bateria completa rodou duas vezes seguidas, verde.

**Verificação direta:**
- **Oito etapas a 320 e 360 px** (mobile-chrome e mobile-safari): nenhum controle da região fora do gutter, abaixo de 44 px ou com texto vazando.
- **Barra de resumo:** a 320 px o "Summary" fica em 16–304 px, abaixo dos atributos, e a região tem 174 px. A 360 px fica igual a antes (125 px).
- **Painel aberto:** termina no topo da região (a 320 px, 526 contra 526,42; a folga de 0,42 px vem do arredondamento do `--dock-height`, já existente).
- **Capturas** antes e depois das duas correções: idênticas pixel a pixel a 360, 412 e 1024 px, com a barra fechada e com o resumo aberto. A 320 px, só a faixa da região muda.
- **axe**, todas as gravidades: 0 violações na Ancestry, na Attributes e no resumo aberto, a 320, 360, 412 e 1024 px.
- A rolagem não usa `smooth`, então respeita `prefers-reduced-motion`. O foco depois de "Next" não foi tocado (é da FEAT-001).

**Instabilidade encontrada e eliminada.**
- A primeira correção do DEF-002 (`432636b`) usava só `scroll-margin-bottom`, que garante o input oculto, mas não o cartão que desenha o anel. Ela passou numa bateria completa e falhou na seguinte (mobile-safari, 320 px, cartão "Human, your choice"). Repetida, deu 4/10 no WebKit.
- O teste de pior caso (`a2a41c8`) tornou a falha determinística: 40/40 vermelhos nos dois motores com o código do `432636b`.
- A correção `851b60a` levou à vista o contêiner `[data-focus-ring]` só no foco por teclado: depois dela, 10/10 em todas as combinações.
- Na construção do teste houve duas fontes de instabilidade, corrigidas antes do commit: Tab contado enquanto a etapa ainda se acomodava, e rolagem assíncrona do WebKit.

**Achados.** Rework: nenhum. Defeito de design: nenhum. Menores:
1. **Links fora do percurso de Tab do WebKit.** O WebKit pula links no Tab (padrão do Safari), então o foco não escondido em links da etapa só é exercitado no Chromium. Só registro.
2. **Janelas baixas** (registrado no ui-design): a 320 × 568 sobram 394 px com a barra em duas linhas. Sem ação agora.

**RTM.** Sem mudança: o Test ref da NFR-ACC-001 e dos FRs da FEAT-007 já aponta para este relatório.

## Re-verificação de 2026-11-13: DEF-003, DEF-004 e DEF-005

> Veredito: Accepted, com o DEF-006 aberto · Estado auditado: `3c6712e`, mais `7c1f14a` (só o nome e os comentários de um teste) · Padrão: technical-design.md §6 e ui-design.md, sem mudança

**Veredito.** Aceita de novo. As três correções de manutenção (`docs/defects.md`) fazem o que o ui-design já dizia, e cada teste vermelho falha sem a correção e passa com ela. Todas as suítes passaram nesta execução, sem retry. Um achado novo, o DEF-006, é uma variante do DEF-005 fora do sintoma registrado. Ficou registrado e aberto, sem correção.

**Padrão.** Os 13 critérios da §6 continuam valendo. A manutenção toca três pontos:
- o AC-3 (FR-FLOW-014): a prévia é do jogador;
- o AC-8 (FR-FLOW-003, D8): "dependents-blocked", em que a seleção volta à escolha atual;
- o AC-9 com a NFR-ACC-001: no SCR-WEB-003, ao confirmar, o snapshot muda antes de gravar e o foco vai ao título do detalhe (D11); no SCR-WEB-016, o foco não fica escondido sob a região fixa.

**Mudanças de teste auditadas** (`62add3f..3c6712e`). Nenhum skip, retry, timeout aumentado nem asserção removida. As únicas linhas removidas são duas assinaturas de função que ganharam um parâmetro.

| Mudança | Commit | Classe | Auditoria |
| :-- | :-- | :-- | :-- |
| `Builder.test.tsx`: opção `holdSave` no `setup`, que retém a gravação até `release()` | `34f7670` | montagem determinística | Desligada por padrão; nenhum teste existente muda. Faz o IndexedDB lento sem depender de tempo. |
| `Builder.test.tsx`: teste do DEF-003, foco no título antes da gravação | `34f7670` | teste novo | Fiel ao "Ao confirmar": confere a escolha na tela e a gravação pendente, depois o foco, e de novo o foco depois da gravação. |
| `Builder.test.tsx`: teste do DEF-005, prévia de outro cartão aberta durante a gravação | `d290bcc` | teste novo | Fiel ao FR-FLOW-014 e ao "selected". |
| `builder-dock.spec.ts`, teste do DEF-002: espera o foco no título antes de tabular | `0e3e76b` | sincronização | É o estado que o ui-design manda depois de "Choose". A espera é uma asserção a mais, e nada saiu. |
| `builder-dock.spec.ts`, `tabIntoPartlyCovered`: põe o invólucro do input oculto na rolagem máxima antes de montar o pior caso | `0e3e76b` | montagem determinística | Fixa a geometria antes de posicionar a página. As pré-condições do pior caso e a asserção do resultado não mudaram. O estado natural, sem normalização, foi verificado direto (abaixo). |
| `builder-dock.spec.ts`: opção `unscrolledHiddenInput` e teste do DEF-003 | `34f7670` | teste novo | Guarda a normalização: sem ela, 20/20 vermelhos na pré-condição. |

**Nome do teste novo do `builder-dock.spec.ts`: rejeitado e corrigido** (`7c1f14a`). O nome "the worst case under the fixed builder dock is built whether or not the browser scrolled the hidden input" tinha dois problemas:
- descrevia a montagem do próprio teste, não o que o produto faz;
- prometia os dois estados do invólucro, quando o teste parte só do estado sem rolagem. O outro é o ponto de partida do teste do DEF-002.

O nome novo diz a asserção e a condição: "tabbing into a segment partly under the fixed builder dock brings it entirely above the dock, also when the browser left the hidden input unscrolled". Os dois JSDoc empilhados do ajudante viraram um só. Montagem e asserções não mudaram.

**Vermelhos conferidos** (produção trocada só no disco, restaurada com `git checkout` depois de cada rodada):

| Teste | Sem a correção | Com a correção |
| :-- | :-- | :-- |
| `Builder.test.tsx`, DEF-003 | `AncestryStep` de `34f7670`: 3/3 vermelhos, no foco antes da gravação (`:205`) | 3/3 verdes |
| `Builder.test.tsx`, DEF-005 | `AncestryStep` de `0e3e76b`: 3/3 vermelhos, depois do `release()` (`:228`) | 3/3 verdes |
| `builder-dock.spec.ts`, DEF-003, nos 2 projetos de celular, 320 e 412 px | sem a normalização: 20/20 vermelhos (`--repeat-each=5`), na pré-condição "a base do contêiner fica sob a região fixa" | 80/80 (`--repeat-each=20`) |
| `builder-dock.spec.ts:213`, DEF-002, mobile-safari | — | 120/120 (`--repeat-each=60 --workers=1`), o critério de zero do DEF-003 |
| DEF-004, `ancestry.spec.ts:189`, webkit. O DEF-004 não tem teste próprio; a guarda é o teste de unidade do DEF-003. | `AncestryStep` de `34f7670`: 3 falhas em 30, todas "Decided." ausente, o sintoma do DEF-004 | 20/20 |

**Caminho `has-dependents` do DEF-005: não precisa de teste próprio.** Na sessão (`src/app/session.ts`, `commit`), a recusa volta antes de mudar o snapshot e antes de qualquer gravação. A continuação do "Choose" roda numa microtarefa, e nenhum evento do jogador cabe entre o clique e ela. Por isso o `setSelected(null)` antigo e o `clearPreviewOf(id)` novo são equivalentes nesse caminho. Com o código antigo só nele, os 19 testes do `Builder.test.tsx` passam: um teste vermelho é impossível. O comportamento do caminho já tem guarda: sem limpar a prévia, o teste FR-FLOW-003 ("has-dependents shows a warning…") fica vermelho.

**Execução independente** (do zero, porta 4173 livre antes): `npm ci`, `typecheck`, `lint`, `packs:check` e Vitest (159 testes em 18 arquivos) verdes. `npx playwright test --retries=0 --workers=1` nos 5 projetos: 164 passaram, 36 pulados, 0 falhas, 0 instáveis, em 6,3 min. O build e o servidor vieram do `webServer`. A Lighthouse não foi rodada: a Home não mudou.

**Verificação direta.** Script Playwright fora do repositório, no build de `HEAD`, com Pixel 7 (Chromium) e iPhone 15 (WebKit) a 320 × 568 e 412 × 568. Para reter a gravação, a transação do documento fica aberta por 400 ms.
- **Foco sem esperar a gravação:** depois de "Choose Human", o foco chega ao título "Human" de 406 a 454 ms antes do fim da gravação. 4/4.
- **Prévia logo depois de "Choose":** com "Choose Dwarf" retido, abrir a prévia do Human logo depois a mantém depois da gravação. 4/4. Com a gravação natural, abrir a prévia do Dwarf logo depois de "Choose Human" também a mantém. 4/4.
- **Tab sob a barra fixa, no estado natural, sem a normalização do teste:** o cartão "Human, your choice" e o segmento "Strength" foram postos com 40 px acima da barra e o resto sob ela. Depois do Tab, cada um termina acima da barra: base 386 contra 394 a 320 px, e 435 contra 443 a 412 px. 8/8.

**Achados.** Rework: nenhum. Defeito de design: nenhum. Novo, em `docs/defects.md`:
1. **DEF-006** (FR-FLOW-014), variante do DEF-005. Sequência: "Choose Human" com gravação lenta, depois "Choose Dwarf", depois a prévia do Human. Quando a gravação do Human termina, a continuação dele limpa essa prévia nova, porque o `clearPreviewOf(id)` compara o item, não a prévia. Reproduzido 8 de 8 (2 motores, 2 larguras, gravação retida 150 e 400 ms). Com a gravação natural (~10 ms), a sequência não cabe na janela. O DEF-005 como registrado (prévia de *outro* cartão) está corrigido. **Para:** a rota de manutenção do `sdlc-orchestrator`.

**RTM.** Sem mudança.

## Re-verificação de 2026-11-14: DEF-006

> Veredito: Accepted · Estado auditado: `779f7c6` (código de `e6b68d5`; depois dele só a `AttributesStep` e documentos) · Padrão: technical-design.md §6 e ui-design.md, sem mudança

**Veredito.** Aceita de novo. A correção do DEF-006 (`docs/defects.md`) faz o que o ui-design já dizia: a prévia é do jogador e só sai por ação dele. O teste vermelho falha sem a correção e passa com ela. Todas as suítes passaram nesta execução, sem retry. Os casos do DEF-003 e do DEF-005 continuam valendo. Nenhum achado novo.

**Padrão.** Os 13 critérios da §6 continuam valendo. A manutenção toca o AC-3 (FR-FLOW-014): a continuação de um "Choose" pendente não limpa uma prévia que a pessoa abriu depois, nem do mesmo item.

**Mudanças de teste auditadas** (`0e0c8ae..779f7c6`, só `src/ui/screens/Builder.test.tsx` entre os testes desta feature): 21 linhas acrescentadas, nenhuma removida. Nenhum skip, `.only`, retry, timeout aumentado nem mudança de configuração (`playwright.config.ts`, `vite.config.ts`, `package.json`). As outras mudanças de teste do intervalo (`Home.test.tsx`, `skeleton.spec.ts`) são da FEAT-001 e foram auditadas no aceite dela.

| Mudança | Commit | Classe | Auditoria |
| :-- | :-- | :-- | :-- |
| Teste do DEF-006: "Choose Troll" com a gravação retida, "Choose Gnome", prévia do Troll de novo; depois da gravação, "Choose Troll" continua na tela | `0c9eea4` | teste novo, montagem determinística (o `holdSave` do `34f7670`) | Fiel ao FR-FLOW-014 e ao estado "selected": confere a escolha nova e a prévia reaberta antes do `release()`, as duas gravações concluídas e a prévia depois. |

**Vermelho conferido** (produção trocada só no disco, restaurada com `git checkout` depois):

| Teste | Comando | Sem a correção (`AncestryStep` de `0c9eea4`) | Com a correção (`HEAD`) |
| :-- | :-- | :-- | :-- |
| `Builder.test.tsx`, DEF-006 | `npx vitest run src/ui/screens/Builder.test.tsx -t "DEF-006"`, 3 vezes | 3/3 vermelhos, na asserção depois do `release()` (`:249`, "Choose Troll" ausente) | 3/3 verdes |

**Execução independente** (do zero, porta 4173 livre antes; Windows 11, Node 22.15.0, Playwright 1.65.0): `npm ci`, `typecheck`, `lint`, `packs:check` e Vitest (167 testes em 18 arquivos) verdes. `npx playwright test --retries=0 --workers=1` nos 5 projetos: 164 passaram, 36 pulados, 0 falhas, 0 instáveis, em 6,3 min. O build e o servidor vieram do `webServer`. A Lighthouse não foi rodada: a Home não mudou.

**Verificação direta.** Script Playwright fora do repositório (descartado), contra um build de `HEAD` servido do zero. A gravação retida é só a relevante: o `put` seguinte no store `characters` mantém a transação aberta (`count()` em laço) até ser liberado pelo script. Perfis: Desktop Chrome, Desktop Firefox e Desktop Safari; Pixel 7 (Chromium) e iPhone 15 (WebKit) a 320 × 568 e a 412 × 568. Cada sequência rodou 3 vezes em cada perfil.
- **DEF-006:** "Choose Human" retido, "Choose Dwarf", prévia do Human. Depois das gravações do Human e do Dwarf, "Choose Human" continua na tela e o cartão Human continua marcado em prévia. 21/21.
- **DEF-003:** depois de "Choose Human", o foco chega ao título "Human" do detalhe com a gravação pendente, e continua nele depois. 21/21. No WebKit, o foco chega antes de o `put` começar.
- **DEF-005:** "Choose Human" retido e prévia do Dwarf. Depois da gravação, "Choose Dwarf" continua na tela. 21/21.
- **A sonda discrimina:** contra um build com a `AncestryStep` de `0e0c8ae` (antes da correção), a sequência do DEF-006 falha nos 7 perfis, no mesmo ponto do teste de unidade (a prévia sumiu depois da gravação). As do DEF-003 e do DEF-005 passam nos 7, como deviam.

Na construção da sonda houve um erro de sincronização, corrigido antes da rodada que vale: ela conferia a gravação retida antes de o `put` existir (no WebKit, o foco chega antes da gravação começar).

**Achados.** Rework: nenhum. Defeito de design: nenhum. Menores: nenhum.

**RTM.** Sem mudança.

## Re-verificação de 2026-11-15: DEF-011 e DEF-012

> Veredito: Accepted · Estado auditado: `347246e` (código de `e0e0df1`) · Padrão: technical-design.md §6, sem mudança; ui-design.md com o save-failed emendado (`d8020bc`, `d3f1925`, `6688610`) e a emenda E7 do design.md (`a4693d2`)

**Veredito.** Aceita de novo. As duas correções de manutenção (`docs/defects.md`) atendem o save-failed emendado. Durante a nova tentativa, "Try again" fica em loading pela E7. Quando ela dá certo com o foco no alerta, o foco vai para o `h1` da etapa; se a pessoa saiu do alerta, ele fica onde ela o pôs. Quando falha, o foco não se move. Cada teste vermelho falha sem a sua correção e passa com ela, e a guarda do Tab falha com uma correção ingênua. Todas as suítes passaram nesta execução, sem retry. Fica um achado menor, sem bloqueio, e nenhum defeito novo.

**Padrão.** Os 13 critérios da §6 continuam valendo. A manutenção toca o AC-12 (FR-CHAR-010) e a NFR-ACC-001. O save-failed emendado define:
- durante a nova tentativa, "Try again" em loading (`design.md` §4, E7: spinner de `--size-icon-sm` antes do rótulo, `aria-disabled`, foco mantido, acionamento ignorado);
- no sucesso, o foco só se move se estiver dentro do alerta: vai para o `h1` da etapa; fora dele, fica onde a pessoa o pôs (C2);
- na falha, o alerta continua e o foco não se move; com o foco em "Try again", o React Aria anuncia o rótulo ao sair do estado pendente.

O código (`Builder.tsx`, `SaveAlert`) segue isso: o spinner com `retrying` e, depois do `await session.retrySave()`, o foco vai para o `h1` só se o snapshot saiu do save-failed e o foco ainda está dentro do alerta.

**Mudanças de teste auditadas** (`8da11df..360c96d`, `src/ui/screens/Builder.test.tsx`): 66 linhas acrescentadas e 3 removidas, todas no `setup`. Nenhum skip, `.only`, retry, timeout aumentado nem mudança de configuração.

| Mudança | Commit | Classe | Auditoria |
| :-- | :-- | :-- | :-- |
| `setup`: `control.hold()` retém de novo as gravações seguintes; `holdSave` passa a chamá-lo | `15dfa0a` | montagem determinística (C15: reter só a gravação relevante), sem afrouxamento | Com `holdSave`, o comportamento é o anterior: a primeira gravação espera o `release()`, e as seguintes passam direto. Os 7 testes que já usavam `holdSave` (DEF-003, DEF-005, DEF-006, DEF-008 ×2, DEF-009 ×2) não mudaram. Rodados com o arquivo de teste de `8da11df` (setup antigo, numa cópia temporária apagada depois) e com o atual, contra o código de `HEAD`, filtrando por `DEF-003`, `DEF-005`, `DEF-006`, `DEF-008` e `DEF-009`: 14 passed, 7 em cada arquivo. |
| FR-CHAR-010 (DEF-011): durante a nova tentativa, "Try again" mostra o spinner antes do rótulo | `15dfa0a` | teste novo (`failSave` e `control.hold()`) | Fiel à E7 e ao save-failed: `svg` como primeiro filho, `aria-hidden`, `icon--sm`, rótulo mantido, nada gravado; na falha, sem `svg`, com o alerta e o botão na tela. Não confere o foco nem o anúncio na falha; ver o achado menor 1. |
| NFR-ACC-001 (DEF-012): sucesso com o foco em "Try again" leva o foco ao `h1` | `03bd7b7` | teste novo | Fiel ao save-failed emendado: foco no botão durante a nova tentativa; depois da gravação e da saída do alerta, foco no `h1`. |
| NFR-ACC-001 (DEF-012): Tab para fora do alerta durante a nova tentativa; o sucesso deixa o foco onde a pessoa o pôs | `03bd7b7` | teste novo, guarda | Fiel à cláusula do C2: antes do fim, o foco fora do alerta e fora do `body`; depois, o mesmo elemento. |

**Vermelhos conferidos** (produção trocada só no disco, restaurada com `git checkout` depois de cada rodada; cada linha, 3 vezes):

| Teste | Comando | Sem a correção | Com a correção (`HEAD`) |
| :-- | :-- | :-- | :-- |
| DEF-011 | `npx vitest run src/ui/screens/Builder.test.tsx -t "DEF-011"` | `Builder.tsx` de `1d0bd9a`: 3/3 vermelhos em `:218` ("expected null not to be null", sem o `svg`) | 3/3 verdes |
| DEF-012 (2 testes) | `npx vitest run src/ui/screens/Builder.test.tsx -t "DEF-012"` | `Builder.tsx` de `a264857`: 3/3 vermelhos no caso do foco em "Try again", em `:241` (o foco no `body`); o caso do Tab passa, porque o código anterior não move o foco | 3/3 verdes nos dois |
| DEF-012, guarda do Tab | o mesmo comando | correção ingênua temporária (`if (leaving) titleRef.current?.focus()`, foco no `h1` em todo sucesso): 3/3 vermelhos no caso do Tab, em `:256` (o foco no `h1`, não no `input` onde o Tab o pôs); o caso do foco em "Try again" passa | — |

**Execução independente** (do zero, porta 4173 livre antes; Windows 11, Node 22.15.0, Playwright 1.65.0): `npm ci`, `typecheck`, `lint`, `packs:check` verdes. Vitest completo 3 vezes: 173 testes em 18 arquivos, 3/3 verdes. `npx playwright test --retries=0 --workers=1` nos 5 projetos: 164 passaram, 36 pulados, 0 falhas, 0 instáveis, em 6,3 min.

**Verificação direta.** O mesmo script da re-verificação da FEAT-001 desta data: fora do repositório e descartado, contra um build de `HEAD` servido do zero, com só a gravação relevante retida (e abortada quando a sequência pede a falha), e os anúncios lidos no `[data-live-announcer]` do React Aria. Perfis: Desktop Chrome, Desktop Firefox e Desktop Safari; Pixel 7 (Chromium) e iPhone 15 (WebKit) a 320 × 568 e a 412 × 568. Cada sequência rodou 3 vezes em cada perfil, 21/21 cada. As de nova tentativa rodaram na Ancestry ("Choose Human" com a gravação abortada) e na Attributes (Apply Intellect/Strength com a gravação abortada):

| Sequência | Observado |
| :-- | :-- |
| Nova tentativa retida que falha, com o foco no botão | Durante: spinner como primeiro filho, 16 × 16 px, `aria-hidden`, rótulo "Try again", `aria-disabled="true"`, foco no botão, rótulo anunciado na entrada; clique (forçado) e Enter não gravam nada. Na falha: o alerta continua, o foco continua em "Try again", sem spinner, e o rótulo é anunciado de novo na saída. |
| Nova tentativa retida que falha, com Tab para fora do alerta | O rótulo é anunciado na entrada (o botão tinha o foco). Na falha, o alerta continua, o foco fica onde o Tab o pôs, e não há anúncio na saída. |
| Nova tentativa retida que dá certo, com o foco no botão | Loading como acima; depois da gravação, o alerta sai e o foco está no `h1` da etapa. |
| Nova tentativa retida que dá certo, com Tab para fora do alerta | O alerta sai e o foco continua onde o Tab o pôs. |
| DEF-003 | Depois de "Choose Human" retido, o foco no título "Human" do detalhe com a gravação pendente, e nele depois. |
| DEF-005 | "Choose Human" retido e prévia do Dwarf: depois da gravação, "Choose Dwarf" continua na tela. |
| DEF-006 | "Choose Human" retido, "Choose Dwarf" e prévia do Human: depois das gravações, "Choose Human" continua na tela. |

- **Spinner:** `spinner-turn 1s linear infinite`, o mesmo do "Delete permanently" da Home, que agora vem do `base.css` (`a264857`). Com `prefers-reduced-motion: reduce`, parado e visível (relatório da FEAT-001, mesma data).
- **A sonda discrimina:** contra um build com a produção de `03bd7b7`, as duas sequências de nova tentativa com o foco no botão falham nos 7 perfis, no spinner ausente. Essas sequências param ali e não chegam à cláusula do foco no `h1`. Para prová-la, a sonda rodou também contra um build com o `Builder.tsx` de `a264857` (spinner corrigido, foco ainda não): as duas falham nos 7 perfis só no foco no `h1`, depois de as cláusulas de loading, falha e anúncio passarem. As de Tab para fora passam nos dois builds, como deviam, e as do DEF-003, DEF-005 e DEF-006 também.

**Achados.** Rework: nenhum. Defeito de design: nenhum. Menores:
1. **Sem guarda automatizada para a falha da nova tentativa** (o foco não se move; o rótulo é anunciado só com o foco no botão). O teste do DEF-011 confere o alerta e o botão depois da falha, mas não o foco nem o anúncio. O comportamento foi observado direto, 21/21 na Ancestry e na Attributes. **Para:** feature-implementation, se o usuário quiser a guarda. Sem bloqueio.

**RTM.** Sem mudança.

## Re-verificação de 2026-12-08: DEF-016 e DEF-018

> Veredito: Accepted, com o DEF-022 aberto · Estado auditado: `b5b503a` (código do construtor de `a52bc68`) · Padrão: technical-design.md §6, sem mudança; ui-design.md emendado em `8c1ed85` (Builder frame, "Saída com gravação pendente"; Textos, `save: 'failed'`)

**Veredito.** Aceita de novo. As duas correções (`docs/defects.md`) atendem a emenda do ui-design:
- enquanto a decisão grava, fechar ou recarregar a página pede a confirmação do navegador, em todos os caminhos que gravam e nos 5 projetos;
- com `failed`, não pede;
- o save-failed diz que a escolha se perde ao sair da tela ou fechar a página.

Cada teste vermelho falha sem a correção e passa com ela, 3 de 3. Todas as suítes passaram nesta execução, sem retry. Um achado novo, o DEF-022, é uma variante do DEF-016 fora do sintoma registrado: com a gravação pendente, sair do construtor pelo app e fechar a aba perde a decisão sem aviso. Ficou registrado e aberto, sem correção.

**Padrão.** Os 13 critérios da §6 continuam valendo. A manutenção toca o AC-12 (FR-CHAR-010) e a NFR-REL-001, com a FR-CHAR-009. A emenda define:
- enquanto `snapshot.save` é `'saving'`, a moldura registra um ouvinte de `beforeunload` que pede a confirmação do navegador, sem texto próprio e sem mudança visual; com `'saved'` ou `'failed'`, ele sai;
- com `'failed'`, nenhum aviso ao sair: o alerta já diz o que se perde;
- limites aceitos: no celular, o evento não é confiável; o navegador só pergunta depois de uma ativação do usuário; o aviso não protege a navegação dentro do app;
- o texto do save-failed: "Your last choice wasn't saved. It's still on screen, but it will be lost if you leave this screen or close the page."

O código segue isso: um efeito sobre `snapshot.save` no `BuilderReady` (`Builder.tsx:108`) e o `SAVE_FAILED` do `copy.ts`.

**Mudanças de teste auditadas** (`2dc46db..b5b503a`, desta feature: `src/ui/screens/Builder.test.tsx` e `e2e/leave-while-saving.spec.ts`): 48 e 113 linhas acrescentadas, nenhuma removida. Nenhum skip, `.only`, retry, timeout aumentado nem mudança de configuração (`playwright.config.ts`, `vite.config.ts` e `package.json` fora do diff).

| Mudança | Commit | Classe | Auditoria |
| :-- | :-- | :-- | :-- |
| `Builder.test.tsx`, DEF-016 com `holdSave` | `492cb51` | teste novo, montagem determinística | Fiel à emenda: antes do "Choose", sem pedido; com a escolha na tela e a gravação retida, o `beforeunload` é cancelado; depois do `saved` e de a tela receber o snapshot, sem pedido. Dispara o evento na janela do jsdom: prova o ouvinte, não o diálogo do navegador, que o E2E prova. |
| `Builder.test.tsx`, DEF-016 com `failSave` | `492cb51` | teste novo, guarda | Fiel a "com `'failed'`, não há aviso". Passa sem a correção, como devia: guarda contra um ouvinte que ficasse com `failed`. |
| `Builder.test.tsx`, DEF-018 | `495d53b` | teste novo | Confere o texto inteiro do parágrafo do alerta, igual ao de Textos. |
| `leave-while-saving.spec.ts`, gravação retida | `492cb51` | teste novo, montagem determinística (C15: só a gravação do personagem retida) | Fiel: o diálogo é `beforeunload`, a página fica aberta, a gravação termina ao liberar (revisão 2, uma entrada no log, Dwarf) e o Dwarf está lá ao reabrir. |
| `leave-while-saving.spec.ts`, controle sem gravação pendente | `492cb51` | teste novo, guarda | Fiel; a espera está discutida abaixo. |

**Controle do E2E sem gravação pendente.** O controle espera o documento gravado, lido por outra página, e então fecha a aba. Esse commit é anterior ao `save: 'saved'`: a página ainda recebe o fim da transação, roda o `persist` e só depois o React tira o ouvinte. Entre os dois há uma janela de microtarefas e de um commit do React. Na teoria, se a outra página visse o commit e o Playwright fechasse a aba dentro dela, o controle pegaria o diálogo. Na prática, a janela fica escondida: entre "Choose Dwarf" e a primeira leitura, o teste abre uma página nova e carrega o app nela (`other.goto('#/about')`), o que leva muito mais que a gravação natural, de cerca de 10 ms. Por isso o `--repeat-each=10` não mostra a janela: 50 de 50 controles fecharam sem diálogo. A espera garante o que o controle quer, uma gravação que já não está pendente. Ela só falharia com uma gravação mais lenta que o carregamento da outra página, e nesse caso o controle ficaria vermelho, sem afrouxar.

**Vermelhos conferidos** (produção trocada só no disco, restaurada com `git checkout` depois de cada rodada; cada linha, 3 vezes):

| Teste | Comando | Sem a correção | Com a correção (`HEAD`) |
| :-- | :-- | :-- | :-- |
| DEF-016, unidade | `npx vitest run src/ui/screens/Builder.test.tsx -t "DEF-016"` | `Builder.tsx` de `2dc46db`: 3/3 vermelhos no caso da gravação retida ("expected false to be true": o `beforeunload` não é cancelado); o caso do `failSave` passa | 3/3 verdes (2 passed) |
| DEF-016, E2E | `npx playwright test e2e/leave-while-saving.spec.ts --retries=0 --workers=1`, build do `webServer` | `Builder.tsx` de `2dc46db`: nas 3 rodadas, o caso retido falha nos 5 projetos (`Expected: "beforeunload"`, `Received: "closed"`), e o controle passa nos 5 | 3/3 rodadas com 10 passed |
| DEF-018 | `npx vitest run src/ui/screens/Builder.test.tsx -t "DEF-018"` | `copy.ts` de `2dc46db`: 3/3 vermelhos, `Received: "…but it will be lost if you close this page."` | 3/3 verdes |

**Execução independente** (do zero, porta 4173 livre antes; Windows 11, Node 22.15.0, Playwright 1.65.0):
- `npm ci`, `typecheck`, `lint`, `packs:check` ("2 file(s) valid; no ids or slot keys removed since HEAD") e `build` verdes;
- `npm test` 3 vezes: 402 testes em 21 arquivos, 3/3 verdes;
- `npx playwright test --retries=0 --workers=1` (1 worker): 214 passaram, 51 pulados, 0 falhas, 0 instáveis, em 9,9 min. Por projeto: chromium 38 e 15 pulados, firefox 36 e 17, webkit 36 e 17, mobile-chrome 53 e 0, mobile-safari 51 e 2;
- `npx playwright test e2e/leave-while-saving.spec.ts --retries=0 --workers=1 --repeat-each=10` (1 worker): 100 passaram, 20 por projeto, em 4,9 min.

**Verificação direta.** Sonda Playwright fora do repositório (descartada), contra um build de `b5b503a` e, para provar que discrimina, contra um build com a produção de `2dc46db` (os quatro arquivos que a manutenção corrigiu). Os dois foram servidos por `vite preview`, nos 5 projetos do `playwright.config.ts`, uma rodada por projeto. A gravação retida é a do E2E: uma transação `readwrite` sobre `characters`, mantida noutra página do mesmo contexto até a sonda liberá-la. A falha de gravação vem de um script de inicialização que faz o próximo `put` em `characters` lançar.

| Sequência | HEAD (5 projetos) | Código anterior (5 projetos) |
| :-- | :-- | :-- |
| "Choose Dwarf" retido; fechar a aba | diálogo `beforeunload`; recusado, a gravação termina ao liberar (revisão 2) | fecha sem diálogo; revisão 1 |
| Apply da Attributes (Intellect +1, Strength −1) retido | diálogo; revisão 3, com o ajuste | fecha; revisão 2, sem o ajuste |
| Uma rolagem na Story (Dwarf Age, "Roll 3d6") retida | diálogo; revisão 3 | fecha; revisão 2 |
| "Roll all undecided" na Story retido | diálogo; revisão 3, com as seis tabelas | fecha; revisão 2 |
| Apply do diálogo de impacto (Dwarf com Background 1 → Human) retido | diálogo; revisão 4, Human | fecha; revisão 3, Dwarf |
| "Try again" do save-failed com a nova tentativa retida (botão em `aria-disabled`) | diálogo; revisão 2 | fecha; revisão 1 |
| `reload` com a gravação retida | diálogo `beforeunload`; recusado, a página fica, e a gravação termina (revisão 2) | recarrega sem diálogo; revisão 1 |
| Com `failed`, fechar | fecha sem diálogo; revisão 1 (a escolha se perde, como o alerta diz) | o mesmo |
| Com a gravação retida, sair pelo app (a marca no desktop, "Back to My characters" no celular) e liberar | a Home fica em loading enquanto a gravação está retida (a leitura da lista espera a transação), sem cartão; ao liberar, a gravação termina (revisão 2), o cartão mostra "Dwarf · Level 0", "Creating · 6 open", e "Continue" abre a Ancestry com o Dwarf escolhido | o mesmo |
| Com a gravação retida, sair pelo app e fechar a aba na Home | fecha sem diálogo; revisão 1, sem ancestralidade: **DEF-022** | o mesmo |
| DEF-018: o alerta a 320 × 700 | a frase nova inteira; `scrollWidth` 320, igual ao `clientWidth`; o alerta e os filhos de 16 a 304 px pelo `getBoundingClientRect` (C17); nenhum elemento visível fora de 0 a 320 px (só o anunciador visualmente oculto do React Aria, `[data-live-announcer]`, de −1 a 0 px) | a frase antiga ("…if you close this page."), com a mesma geometria |

- **A sessão segue gravando fora do construtor**, como o ui-design diz: ao sair pelo app com a gravação retida e liberar depois, a escolha fica gravada, e "Continue" a mostra.
- **Celular:** os projetos mobile-chrome e mobile-safari do Playwright emulam o celular num motor de desktop. O diálogo emitido ali não prova o celular real, onde o ui-design já registra que o evento não é confiável.
- Na construção da sonda houve dois erros, corrigidos antes da rodada que vale. No Firefox, uma leitura do documento na página que mantinha a transação ficava presa atrás dela. E o filtro de geometria contava o anunciador visualmente oculto.

**Achados.** Rework: nenhum. Defeito de design nos DEF-016 e DEF-018: nenhum. Novo, em `docs/defects.md`:
1. **DEF-022** (NFR-REL-001, FR-CHAR-009), variante do DEF-016. Com a gravação pendente, sair do construtor pelo app e fechar a aba na Home não pede confirmação, e a decisão se perde: 5 de 5 projetos, também com o código anterior. O ouvinte é um efeito da moldura e sai com ela. O limite do ui-design ("a sessão segue gravando enquanto o app está aberto, e só a falha perde a escolha") não cobre a aba fechada depois de sair. O DEF-016 como registrado (fechar com o construtor na tela) está corrigido. **Para:** a rota de manutenção do `sdlc-orchestrator`, começando pela emenda do ui-design da FEAT-007.

**RTM.** Sem mudança.

## Re-verificação de 2026-12-09: DEF-022

> Veredito: Accepted · Estado auditado: `6530632` (código de `7745220`) · Padrão: technical-design.md §6, sem mudança; emendas de `4c235b7` (§3.2 "Gravações pendentes do `app`", §3.4, D12 com o contrato alterado, §8) e `0d6059c` (ui-design, Builder frame, "Saída com gravação pendente"; manifesto)

**Veredito.** Aceita de novo. A correção (`docs/defects.md`) atende as emendas:
- enquanto houver gravação de sessão, fechar ou recarregar a página pede a confirmação do navegador, em qualquer tela, inclusive depois de sair do construtor pelo app;
- quando a última gravação termina, com sucesso ou com falha, o pedido sai;
- com o construtor na tela, o aviso do DEF-016 continua.

Cada teste vermelho falha sem a correção e passa com ela, 3 de 3. Todas as suítes passaram nesta execução, sem retry. Nenhum achado novo.

**Padrão.** Os 13 critérios da §6 não mudam. A manutenção toca a NFR-REL-001, com a FR-CHAR-009 e a FR-CHAR-010 (AC-12). As emendas definem:
- `app.pendingSaves`, um store só de leitura, que conta toda gravação que passa pelo `persist`, desde a entrada na fila até o fim do `repository.save`, antes do snapshot;
- a casca (`App.tsx`) registra o `beforeunload` enquanto o valor observado é maior que 0, e a moldura não tem mais ouvinte;
- ficam fora a criação de personagem e a falha depois de sair do construtor (DEF-024, fora deste objeto).

O código segue isso: `createSaveCounter`, o `saveTracker` no `persist` (`session.ts:358`, `:366`), `pendingSaves` no `createApp` (`index.ts:50`) e `useAskBeforeLeavingWhileSaving` (`App.tsx:17`).

**Mudanças de teste auditadas** (`32fac3d..6530632`, desta feature):
- `src/ui/App.test.tsx`: 192 linhas acrescentadas;
- `src/ui/screens/Builder.test.tsx`: 36 removidas;
- `e2e/leave-while-saving.spec.ts`: 65 acrescentadas, 1 mudada (o `import` ganha o tipo `TestInfo`).

Nenhum skip, `.only`, retry, timeout aumentado nem mudança de configuração (`playwright.config.ts`, `vite.config.ts` e `package.json` fora do diff). Entre o teste (`6132f73`) e a correção (`7745220`), os casos do DEF-022 não mudam: o `setup` passa a registrar as sessões criadas, e entram os dois casos movidos.

| Mudança | Commit | Classe | Auditoria |
| :-- | :-- | :-- | :-- |
| `App.test.tsx`, DEF-022, saída pela marca e pelo rodapé (About) com `holdSave` | `6132f73` | teste novo, montagem determinística, `createApp` real sobre repositório em memória | Fiel: com a escolha feita e a gravação retida, depois de sair (construtor desmontado), o `beforeunload` é cancelado; depois da gravação e de a casca receber o fim, não é. Prova o ouvinte no jsdom, não o diálogo, que o E2E prova. |
| `App.test.tsx`, DEF-022, falha depois de sair | `6132f73` | teste novo, guarda | Fiel a "com `failed`, nada muda". Passa sem a correção, como devia. |
| `App.test.tsx`, DEF-016, gravação retida e `failSave` | `7745220` | movidos pelo §7 emendado (D12, C7) | Asserções iguais às de `Builder.test.tsx:221` e `:240`, uma a uma (abaixo). Nenhuma afrouxou. |
| `leave-while-saving.spec.ts`, DEF-022, Home e About com a transação retida | `6132f73` | teste novo, montagem determinística (C15) | Fiel: o diálogo é `beforeunload`, a página fica, a gravação termina ao liberar (revisão 2, uma entrada no log, Dwarf) e o Dwarf está lá ao reabrir. Saída pela marca ou pelo rodapé no desktop, e por "Back to My characters" ou pelo menu "···" no celular. |
| `leave-while-saving.spec.ts`, DEF-022, gravação concluída antes de sair | `6132f73` | teste novo, guarda | Fiel. A espera é a do controle do DEF-016 (seção de 2026-12-08). |

**Asserções movidas do DEF-016 (C7).** As duas saem do `Builder.test.tsx` e entram no `App.test.tsx`, que renderiza o `App` na rota do construtor.
- Gravação retida:
  - antes do "Choose", `leave()` é `false`;
  - com a escolha, o rádio "Troll, your choice" está na tela, `saved` é `[]` e `leave()` é `true`;
  - ao liberar, `saved` tem 1, o snapshot da sessão é `saved` e `leave()` é `false`.
- `failSave`: o `alert` aparece, o snapshot é `failed` e `leave()` é `false`.

Só muda de onde vem a sessão: `session.getSnapshot()` passa a `session()`, a sessão que o `createApp` real criou. O e2e do DEF-016 não muda.

**Vermelhos conferidos** (produção trocada só no disco pelos quatro arquivos de `32fac3d`, restaurada com `git checkout` depois de cada rodada; cada linha, 3 vezes):

| Teste | Comando | Sem a correção | Com a correção (`HEAD`) |
| :-- | :-- | :-- | :-- |
| DEF-022, unidade | `npx vitest run src/ui/App.test.tsx` | 3/3: 2 failed, 3 passed. Os dois casos retidos falham em l.171 ("expected false to be true": depois de sair, o `beforeunload` não é cancelado). Passam os dois do DEF-016, pelo ouvinte antigo da moldura, e o da falha, que é guarda. | 3/3: 5 passed |
| DEF-022, E2E | `npx playwright test e2e/leave-while-saving.spec.ts --retries=0 --workers=1`, build do `webServer` | 3/3: 10 failed, 15 passed. Os dois casos retidos do DEF-022 falham nos 5 projetos (`Expected: "beforeunload"`, `Received: "closed"`). Passam o controle novo e os casos do DEF-016. | 3/3: 25 passed |

**Execução independente** (do zero, porta 4173 livre antes; Windows 11, Node 22.15.0, Playwright 1.65.0):
- `npm ci`, `typecheck`, `lint`, `packs:check` ("2 file(s) valid; no ids or slot keys removed since HEAD") e `build`: verdes;
- `npm test`, 3 vezes: 408 testes em 22 arquivos, 3/3 verdes;
- `npx playwright test --retries=0 --workers=1` (1 worker): 229 passaram, 51 pulados, 0 falhas e 0 instáveis, em 10,2 min. Por projeto (passados e pulados): chromium 41 e 15, firefox 39 e 17, webkit 39 e 17, mobile-chrome 56 e 0, mobile-safari 54 e 2. Na mesma rodada, NFR-PERF-002 com p95 de 15,2 ms (chromium) e 80,6 ms (mobile-chrome 4×);
- `npx playwright test e2e/leave-while-saving.spec.ts --retries=0 --workers=1 --repeat-each=10` (1 worker): 250 passaram, 50 por projeto, em 11,3 min.

**Verificação direta.** Sonda Playwright fora do repositório (descartada). Rodou contra um build de `6530632` e, para provar que discrimina, contra um build com a produção de `32fac3d`, nos 5 projetos do `playwright.config.ts`, uma rodada por projeto. A gravação retida é a do E2E: uma transação `readwrite` sobre `characters`, mantida noutra página do mesmo contexto. A falha vem de um script de inicialização que faz o próximo `put` em `characterMeta` lançar. "Fechar" é `page.close({ runBeforeUnload: true })`. Depois de cada diálogo recusado, a sonda liberou a transação, esperou a gravação e fechou de novo.

| Sequência | HEAD (5 projetos) | Produção de `32fac3d` (5 projetos) |
| :-- | :-- | :-- |
| "Choose Dwarf" retido; sair pela marca (desktop) ou "Back to My characters" (celular); fechar | diálogo; recusado, revisão 2 ao liberar; fechar de novo não pede | fecha sem diálogo; revisão 1 |
| O mesmo, saindo pelo About (rodapé, ou menu "···" no celular) | idem | idem |
| O mesmo, saindo por `page.goBack()` (mesmo documento) | idem | idem |
| O mesmo, saindo pela troca de hash para `#/` | idem | idem |
| Saída pela marca e `page.reload()` na Home | diálogo; recusado, o reload não acontece (mesmo documento), e revisão 2 | recarrega sem diálogo; revisão 1 |
| Apply da Attributes (Intellect +1, Strength −1) retido, fechar no construtor | diálogo; revisão 3 | diálogo (DEF-016); revisão 3 |
| O mesmo, saindo para a Home antes de fechar | diálogo; revisão 3 | fecha; revisão 2, sem o ajuste |
| "Roll 3d6" na Dwarf Age retido, fechar no construtor | diálogo; revisão 3 | diálogo (DEF-016); revisão 3 |
| O mesmo, saindo para a Home antes de fechar | diálogo; revisão 3 | fecha; revisão 2 |
| Gravação falha; "Try again" retido, fechar no construtor | com `failed`, o `beforeunload` não é cancelado; depois do clique, diálogo; revisão 2 | o mesmo |
| O mesmo, saindo para a Home antes de fechar | diálogo; revisão 2 | fecha; revisão 1 |
| Gravação retida; sair para a Home; a gravação falha ao liberar | Home sem alerta, cartão "Unnamed character", "Level 0", "Creating · 1 open"; "Continue" abre a Ancestry sem o Dwarf; fechar não pede | o mesmo |
| Duas sessões: A com a gravação retida; ir ao B pela hash; fechar; liberar; Human no B com outra retenção; fechar; liberar; fechar | 1º e 2º fechamentos pedem; o 3º, não; A e B na revisão 2 | o 1º fecha sem diálogo; A na revisão 1 |
| Controle: nada pendente, no construtor, na Home e no About (com um clique antes, para haver ativação) | fecha sem diálogo | o mesmo |
| "New character" com a transação retida; fechar | fecha sem diálogo, ainda na Home; nenhum personagem criado (0 antes e depois) | o mesmo |

- **Duas sessões.** O B só abre depois que a gravação do A termina, porque o IndexedDB executa as transações na ordem em que foram criadas. No navegador, as duas gravações não se sobrepõem. A soma foi conferida por uma sonda de unidade fora do repositório, com um `createApp` real e duas sessões (ver abaixo).
- **WebKit, intervalo depois de recusar o diálogo.** Na primeira rodada, o 3º fechamento ainda pediu no `webkit` e no `mobile-safari`. A sonda fechava assim que outra página via a revisão nova. Com o contador exposto só no clone da sonda, ele volta a 0 nos 5 projetos. No WebKit, depois dos diálogos recusados, a página recebe o fim da própria transação 107 a 123 ms depois de a outra página ver o commit, e então o fechamento não pede (6 de 6). Até lá, a gravação está pendente para a página, e o pedido é o comportamento especificado.
- **Celular:** os projetos mobile-chrome e mobile-safari do Playwright emulam o celular num motor de desktop. O diálogo emitido ali não prova o celular real, onde o ui-design registra que o evento não é confiável.
- **Criação e falha depois de sair**, como o ui-design emendado registra: a criação fica fora do aviso, e a falha depois de sair não aparece em tela nenhuma (DEF-024, aberto).

**Contador** (sonda de unidade fora do repositório, `createApp` real com um repositório em memória, cada gravação liberada à parte; 3 de 3):
- com duas sessões, o valor é 2, e volta a 1 e a 0 nas duas ordens de término;
- uma falha subtrai;
- duas gravações na fila da mesma sessão contam 2;
- `open` de outro personagem na mesma sessão, durante a gravação, mantém 1 até ela terminar.

**Janela entre o clique e o registro** (eventos `beforeunload` sintéticos, a partir de `button.click()` dentro da página, com a gravação retida; 5 projetos):
- na mesma tarefa do clique, não cancelado;
- depois de uma microtarefa, cancelado;
- na tarefa seguinte, cancelado.

O fechamento real é outra tarefa e não cai dentro da janela. O `--repeat-each=10` não tem como mostrá-la.

**Renderização da casca.** O `App` lê o contador na raiz. Na sonda, com instrumentação só no clone e "Choose" alternando Dwarf e Human (20 amostras depois de 3 de aquecimento):
- `App`: 2 renderizações por decisão no HEAD, contra 0 em `32fac3d`;
- `BuilderReady`: 3 contra 2.

A passagem no clique vem junto com a mudança do snapshot. A extra vem no fim da gravação: o contador volta a 0 numa microtarefa antes do `save: 'saved'`. Ela acontece cerca de 16 ms depois do clique no chromium (mediana de 3,5 ms, máximo 4,8) e cerca de 64 ms no mobile-chrome 4× (mediana de 22,4 ms, máximo 30,8). Pelo método do §5 da FEAT-008 (C25: fim no primeiro quadro depois de o valor aparecer na etapa e no resumo), `npx playwright test e2e/perf.spec.ts -g "NFR-PERF-002" --retries=0 --workers=1`, 3 vezes com cada produção:
- chromium: p95 de 15,8, 15,7 e 15,0 ms em `32fac3d`, contra 15,1, 15,7 e 16,0 ms no HEAD (limite 100);
- mobile-chrome 4×: 114,3, 70,3 e 76,6 ms em `32fac3d`, contra 76,7, 72,5 e 53,2 ms no HEAD (limite 200).

A diferença fica dentro da variação entre rodadas.

**NFR-PERF-001.** `skeleton.spec.ts:60`, `:76` e `capacity.spec.ts:44` passam nos 5 projetos: a Home não pede pacotes nem o construtor. A casca nova importa só o `app`, que a Home já importava. No build, o chunk inicial referencia o `Builder` só por `import()` dinâmico e nenhum arquivo de `packs/`.

**Achados.** Rework: nenhum. Defeito de design: nenhum. Novos: nenhum.

**RTM.** Sem mudança.
