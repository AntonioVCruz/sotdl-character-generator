# Acceptance Report: FEAT-012 — Idiomas e concessões por resultado

> Veredito: Accepted · Data: 2026-12-11
> Padrão: technical-design.md §6, §5 e §7 (`26e66e6`, com as emendas do §8), ui-design.md (`2b49b6e`, re-verificado em `7b97293`) · Fontes: srs.md, use-cases.md (UC-005, UC-006, UC-007), design.md §4 e §5, design-manifest.json (`44451a9`)
> Estado auditado: `e96a1e8`, sem correção de teste

## Veredito

Aceita. Os 17 critérios têm teste fiel, e nenhum teste precisou de correção. Todas as suítes passaram nesta execução, sem retry e sem instáveis, e o `story.spec.ts` passou 10 de 10 nos 5 projetos. Sondas descartáveis, fora do repositório, confirmaram nos 5 projetos o que o jsdom não vê: a região viva do nome (D-ERR), a linha pendente a 320 px e o teclado na grade de idiomas. Ficam cinco achados menores, nenhum bloqueante; um deles pede uma decisão sobre o plano.

## Tabela de auditoria

| AC | Codifica | Teste(s) | Auditoria | Observado |
| :- | :-- | :-- | :-- | :-- |
| AC-1 | FR-CONT-008 (parcial), FR-CONT-005; D36 | `core-pack.test` (Background 1, 12 e 13 com `toEqual` exato e as outras vazias; os oito idiomas na ordem, p.10, só os dois com `typed`; Common d20, `choice`, p.24, 1 a 20, só a 3 com `name: 'Artisan'`, sem `field`; `fields` da etapa, sem `slots`) | fiel. Ordem, faixas e concessões conferidas no PDF do core (p.10, 19 e 24), sem texto do livro aqui | verde |
| AC-2 | FR-CONT-008 (parcial); D36, D38 | `schemas.test:264` (4 testes: aceita `language`, `profession` nomeada, `typed` e `fields`; recusa tabela, entrada e nome ausentes, com caminho e mensagem; nome sem referência e nome com `entity`, com caminho; tipo de concessão e campos estranhos) | fiel | verde |
| AC-3 | FR-DEC-010, 011, 013 (parcial), FR-STEP-015, 020; UC-006 3 | `core-view.test:343` (vaga depois da tabela, `source`, `from`, as oito opções com `owned` só no Common Tongue e no Dwarfish, os dois digitados sem; Story `decided 6, open 1, total 7`; `openDecisions` exato com `of` e `from`; com Elvish, `done` e `gained.languages` exato, Elvish depois dos do Dwarf, origem da 13) | fiel. "6 of 7" também na tela (`Builder.test`, roll-all-grant) | verde |
| AC-4 | FR-DEC-009 (parcial), 013 (parcial), FR-STEP-020; D3, D14 | `core-view.test` (vaga do nome com `entity` e `from`, aberta, fora de `gained` até o nome; nomeado, `typed` e o nome); `evaluate.test:1028` (pacote fictício: dois nomes, duas linhas; o mesmo nome noutra caixa, uma linha com duas origens; dois itens `typed` com o mesmo nome, duas linhas; nenhum `typed` com `owned`) | fiel. A junção só pelo nome falharia na terceira asserção | verde |
| AC-5 | FR-STEP-015, FR-CONT-008 (parcial); FEAT-010 D6 | `core-view.test` (Artisan com a origem da 12, as mesmas vagas da 2; `grants` das `EntryView` 12 e 13; Background escrita sem profissão nem vaga de idioma) | fiel | verde |
| AC-6 | FR-CHG-012, 019; D9; P7 | `core-view.test` (id ausente: vaga aberta, `setAside` `invalid` com `parent`; Common Tongue gravado: `decided`, `owned`, `setAside` vazio, uma linha com duas origens) | fiel | verde |
| AC-7 | FR-DEC-009 (parcial), FR-LOG-001, 003, 007; NFR-REL-001 | `session.test:1989` (3 testes: a decisão e a entrada da `choose-entity` exatas; o snapshot muda com a gravação retida; o mesmo valor sem gravar; recusas na ordem, `empty-text` com `''`, espaços e `\n\t `, `invalid-value` com 101 e com 101 entre espaços; o snapshot idêntico; o nome aparado gravado e a entrada `name` exata; 100 caracteres aceitos; o mesmo nome sem gravar; `clear` com `undone` `cleared` e a vaga aberta) | fiel | verde |
| AC-8 | FR-DEC-017, FR-CHG-001, 004, 005, 008, 018; UC-010 | `session.test` (2 testes: `setAside` com `parent` = a Background; Keep com o documento idêntico e sem gravação; Apply com `decision`, `undone` e `set-aside`; a volta à 13 só com `restored` e sem sorteio; o idioma e o nome saem e voltam juntos; Secret Language → Elvish com o nome em `setAside`, `parent` = a vaga do idioma, e gravado com `setAside: true`) | fiel | verde |
| AC-9 | FR-DEC-023, FR-CHG-001, 018; FEAT-010 D12 | `session.test` (2 testes com sequência fixa: a 13 sorteada, a vaga aberta e fora do log, Story `6/1/7`, segundo Roll all `nothing-to-roll`, 14 sorteios no total; restauração com `keys` só da Background, `restored` com `cause.entry`, Keep sem gravar, Apply com o log exato); `Builder.test` roll-all-grant | fiel | verde |
| AC-10 | FEAT-010 D12; ADR-004 §6 | `changes.test:361` (documento não assentado lança com a chave; com duas roladas ancestrais, a causa é a mais funda, entrada 6) | fiel. O fallback antigo daria a entrada 5 | verde |
| AC-11 | FR-DEC-010, 013 (parcial), 009 (parcial); D11 da FEAT-007; C2 | `Builder.test:2401` (language-open, language-decided com `holdSave`, save-failed, language-switch, by-language e applied-language, Choose → Choose com chips, name-open, name-refused × 2, name-decided com `holdSave`, name-again, name-undone, roll-all-grant, open-decision-labels, open-notice, decide-now-open) | fiel | verde |
| AC-12 | FR-STEP-020, 021, 015; UC-007 4, 4a | `Builder.test`, Professions & languages (default; language-pending com o atalho e o foco na caixa; o nome pendente e o nomeado; Artisan; o Human com Common Tongue, a `language-or-profession` uma vez e "Chosen 0 of 1" · "1 open") | fiel | verde |
| AC-13 | UC-006 3; UC-007 4, 4a; ADR-008 fluxo 1; NFR-ACC-001 | `languages.spec:114` × 5; `:278` e `:296` × 5 (axe) | fiel. O E2E não confere a região viva; conferida pela sonda (ponto 1) | verde |
| AC-14 | FR-DEC-017, FR-CHG-001, 009; FEAT-011 §8, nota 1 | `languages.spec:203` × 5 (Apply: a 2 marcada e focada; a volta só com "Will be restored"; Keep: a 13 marcada, a 2 focada sem marca, Elvish e o chip) | fiel | verde |
| AC-15 | C13; FR-DEC-023 | `story.spec.ts:231` pela expectativa 2 do §7; `--repeat-each=10` × 5 | fiel | 200 de 200 |
| AC-16 | NFR-PERF-002 | `evaluate.perf.test:327`, `changes.perf.test:90` (com as asserções do que a medida cobre) | fiel ao §5 | verde |
| AC-17 | ADR-004 §1; ADR-005 | `schemas.test:588` e `:615` | fiel | verde |

**Padrão contra as fontes:**
- Todo FR do cabeçalho tem critério, e o UC-005 3b e 3c, o UC-006 3 e o UC-007 4 e 4a estão representados.
- Nenhum critério estreita o FR. Os parciais seguem o plano: a FR-DEC-013 só nos idiomas; a FR-DEC-009 só nos idiomas de nome digitado; a FR-CONT-008 só nas concessões de entrada. A FR-STEP-020 fica inteira, pela nota do §6. Sobre a FR-STEP-015 e a FR-DEC-010, ver o achado menor 1.

**Diff dos testes** (`git diff 7b97293..e96a1e8`, nos `src/**/*.test.ts*` e em `e2e/`; 1.733 linhas acrescentadas, 10 removidas):
- Toda linha removida ou mudada corresponde a um item do §7:
  - item 1: `core-pack.test.ts`, com o título e as asserções da 12 e da 13 iguais ao texto do §7;
  - item 2: `story.spec.ts`, com o comentário e o título, a Dwarf Background fora de `ROLLED_BY_ALL`, a Background escolhida pela grade com o rádio marcado e "Roll all undecided · 4". O resto do teste não muda;
  - item 3: `evaluate.test.ts:116`, com `of: 'ancestry'`.
- Fora do §7, só as duas linhas `})` do fim do `session.test.ts` e do `Builder.test.tsx`, que ganharam o fim de linha.
- `Builder.test.tsx:2399` acrescenta `files['/packs/sotdl.core.json']` no fetch falso. A chave é nova, então os testes anteriores não mudam de pacote.
- Nenhum `skip` novo fora da medida a 320 px (só celular, pelo ui-design), nenhum `only`, `todo` nem tolerância alargada. O `playwright.config.ts`, o `vite.config.ts`, o `package.json`, o `eslint.config.js` e o CI não mudaram no intervalo.
- Nenhuma mudança enfraquece um teste.

## Pontos pedidos sobre o `languages.spec.ts`

**a. A espera de `document.getAnimations()` no `axeSerious`.**
- **Reprodução** (cópia do spec fora do repositório, só sem essa linha; `--project=chromium --workers=1 --retries=0 --repeat-each=10`): 19 de 20 passaram. Uma falha no caso da Professions & languages: `color-contrast` no `.typography-meta` da linha da Story do mapa de etapas, `#4f4f4b` sobre `#bab8b3`, razão 4,15.
- **Causa** (`builder.css:111` e `:118–132`): ao sair da Story, a cor do texto passa na hora de `--color-text-inverse` a `--color-text-secondary`, e só o fundo faz a transição, de `--color-action-selected` para o fundo normal, em `--duration-fast`. O axe mediu um fundo intermediário.
- **Estado final:** passa. Os dois casos com a espera passaram nas 3 rodadas desta execução nos 5 projetos, e a sonda deu zero violação grave nos 5 depois da espera.
- **A espera pode esconder violação real?** Não uma violação que persista. Ela só adia a análise até o fim de cada animação que já está rodando, e o axe mede o estado que fica. O que ela deixa de ver é o quadro intermediário de uma transição de 120 ms. Uma animação que comece depois da espera não é aguardada, o que daria um falso positivo, nunca um falso negativo.
- **Animação infinita:** nenhuma. No momento do axe, a sonda listou nos 5 projetos só `CSSTransition` de `background-color`, com `iterations: 1`, em `label.range-grid__entry`, `a.step-map__item` e num `button-primary`. Não há nenhum `.spinner` no DOM, e "all finished" chegou antes do limite de 5 s. O `.spinner` só aparece com `isPending` em "New character", "Try again" e "Delete permanently" (`Home.tsx:113`, `Builder.tsx:372`, `DeleteDialog.tsx:62`). Se aparecesse, a espera não terminaria, e o teste estouraria o tempo e falharia à vista, sem passar em silêncio.

**b. O predicado do `VisuallyHidden`.** A sonda aplicou o predicado a todo o cartão da Dwarf Background, no estado da medida (100 caracteres), nos 5 projetos. Ele casou com 31 elementos, exatamente os 31 rádios do cartão (3 de modo, 20 de entrada e 8 de idioma). Cada um é um `span` cujo único filho é o `input[type=radio]`, e nenhum elemento sem rádio casou. Ele só pode excluir um elemento absoluto, com `overflow: hidden`, `clip-path: inset(50%)` e até 1 px de largura, que por construção não mostra conteúdo. Mesmo esse continua medido pelo `getBoundingClientRect`, e os descendentes também. A exclusão não esconde rolagem visível.

**c. Só os projetos de celular e fora do Firefox.**
- **A escolha segue o ui-design** (roll-all-grant, notas responsivas: "nos projetos de celular"). O celular é o pior caso de largura: alvos de 44 px e no máximo 3 colunas.
- **O motivo da C23 é mais forte que o necessário.** A medida só lê geometria e estilo, nunca o `ariaLabelledByElements`. A razão que pesa é outra: rodada nos desktops a 320 px (sonda), a medida dá zero problema no chromium e no WebKit. No Firefox, ela acusa `span` em linha com `clientWidth` 0 e `scrollWidth` maior (`span.typography-badge`, os dois " · already yours", um `span.typography-meta` da lista), embora todo `getBoundingClientRect` fique dentro da janela. Como está escrita, a medida dá falso positivo no Firefox.
- **O que a exclusão deixa de fora:** só a medida automática do reflow no Firefox. A sonda do ponto 2 mediu o Firefox a 320 px sem esse problema.

## Verificação direta

Todos os pontos com navegador foram constatados por uma sonda descartável, fora do repositório: um spec próprio, com o build de `e96a1e8` servido na porta 4174, nos 5 projetos, `--workers=1 --retries=0`. Ela não usou localizador por nome sobre elemento com `aria-labelledby`, só CSS, texto e botões, e as leituras no mundo da página só tocam atributos, geometria, `document` e o IndexedDB (C23). Nada foi constatado com leitor de tela (C14).

| Ponto | Como | O que mediu | Resultado nos 5 projetos | Como discrimina |
| :-- | :-- | :-- | :-- | :-- |
| 1. D-ERR do nome | sonda: Secret Language; `'   '` e "Use this name"; uma edição; Enter | a região `.name-form [aria-live="polite"]` guardada antes do envio; depois: a mesma por identidade, o texto, o ancestral `aria-live` mais próximo da `.field-error`, `aria-invalid`, os textos do `aria-describedby`, o valor, o foco, o documento gravado | antes: a região existe, vazia, dentro do formulário. Pelo clique e pelo Enter: a mesma região, com "Type a name first. Spaces alone don't count.", ancestral `aria-live` = ela; `aria-invalid="true"`; `aria-describedby` = a ajuda e a mensagem; o valor mantido; o foco no `button[type=submit]` pelo clique e no campo pelo Enter; a edição limpa a mensagem e o `aria-invalid`; nada gravado | a identidade falharia com uma região criada junto da mensagem (a variante ingênua do DEF-013), e o ancestral, com a mensagem fora da região |
| 2. 320 px, linha pendente | sonda: viewport 320, Background 13 sem idioma, Professions & languages; todo elemento do `body` | `getBoundingClientRect`, `scrollWidth` × `clientWidth`, `scrollWidth` do documento (C17); as linhas do texto e do link por `getClientRects` | documento 320 = 320; nenhum elemento do `main` fora da janela; só os 4 `div` do `[data-live-announcer]` em −1 a 0 px (1 px, recortados, fora do `main`). O texto quebra em duas linhas, e o link fica inteiro (um retângulo) na segunda, depois de "13.", dentro do parágrafo. A barra fixa fica dentro da janela | com `white-space: nowrap` posto no parágrafo pela sonda, ela acusa nos 5 o documento com 459 px e o link em 320–429 px |
| 3. Teclado na grade | sonda: foco no Dark Speech pela sonda; Espaço, →, ←, ←, →; Espaço no marcado; `HTMLElement.prototype.focus` instrumentado | o marcado, o focado, as entradas do log da vaga, a revisão, cada chamada de `focus()` | Dark Speech → Elvish (passa pelo Dwarfish) → Dark Speech → Dead Languages (passa pelo Common Tongue, dá a volta) → Dark Speech. O foco sempre no rádio marcado, também quando o Dead Languages abre o campo do nome. Uma `decision` por troca, com o `undone` da anterior. O Espaço no marcado não muda revisão (8 = 8) nem log (11 = 11). As 4 chamadas de `focus()` são do React Aria, cada uma no rádio de destino da seta; nenhuma em outro elemento | um foco do app em outro elemento (o campo, a caixa) apareceria na lista; uma gravação nova mudaria a revisão |
| 4. roll-all-grant | leitura do `Builder.test` (roll-all-grant), sem sonda no navegador | — | o anúncio é conferido inteiro com `toBe`, terminando em "Still open in this step: Extra language.", com sequência fixa (14 faces) e `toHaveBeenCalledTimes(14)`; o botão desabilitado, "6 of 7 decided", "1 open", o link de Open decisions e o foco no motivo | — |

**NFRs.** Medidas locais, indicativas, no Windows.

| NFR | Medida | Limite | Observado |
| :-- | :-- | --: | :-- |
| NFR-PERF-002 | `evaluate.perf.test:327`: Dwarf com as seis tabelas, a 13 com o Secret Language nomeado e o ajuste, p95 de 200 execuções (método do §5) | 20 ms | 0,354 · 0,312 · 0,320 ms |
| NFR-PERF-002 | `changes.perf.test:90`: candidato do Roll all com a 13 e a restauração do idioma, `settle` e `impact(null)` | 20 ms | 1,270 · 1,119 · 1,273 ms |
| NFR-REL-001 | AC-7 (o snapshot antes da gravação, a decisão e o log gravados) e AC-11 (gravação retida; `save-failed` com o estado e o alerta) | — | conforme |
| NFR-ACC-001 | axe na Story e na Professions & languages (`languages.spec`, 5 projetos, 3 rodadas); medida a 320 px (celular, 3 rodadas); sondas 1 a 3 | sem grave | 0 violações graves; sem rolagem horizontal |
| NFR-COMP-002 | medida a 320 px, abaixo dos 360 px do requisito | sem rolagem | conforme; 1.920 px não medido |
| NFR-MAINT-002 | FR-DEC-009, 010, 013 com testes que os citam no nome | — | conforme |
| NFR-USE-001, NFR-L10N-001 | textos dos testes contra a tabela Textos do ui-design | — | conforme, em inglês, sem termo interno |

Pendente de ambiente: nenhuma. Sem E2E de tempo novo, pela D16.

**Telas e contratos.**
- Os estados do manifesto da SCR-WEB-009 e da SCR-WEB-010 têm teste no `Builder.test`, salvo o vazio da lista de idiomas, que só existe com pacote fictício (achado menor 4).
- O CSS novo (`builder.css`) não tem valor solto.
- `session.write` na vaga `name` (recusas e limite), `clear`, a entrada de log `name` e o `causeOf` com erro conferem com a §3.3.

**Conhecidos e inalcançáveis hoje** (fora do veredito; conferidos pela leitura do código):
- **`withOwned`** (`evaluate.ts:470`): conta todo idioma de `ancestry.languages`, com qualquer habilidade. No pacote, o Human e o Dwarf têm `speak` em todos.
- **`CHOICE_ACTIONS`** (`copy.ts:396`, usado só em `:444`): fica inalcançável. As vagas que caem no ramo final (Size, ajuste, nome) não têm dependentes no MVP. O único `clear` novo da Story é o "Undo name" (`TablesStep.tsx:286`), sobre uma vaga sem filhas.
- **`pointed?.name ?? grant.entry`** (`evaluate.ts:718`): a regra de formato do AC-2 garante o `name`.
- **DEF-015 e DEF-024:** abertos e sem mudança. Nenhuma das sondas tocou o DEF-015: a Story do core não tem `roll-effect`.

## Testes corrigidos

Nenhum.

## Execução independente

Windows 11, PowerShell, Node 22.15.0, Vitest 5.1.0, Playwright 1.65.0. Vitest a partir de `C:` maiúsculo, E2E por `npx playwright test` (C24), com o build e o `vite preview` subidos pelo próprio Playwright.

- `npm run typecheck`, `npm run lint` e `npm run packs:check` ("2 file(s) valid; no ids or slot keys removed since HEAD"): verdes.
- `npm test`: 22 arquivos e 456 testes, verdes.
- As guardas de tempo, 3 vezes: 10 testes, verdes.
- `npx playwright test --retries=0 --workers=1 --reporter=list`: 255 passaram, 60 foram pulados, 0 falhas e 0 instáveis, em 11,0 min.

| Projeto | Passaram | Pulados | Falhas |
| :-- | --: | --: | --: |
| chromium | 45 | 18 | 0 |
| firefox | 43 | 20 | 0 |
| webkit | 43 | 20 | 0 |
| mobile-chrome | 63 | 0 | 0 |
| mobile-safari | 61 | 2 | 0 |

- `npx playwright test e2e/story.spec.ts --retries=0 --workers=1 --repeat-each=10`: 200 passaram, 40 por projeto (AC-15).
- `npx playwright test e2e/languages.spec.ts --retries=0 --workers=1 --repeat-each=3`: 66 passaram e 9 foram pulados (a medida a 320 px nos 3 desktops); 12 por desktop e 15 por celular.
- CI do `e96a1e8`, run 48691600033: verificação, E2E e Lighthouse verdes; o deploy saiu pulado. No E2E, "255 passed, 60 skipped", sem linha de flaky.
- Migrações: não se aplicam. O IndexedDB não muda, e o documento só alarga o `schema: 1` (`slotKind: 'name'`, AC-17).

## Achados

**Rework:** nenhum.

**Defeito de design:** nenhum.

**Menores:**

1. **FR-STEP-015 e FR-DEC-010 ficam completas pelo cálculo, com partes em outras features que o Plan ref não lista.**
   - O que acontece: o Plan ref das duas é só a FEAT-012, então este aceite as fecha.
   - Partes de fora:
     - a FR-STEP-015 diz "idioma, profissão ou outra entidade", e as entradas 14 e 20 da Dwarf Background (item e dinheiro) são da FEAT-013, cuja linha no plano não cita a FR;
     - a FR-DEC-010 vale também para as subdecisões de leitura e escrita das profissões (Academic, Religious, Artist), da FEAT-032, cuja linha não a cita.
   - Alternativas:
     - **(A)** Emenda do plano e do RTM (implementation-planning): "FR-STEP-015 (parcial: itens de resultado)" na FEAT-013 e "FR-DEC-010 (parcial: subdecisões de profissão)" na FEAT-032, com as duas no Plan ref. Prós: o RTM volta a mostrar o que falta. Contras: uma emenda a mais, para FRs cujo mecanismo já está pronto.
     - **(B)** Manter. Prós: o mecanismo de concessão e de subdecisão é este. Contras: o RTM dá as duas como completas antes de existir o item concedido e a subdecisão de profissão.
   - Recomendação: (A), pelo mesmo motivo do achado menor 1 do aceite da FEAT-010 (FR-STEP-012 e o Human).
   - **Para:** o usuário; com (A), a implementation-planning.
2. **A medida a 320 px do `languages.spec` só cobre o estado com o nome digitado.** A linha pendente foi medida pela sonda (ponto 2).
   - Alternativas:
     - **(A)** Manter.
     - **(B)** Acrescentar ao teste da l.352 uma medida do `main` da Professions & languages com a Background 13 sem idioma, antes de escolher o Secret Language. Prós: o reflow da linha pendente passa a ser guardado. Contras: mais um estado a medir, para um risco que a sonda não mostrou.
   - **Para:** o usuário; com (B), a feature-implementation, como fortalecimento, não como correção.
3. **A medida a 320 px não roda no Firefox, e o motivo do comentário é a C23.** A sonda mostra que o obstáculo real é outro: os `span` em linha, com `clientWidth` 0 (ponto c). Registro sem ação, salvo se a (B) do achado 2 for adotada; nesse caso, o predicado precisaria pular elementos em linha.
4. **O vazio da lista de idiomas** ("None yet. Your ancestry gives you your first languages.") **está no manifesto como coberto, mas nenhum teste o lê.** Ele só existe com pacote fictício. Conferido pela leitura do código (`FieldsStep.tsx:81`). Registro sem ação.
5. **O E2E do AC-13 não confere a região viva do nome no navegador.** É o mesmo achado do aceite da FEAT-010 (menor 3). O critério se cumpre pelo teste atual, e a D-ERR é conferida no `Builder.test` (name-refused) e pela sonda (ponto 1). Registro sem ação.

Registro, sem ação: o "Status" no topo do tasks.md ainda diz "nenhuma feita". O estágio vem das caixas (C10).

## RTM

Test ref acrescentado (`features/FEAT-012-professions-and-languages/acceptance-report.md`). Regra do marcador: o `(partial)` vale quando o Plan ref da FR tem outra feature sem aceite, ou quando a feature não está no Plan ref e só estende a FR; neste caso, só com Design ref desta feature e cobertura própria aqui. É a regra do aceite da FEAT-010.
- **Sem `(partial)`, completas pelo cálculo** (o Plan ref é só a FEAT-012):
  - **FR-STEP-015** e **FR-DEC-010:** ver o achado menor 1;
  - **FR-STEP-020:** a lista com fala, leitura, escrita e origem, pela nota do §6;
  - **FR-STEP-021:** a linha pendente com o atalho, para a vaga de idioma e para a do nome; a Human Background 13 (FEAT-016) usa a mesma concessão e a mesma linha.
- **Com `(partial)`, pela linha do plano:**
  - **FR-DEC-009** e **FR-DEC-013:** continuam parciais, porque a FEAT-032 está no Plan ref, com as profissões e a troca;
  - **FR-CONT-008:** continua parcial; o Plan ref tem a FEAT-009 (aceita, parcial) e a FEAT-032.
- **Com `(partial)`, fora do cabeçalho, com Design ref do ui-design desta feature e cobertura própria aqui:**
  - FR-DEC-023: o Roll all com a 13 e a restauração do idioma;
  - FR-CHG-003: Current × New com os chips de concessão e a variante por idioma;
  - FR-CHG-004: as listas com as linhas do idioma e do nome;
  - FR-CHG-005: "depends on Extra language";
  - FR-FLOW-009: "1 language still open in Story";
  - FR-FLOW-011: o `?slot=` da vaga de idioma e da vaga do nome.

  O status delas não muda, porque o Plan ref é de outras features.
- **Sem mudança:** as outras FRs que os testes citam (FR-CONT-004, 005, 016; FR-DEC-011, 017, 018, 021; FR-CHG-001, 002, 008, 009, 011, 012, 018, 019; FR-FLOW-010; FR-LOG-001, 003, 007; FR-CALC-010; FR-CHAR-010; FR-STEP-012, 018). Elas não têm Design ref desta feature.
- **NFRs, com `(partial)`, como NFRs das fundações (plano §6):**
  - NFR-PERF-002: as guardas cobrem só o que esta feature acrescenta;
  - NFR-REL-001, NFR-ACC-001, NFR-USE-001, NFR-L10N-001 e NFR-MAINT-002;
  - NFR-COMP-002: a medida a 320 px.
