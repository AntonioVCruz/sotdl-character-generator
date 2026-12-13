# UI Design: FEAT-012 — Idiomas e concessões por resultado

> Feature de: `docs/implementation-plan.md` · Par com: `technical-design.md`
> Telas: SCR-WEB-009, SCR-WEB-010, SCR-WEB-007, SCR-WEB-003 (Decide now) e a moldura · Modo: por feature, re-verificado depois das emendas do `design.md` (`ddb3340`, `70cb1af`) · Status: Verified · Data: 2026-12-09

Autoridade: `docs/design.md` e `docs/tokens.json`. Todo valor visual abaixo é token (`--…`) ou classe `.typography-*`; breakpoints pelos `@custom-media` da FEAT-007. Ícones Lucide, decorativos com `aria-hidden`. Texto da interface em inglês, sem texto dos livros (P22); o nome de idioma digitado de exemplo é o do AC-4, inventado: "Thieves' Hand". Este documento acrescenta e troca estados das telas da FEAT-007 a FEAT-011, sem editá-las. Fora desta feature: as vagas de profissão, o campo "Name" das profissões, a troca por idioma e o renomear (FEAT-032); o `language-or-profession` do Human (FEAT-016); a profissão da família do *Only Human* (FEAT-005); as concessões do mestre (FEAT-019); as tabelas aguardando (FEAT-024).

**Regra de entrada dos estados (C2; D11 da FEAT-007; technical-design §3.4):** todo estado desta feature começa por uma mudança do snapshot, antes da gravação, e vale também com `save-failed` (o alerta é o da moldura). A continuação depois do `await` de `decide`, `write` e `clear` só trata a recusa (`empty-text` e `invalid-value` no campo do nome, só se nenhuma ação veio depois do clique, DEF-006) e desfaz a marca do clique; `needs-confirmation` conta como recusa. A continuação nunca move o foco.

## SCR-WEB-009 — Story step

- **Estratégia e fonte:** code-native; esta seção é o design dos estados novos. A tela é a da FEAT-009, com os estados da FEAT-010 e da FEAT-011.
- **Composição:** no `roll-card`, os chips de concessão entram na linha de efeitos ([grant-chips](#grant-chips)), e a vaga de idioma concedida pela entrada vigente, com a vaga do nome abaixo, entra como uma `subdecision` logo abaixo da coluna de resultado, na largura do corpo do cartão ([language-open](#language-open)). Essas vagas saem da lista de pendências não-tabela do `TablesStep` (a da FEAT-009, item 4), onde a T3 as põe com o texto provisório.
- **Dados** (technical-design §3.2, §3.4): `entry.grants` para os chips; as vagas cuja `parentKey` é a vaga `table` do cartão (`choose-entity` com `of: 'language'`) e, abaixo, a vaga `name` filha dela; `slot.options` com `owned`, `typed` e a procedência; `session.decide(key, id)`, `session.write(key, text)` e `session.clear(key)`; `decisions[key].logged` para a marca do clique.
- **Conformidade:** `subdecision`, `range-grid` (com o estado "already yours"), `text-input` com a Validação e o estado "error" (emenda D-ERR), `button-primary`, `button-secondary`, `effect-chip` e `source-badge`, como o `design.md` §4 os define. O `range-grid` aqui escolhe uma entidade, não uma faixa: cada botão traz o nome e o selo da opção, sem faixa, porque a vaga não é tabela; o resto (botão, colunas, marca, "already yours" desabilitado, `data-focus-ring`) é o do componente e o da [Grade](../FEAT-009-decide-a-table/ui-design.md#grade) da FEAT-009. Sem token nem componente novo. O `range-grid` de entidade é a variante do `design.md` §4 desde `ddb3340` ([escalação aplicada](#escalações-e-pendências)).

### grant-chips

Concessões da `EntryView` vigente (`entry.grants`), como `effect-chip`, na mesma linha dos efeitos, depois deles, na ordem das concessões (FR-DEC-010; FR-STEP-015):

- `language`, vaga aberta: "Language +1 (choose)" (`design.md` §4). Com a vaga decidida: "Language +1 ({Idioma})" ("Language +1 (Elvish)"), como o efeito com dado decidido troca "+1d6" pelo total (FEAT-009, effect-decided). Num idioma de nome digitado, sempre o nome do idioma ("Language +1 (Secret Language)"), nunca o nome digitado, que aparece na vaga do nome;
- `profession`: "Profession +1 ({nome})" ("Profession +1 (Artisan)"). A profissão não abre vaga (D10); o ofício "any one" e o renomear são da FEAT-032.

Os chips aparecem onde a coluna de resultado aparece (Roll, Choose e, abaixo do formulário, Write) e nas colunas Current e New do diálogo ([by-language](#by-language)). A escrita não concede nada (FEAT-010 D6): sem chips.

### language-open

Começa quando o snapshot mostra, sob a entrada vigente da tabela, a vaga de idioma sem decisão (Choose 13, Roll que cai em 13, Roll all, ou a volta da 13 sem escolha guardada).

```
┌ subdecision (tracejada) ──────────────────────────────────────────┐
│ Extra language                                                     │  ← .typography-label (a pergunta)
│ [ Common Tongue CORE p.10 · already yours ] [ Dark Speech CORE p.10 ] │  ← range-grid (radiogroup)
│ [ Dwarfish CORE p.10 · already yours ]      [ Elvish CORE p.10 ]   │
│ [ High Archaic CORE p.10 ] [ Trollish CORE p.10 ]                  │
│ [ Secret Language CORE p.10 ] [ Dead Languages CORE p.10 ]         │
│ Or decide later: it stays in Open decisions.                       │  ← .typography-meta
└────────────────────────────────────────────────────────────────────┘
```

- **Lugar:** abaixo da coluna de resultado, `--space-3` acima, na largura do corpo do cartão: no segmento Roll, abaixo da linha da caixa de valor com a coluna; no Choose, abaixo da coluna, que fica abaixo da grade da tabela; no Write, abaixo da coluna mostrada sob o formulário. Uma caixa por vaga de idioma da entrada, na ordem de `view.slots` (no MVP, uma).
- **Caixa:** `subdecision` (`design.md` §4): `div` com borda `--border-width-default` tracejada `--color-border-control`, `--radius-md`, padding `--space-3` `--space-4`, `id` = `slotElementId(key)` e `tabindex="-1"` (alvo do atalho `?slot=`, FR-FLOW-011). Não é `region` nem leva `aria-labelledby` (C1: o `card()` dos testes).
- **Pergunta:** `p` em `.typography-label`, "Extra language", o rótulo de pendência da vaga ([open-decision-labels](#open-decision-labels)), como a da `roll-effect` (FEAT-009) e a do Size (FEAT-007).
- **Opções:** `RadioGroup` do React Aria com o visual do `range-grid`, `--space-2` abaixo da pergunta, valor controlado pelo snapshot (nada marcado aqui), nome do grupo por `aria-labelledby` na pergunta ("Extra language"; C9). Um `Radio` por opção de `slot.options`, na ordem do pacote (a da p.10), com `data-focus-ring` no rótulo:
  - conteúdo em linha com quebra (`flex-wrap`, gap `--space-1-5`): o nome em `.typography-body` e o `source-badge` da opção ("CORE p.10"; `design.md` §7, selo em toda opção);
  - nome acessível pelo conteúdo, "Elvish CORE p.10", composto por `aria-labelledby` no nome e no selo;
  - **"already yours"** (FR-DEC-013; `owned`): o botão desabilitado (`isDisabled`; `--opacity-disabled`, `cursor: not-allowed`), com " · already yours" em `.typography-meta` depois do selo, ligado ao `Radio` por `aria-describedby` (P31; C9: o motivo fica fora do nome). Fora da ordem do Tab e pulado pelas setas; o texto é lido na leitura da página;
  - os dois idiomas de nome digitado (`typed`: Secret Language e Dead Languages) **nunca** ficam desabilitados (D3), mesmo que o personagem já tenha um;
  - colunas, botão, hover e alvos do `range-grid` (FEAT-009, [Grade](../FEAT-009-decide-a-table/ui-design.md#grade)): 2 colunas abaixo de `--bp-md`, 3 de `--bp-md` a `--bp-below-xl`, 4 de `--bp-xl` em diante, no máximo 3 em ponteiro grosso; gap `--space-2`.
- **Rodapé:** `.typography-meta` "Or decide later: it stays in Open decisions." (o texto da `roll-effect` e do Size).
- **Escolher** decide no clique ou nas setas, sem prévia, como a grade da tabela (D5 da FEAT-009): `session.decide(key, id)`. O mesmo valor não chama comando (D13 da FEAT-009).
- **Foco:** fica no `radio` acionado (o React Aria o põe lá); nenhum foco programático, nenhuma marca, como o [chosen](../FEAT-009-decide-a-table/ui-design.md#chosen) da FEAT-009. A caixa aparecer não move o foco.
- **Escolha gravada que é `owned`** (só por documento de outra versão do pacote ou importado; AC-6): a opção aparece marcada e desabilitada, com "already yours"; a validade não muda (D9; P7).

### language-decided

Começa quando o snapshot mostra a vaga de idioma com valor.

- A opção escolhida marcada como a entrada da grade da tabela: borda `--border-width-selected` `--color-border-strong` e ícone `check` (`--size-icon-sm`) antes do nome.
- **Idioma com nome** (não `typed`): a caixa passa de tracejada a sólida (`--color-border-divider`), como o Size e a `roll-effect` decididos, e o rodapé dá lugar a "Decided." em `.typography-meta` (o texto do Size decidido, FEAT-007).
- **Idioma de nome digitado** (`typed`): a caixa continua tracejada, e a vaga do nome aparece dentro dela, abaixo da grade ([name-open](#name-open)). O rodapé "Or decide later: …" fica até o nome ser decidido.
- O chip passa a "Language +1 ({Idioma})" ([grant-chips](#grant-chips)); o resumo vivo mostra o idioma em "Gained so far" quando ele entra em `gained.languages` (o `typed`, só com o nome; [gained-so-far](#gained-so-far)); a etapa Professions & languages o lista.

### language-switch

Escolher outra opção com a vaga decidida é substituição na própria vaga (D40 (4); technical-design §3.3):

| Situação | O que acontece |
| :-- | :-- |
| sem nome decidido (idioma com nome, ou `typed` sem nome) | aplica direto, sem diálogo: o snapshot mostra a opção nova marcada; a vaga do nome aberta, se havia, some com o `typed` |
| `typed` com o nome decidido, para outro idioma | o diálogo abre ([by-language](#by-language)), com o nome em "Will be set aside" |
| volta ao `typed` cujo nome está guardado | o diálogo só de restauração, com o nome em "Will be restored" |

- **Foco:** aplicado direto, fica no `radio` acionado. No diálogo, o foco volta ao `radio` acionado pelo `opener` da moldura: no Keep, sem marca (a grade continua no idioma atual, pelo snapshot); no Apply, agora marcado ([applied-language](#applied-language)).

### name-open

A vaga `name` aberta (D7), dentro da caixa da vaga de idioma, `--space-3` abaixo da grade, com `id` = `slotElementId(key da vaga do nome)` e `tabindex="-1"` (alvo do `?slot=` da pendência do nome):

```
Secret Language name                                  ← <label> .typography-label
┌──────────────────────────────────────┐
│                                      │                ← text-input
└──────────────────────────────────────┘
Type its name, as you and your GM decide. Up to 100 characters.   ← ajuda .typography-meta
[ Use this name ]                                     ← button-primary
```

- **Campo:** `form` com `TextField` e `Input` do React Aria, `text-input` do `design.md` §4: altura `--size-control` (`--size-touch-target` em ponteiro grosso), fundo `--color-background-surface`, borda `--border-width-default` `--color-border-control`, `--radius-md`, texto `.typography-body-lg`, padding `0` `--space-3`, largura total da caixa. Rótulo visível por `<label>`, "{Idioma} name" ("Secret Language name"; C9); ajuda abaixo, ligada por `aria-describedby`. Sem placeholder.
- **Limite (D7):** `maxLength={100}` no campo; a ajuda diz o limite. Com 100 caracteres no campo, a ajuda ganha "You've reached the limit. Text past 100 characters isn't kept." (não é erro), como o Write (FEAT-010).
- **Ação:** `button-primary` "Use this name", `--space-3` abaixo da ajuda, alinhado à esquerda: a área de decisão do nome tem a sua ação principal, como "Roll 1d6" na `roll-effect`. Enter no campo envia o formulário, como no Enter result (campo de uma linha). Põe a marca do clique (`logged` da vaga do nome no momento) e chama `session.write(key, texto)` com o texto como está; o comando apara (D7).
- **Rascunho:** estado local da caixa; esvazia quando o snapshot mostra um nome gravado; some com a vaga.
- **Aplicado** (a vaga do nome nunca tem filhas, então nunca abre o diálogo): o snapshot mostra outro `logged` em `decisions[key]`, e o estado passa a [name-decided](#name-decided), com o foco no nome ([Destinos de foco](#destinos-de-foco)).

### name-refused

Recusa do `write` na vaga do nome. O snapshot não muda; o estado aparece pela continuação, só nessa recusa e só se nenhuma ação veio depois do clique (DEF-006), como o [write-refused](../FEAT-010-write-and-roll-all/ui-design.md#write-refused):

- `empty-text` (vazio ou só espaços): "Type a name first. Spaces alone don't count.";
- `invalid-value` (mais de 100 caracteres depois de aparar): "Use a name of 100 characters or fewer." O `maxLength` impede esse caso pela tela; a mensagem é a defesa, para a recusa do comando;
- erro do `text-input` (`design.md` §4): borda `--color-state-danger`, mensagem em `.typography-meta` `--color-state-danger` com ícone `circle-alert` (`--size-icon-sm`), abaixo da ajuda, `aria-describedby` e `aria-invalid="true"` no campo (`FieldError` com `validationBehavior="aria"`);
- **anúncio (D-ERR):** a mensagem aparece numa região `aria-live="polite"` que já está no formulário desde que ele abre. Pelo clique, o foco fica em "Use this name"; pela tecla Enter, fica no campo. O campo mantém o texto. A mensagem some na próxima edição.

### name-decided

Começa quando o snapshot mostra a vaga do nome com valor (`written`):

```
Secret Language name                                  ← .typography-label (um p, não <label>)
Thieves' Hand                                         ← .typography-body
[ Change name ]  [ Undo name ]                        ← button-secondary, button-secondary
Decided.                                              ← rodapé da caixa, que fica sólida
```

- bloco do nome com `id` = `{slotElementId(key do nome)}-result` e `tabindex="-1"` (destino do foco), lido a partir do rótulo ("Secret Language name Thieves' Hand"); o nome com `overflow-wrap: anywhere` (100 caracteres sem espaço quebram na largura da caixa);
- linha de ações, `--space-3` acima, com `flex-wrap` e gap `--space-2`: `button-secondary` "Change name" ([name-again](#name-again)) e `button-secondary` "Undo name" ([name-undone](#name-undone)). Secundários: a decisão já existe (FEAT-011, "Reroll");
- com o idioma e o nome decididos, a caixa fica sólida e o rodapé passa a "Decided." ([language-decided](#language-decided));
- não usa as classes `.roll-result__column`, `.roll-result__calc` nem `.roll-result__entry`, que os ajudantes de `e2e/` leem por cartão.

### name-again

"Change name" troca o bloco pelo formulário do [name-open](#name-open), no lugar (D34), como o [write-again](../FEAT-010-write-and-roll-all/ui-design.md#write-again):

- o campo com o nome atual, o foco nele e o cursor no fim;
- `button-primary` "Use this name" e `button-secondary` "Cancel", lado a lado, com `flex-wrap`;
- "Cancel" volta ao [name-decided](#name-decided) sem gravar, com o foco em "Change name";
- o mesmo nome depois de aparar não chama o comando: fecha como "Cancel" (D13 da FEAT-009; D5 da FEAT-010);
- outro nome: `session.write` substitui (o anterior vai ao log como `undone`); o snapshot mostra outro `logged`, o formulário fecha, e o foco vai ao bloco do nome;
- vazio ou acima do limite: [name-refused](#name-refused), com o formulário aberto.

### name-undone

"Undo name" põe a marca do clique e chama `session.clear(key)` (technical-design §3.3; nunca abre o diálogo). Começa quando o snapshot mostra a vaga do nome sem decisão:

- volta o [name-open](#name-open), com o campo vazio; a caixa volta a tracejada, com o rodapé "Or decide later: …"; a pendência volta a Open decisions, ao contador da Story e à lista da Professions & languages; o idioma sai de "Gained so far" e da lista;
- **foco:** no campo do nome, no quadro seguinte (a marca é consumida quando o `logged` de `decisions[key]` muda). O leitor de tela lê o rótulo e a ajuda.
- O verbo segue o "Undo adjustment" da FEAT-008 e o "Apply undo" da FEAT-011 (`design.md` §6: "undone" é o valor tirado da própria vaga).

### roll-all-grant

O Roll all sorteia a Background em 13 (AC-9). A vaga de idioma não é rolada (`rollAllKeys` só tem vagas `table`), então ela abre pelo snapshot, junto do [roll-all-applied](../FEAT-010-write-and-roll-all/ui-design.md#roll-all-applied):

- o cartão da Background entra no rolled com o chip "Language +1 (choose)" e a caixa do [language-open](#language-open);
- a linha do Roll all passa ao roll-all-none: o botão desabilitado e "Every table in this step has a result.", que continua verdadeiro (toda tabela tem resultado) e recebe o foco (P1 = A da FEAT-010). O motivo não muda;
- os contadores mostram "6 of 7 decided" e "1 open"; a Story fica aberta, e Open decisions lista "Extra language";
- **o anúncio ganha uma frase no fim** quando, depois da aplicação, a etapa ainda tem pendências: "Still open in this step: {títulos}." ("Rolled 6 tables. … Dwarf Background: 13. … Still open in this step: Extra language."). Sem ela, o anúncio e o motivo diriam só que as tabelas estão decididas, e quem não vê a tela não saberia da escolha nova. Títulos pelos rótulos de pendência, na ordem das vagas, unidos por vírgula. Sem pendência, a frase não aparece. Depois do Apply do diálogo `roll-all`, continua sem anúncio (FEAT-010).

- **Teclado:** por cartão, depois da coluna de resultado e da linha de ações dela: a grade de idiomas (setas; os desabilitados pulados) → o campo do nome → "Use this name" (→ "Cancel"), ou "Change name" → "Undo name" → próximo cartão.
- **Notas responsivas:**
  - a caixa fica na largura do corpo do cartão em todo tamanho; a 320 px, 2 colunas de cerca de 107 px, com o nome e o selo quebrando em duas linhas dentro do botão ("Secret / Language", "CORE p.10");
  - campo e ações em largura total, empilhados; ações com `flex-wrap`;
  - o nome digitado, nos chips nunca, no bloco do nome, no diálogo, no resumo e na lista da etapa, com `overflow-wrap: anywhere`;
  - nada entra na região fixa do celular (Back e Next ficam sós nela).
  - **Medida (C17), para a T7:** em `e2e/languages.spec.ts`, nos projetos de celular, a 320 px (`setViewportSize`), com o Secret Language e um nome inventado de 100 caracteres sem espaço: todo elemento do cartão da Dwarf Background, do `main` da Professions & languages e do resumo aberto tem `getBoundingClientRect().left ≥ 0` e `right ≤ innerWidth`, e `scrollWidth ≤ clientWidth`.
- **Anel de foco (C18):** as opções da grade de idiomas desenham o anel no rótulo (`data-focus-ring`), como a grade da tabela. Para a T6: um caso no `e2e/builder-dock.spec.ts`, a 320 e a 412 px, com a Background 13: Tab até uma opção de idioma parcialmente sob a região fixa a leva inteira para cima dela. O campo e os botões desenham o anel no próprio elemento.
- **Decisões:**
  - **A subdecisão abaixo da coluna de resultado, na largura do cartão.** Motivo: a 320 px, ao lado da caixa de valor de 72 px, a coluna tem cerca de 138 px úteis, e a grade teria colunas de 65 px, que quebrariam os nomes no meio da palavra; e a coluna recebe o foco depois de Roll e Reroll, e o leitor de tela leria a grade inteira junto do resultado. Alternativa rejeitada: dentro da coluna, como a `roll-effect` (FEAT-009, effect-open), que é uma caixa de dois botões.
  - **`range-grid`, não `select` nem `segmented-control`.** Motivo: o `range-grid` é o controle do `design.md` §4 com o estado "already yours"; oito opções passam do limite do `segmented-control` (2 a 4). Alternativa rejeitada: `select`, como o wireframe (referência, não autoridade), que não tem o estado e esconderia o motivo até abrir a lista.
  - **Decidir no clique, foco no `radio`.** Precedente: a grade da tabela (FEAT-009 D5 e chosen). Alternativa rejeitada: levar o foco ao campo do nome ao escolher um `typed`, que tiraria o foco do grupo enquanto a pessoa percorre as opções com as setas.
  - **Chip com o idioma escolhido.** Precedente: o efeito com dado decidido (FEAT-009). Alternativa rejeitada: o chip fixo "Language +1 (choose)".

## SCR-WEB-010 — Professions & languages step

- **Estratégia e fonte:** code-native; esta seção é o design. Até aqui a etapa caía no `FallbackStep`.
- **Composição:** a moldura da FEAT-007 com o corpo da etapa, escolhido pela `step.fields` (D12; ADR-003 §6), nesta ordem:
  1. `step-header` ([Cabeçalho](#cabeçalho-da-professions--languages));
  2. alertas da moldura;
  3. um `sheet-field` por campo de `step.fields`, na ordem do pacote (`professions`, `languages`), empilhados com `--space-3`;
  4. as pendências desta etapa, se houver, como no `FallbackStep` (a `language-or-profession` do Human; [human](#human));
  5. Back e Next.
- **Dados** (technical-design §3.4): `step.fields`; `summary.gained.languages` (`name`, `typed`, `abilities`, `origins`); `summary.gained.professions`; `view.openDecisions` com `of: 'language'` ou `kind: 'name'` e `stepId` de outra etapa (`from`, `entity`); `href.builder` com `?slot=` (FR-FLOW-011); `pendingIn` da etapa.
- **Conformidade:** `step-header`, `pill-counter`, `sheet-field` (sem o "+", que é do Edit sheet), `link` e a caixa tracejada de pendência (`design.md` §8), como o `design.md` §4 os define. Sem token nem componente novo. A linha da SCR-WEB-010 na `ux-foundations.md` descreve a tela inteira, com as vagas de profissão; esta feature desenha a parte dos idiomas e das profissões ganhas, e o resto fica nos `gaps` do manifesto (FEAT-032). Sem escalação.

### Cabeçalho da Professions & languages

- **Eyebrow:** "STEP 4 OF 8", sem regime: a etapa não tem `regime` no pacote, e nada se decide nela nesta feature (salvo o Human). A FEAT-032 dá o regime com as vagas.
- **`h1`:** "What languages and professions does your character have?"
- **Linha de regra:** "Your ancestry and some of your story results give you languages and professions. Each one shows where it came from." + `source-badge` `CORE p.23`.
- **Contadores** (P29; FR-FLOW-009):
  - os da etapa, como hoje: "Chosen {d} of {t}" e "{n} open", só com vagas nela (o Human, com a `language-or-profession`);
  - **idiomas pendentes de outra etapa:** um `pill-counter` pendente por etapa de origem, "{n} {language|languages} still open in {Step}" ("1 language still open in Story"), contando as pendências de `view.openDecisions` com `of: 'language'` ou `kind: 'name'` e `stepId` dessa etapa. A vaga do nome conta como idioma pendente: o idioma só entra na lista com o nome.
  - com o Dwarf, sem nada pendente, nenhum contador (a etapa não tem vagas nesta feature).
- **Decisão: pílula própria, com a etapa no texto.** Motivo: os contadores da etapa contam só as vagas dela (FEAT-007, chosen), e o "{n} open" deve bater com o mapa; a pílula diz onde o idioma se resolve, como o wireframe ("1 language from Background still open"). Alternativa rejeitada: somar o idioma no "{n} open" da etapa, que contaria a mesma pendência em duas etapas.

### default

Com o Dwarf (Common Tongue e Dwarfish) e a Background 13 com Elvish:

```
┌ sheet-field ──────────────────────────────────────────────┐
│ Professions                                                │  ← h2 .typography-title-sm
│ None yet.                                                  │  ← vazio, .typography-meta
│ Rolling or choosing your two starting professions isn't available yet.  ← provisório
└────────────────────────────────────────────────────────────┘
┌ sheet-field ──────────────────────────────────────────────┐
│ Languages                                                  │
│ Common Tongue                                              │  ← .typography-body
│ Speak                                                      │  ← .typography-meta
│ Dwarf                                                      │  ← .typography-caption muted
│ ─────────                                                  │
│ Dwarfish                                                   │
│ Speak, read and write                                      │
│ Dwarf                                                      │
│ ─────────                                                  │
│ Elvish                                                     │
│ Speak                                                      │
│ Dwarf Background 13                                        │
└────────────────────────────────────────────────────────────┘
```

- **Cada `sheet-field`:** `section` com `aria-labelledby` no título (papel `region`, nome "Professions" ou "Languages"), `card` padrão; título `h2` em `.typography-title-sm`; a lista é um `ul` com `aria-labelledby` no `h2` (C9); linhas com `--space-2` de padding vertical, separadas por `--border-width-default` `--color-border-divider`.
- **Linha de idioma** (FR-STEP-020), na ordem de `gained.languages` (os da ancestralidade, depois os de resultado, na ordem das vagas):
  1. o nome em `.typography-body`; no idioma de nome digitado, o nome digitado e, depois, " · {Idioma}" em `.typography-meta` ("Thieves' Hand · Secret Language"; D3: distinguidos pelo idioma e pelo nome), com `overflow-wrap: anywhere`;
  2. o que faz, em `.typography-meta`, na ordem fala, leitura, escrita: "Speak", "Speak and read", "Speak and write", "Speak, read and write" (e, sem fala, "Read", "Read and write", "Write");
  3. a origem em `.typography-caption` `--color-text-muted`, como no `sheet-field`: a ancestralidade pelo nome ("Dwarf"); o resultado pela tabela e a faixa ("Dwarf Background 13", "Dwarf Background 9–10"). Com mais de uma origem (D14), cada uma com o que dá, entre parênteses, unidas por vírgula: "Dwarf (speak), Dwarf Background 13 (speak)".
- O leitor de tela lê a linha na ordem visual ("Elvish Speak Dwarf Background 13"), sem `aria-label`.

### language-pending

Uma linha por pendência de idioma de outra etapa (FR-STEP-021; UC-007 4a), depois dos idiomas ganhos, no mesmo `ul`, na ordem de `view.openDecisions`:

```
┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐
  Extra language                                           ← .typography-label
  Not chosen yet. From Dwarf Background 13.  Choose it in Story   ← .typography-meta + link
└ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘
```

- caixa tracejada de pendência (`--border-width-default` tracejada `--color-border-control`, `--radius-md`, padding `--space-3`), como as de Open decisions e do `subdecision`;
- título: o rótulo de pendência ([open-decision-labels](#open-decision-labels)): "Extra language" ou "{Idioma} name";
- abaixo, em `.typography-meta`: "Not chosen yet. From {tabela} {faixa}." na vaga de idioma; "Not named yet. From {tabela} {faixa}." na do nome (`from`); depois, o `link`: "Choose it in {Step}" ou "Name it in {Step}", para `href.builder(id, slug, key)` com `?slot=` (FR-FLOW-011). A etapa abre, rola até a caixa da vaga (ou o bloco do nome) e põe o foco nela, pela regra da moldura;
- nome acessível do link pelo texto (C9). Com duas pendências na mesma etapa, os links têm o mesmo nome; o conteúdo do MVP tem uma concessão de idioma por personagem.
- **Decisão: link, não botão nem a caixa inteira clicável.** Precedente: "Go to {Step}" do Decide now (FEAT-007, FEAT-009). Alternativa rejeitada: a linha inteira como link, como em Open decisions, que juntaria título, estado e destino num nome longo.

### professions

Lista de profissões (FR-STEP-015), na ordem de `gained.professions`:

- linha: o nome em `.typography-body` ("Artisan") e a origem em `.typography-caption` `--color-text-muted` ("Dwarf Background 12");
- sem selo de página na linha: a página é a da entrada da tabela, e a origem já diz de onde veio; a lista é de campo da ficha (`sheet-field`), não de opção;
- **no lugar das vagas de profissão** (FEAT-032): abaixo da lista (ou do vazio), sempre, em `.typography-meta` `--color-text-secondary`: "Rolling or choosing your two starting professions isn't available yet." **Texto provisório**, como o da etapa sem tela própria (FEAT-007): a FEAT-032 o retira ao pôr as vagas. Sem segmentos, grade nem botões de profissão.

### empty

- Profissões sem nenhuma: "None yet." em `.typography-meta` (`sheet-field`, vazio), seguido do provisório acima.
- Idiomas sem nenhum (só com pacote fictício: toda ancestralidade do core dá o Common Tongue): "None yet. Your ancestry gives you your first languages." Com pendência, a linha pendente vem depois.

### human

Com o Human (AC-12): a lista de idiomas com "Common Tongue" · "Speak" · "Human"; profissões vazias, com o provisório; e, depois dos dois `sheet-field`, a pendência da etapa (`language-or-profession`) pela lista do `FallbackStep`, com "Extra language or profession" e o texto provisório da FEAT-007 ("You can't make this choice here yet. It stays in Open decisions."), até a FEAT-016. Cabeçalho: "Chosen 0 of 1" e "1 open".

### save-failed · loading · error

Os da moldura da FEAT-007, sem mudança.

- **Teclado:** cabeçalho → os links "Choose it in …" / "Name it in …" → Back → Next. As linhas não recebem foco.
- **Notas responsivas:** `sheet-field` em largura total em todo tamanho, padding de card `--space-4` no celular; linhas em coluna; nada na região fixa. Reflow a 320 px sem rolagem horizontal, com o nome digitado quebrando (`overflow-wrap: anywhere`) e o texto da linha pendente quebrando antes do link (medida da T7, [SCR-WEB-009](#roll-all-grant)).
- **Anel de foco (C18):** nenhum controle novo o desenha num contêiner; nenhum caso novo no `builder-dock.spec.ts` para esta tela.

## SCR-WEB-007 — Impact dialog

- **Estratégia e fonte:** code-native; esta seção acrescenta a variante da troca de idioma e as linhas das vagas novas ao diálogo da FEAT-011 e da FEAT-010, sem mudar estrutura, foco ao abrir, Esc, notas, listas nem responsivo.
- **Dados:** `snapshot.pending` com `kind: 'decide'` e `impact.change` numa `choose-entity` com `of: 'language'`; `ImpactItem.slot` das vagas de idioma e do nome; a entrada `decision` do log para as linhas sem vaga.
- **Conformidade:** as colunas Current × New e as ações "Keep current …" / "Apply …" pelo objeto da vaga (FEAT-011). Sem token nem componente novo.

### by-language

Troca do idioma com o nome decidido (`typed` → outro), ou a volta ao `typed` com o nome guardado (só restauração):

- **Título:** "Change your extra language from {atual} to {novo}?" ("Change your extra language from Secret Language to Elvish?"); vaga aberta antes: "Change your extra language to {novo}?";
- **Current × New:** o nome do idioma em `.typography-title-sm` + `source-badge` da opção, como a ancestralidade (FEAT-011);
- **Listas:** "Will be set aside" com a [linha do nome](#language-lines) e a nota da D40; na volta, "Will be restored" com ela;
- **Ações:** "Keep current language" · "Apply new language";
- **Keep** e **Apply**: [applied-language](#applied-language).

**Choose → Choose da tabela com a vaga de idioma decidida** (AC-8, AC-14; "Change Dwarf Background from 13 to 2?"): a variante da FEAT-011, sem texto novo. Current mostra os chips da entrada atual pela visão de antes ("Language +1 (Elvish)"); New, os da nova pela visão de depois. "Will be set aside" traz "Extra language: Elvish" e, com o `typed` nomeado, também a linha do nome, com "depends on Extra language". A volta à 13 é só restauração, com as mesmas linhas em "Will be restored".

**A vaga do nome nunca é a mudança:** `write` e `clear` nela não abrem o diálogo (ela não tem filhas; technical-design §3.3). Se abrissem (pacote fictício), a coluna seria o nome em `.typography-body`, com as regras de quebra da [written-line](../FEAT-010-write-and-roll-all/ui-design.md#written-line), sem o "Written".

### language-lines

A [linha de decisão](../FEAT-011-upstream-change/ui-design.md#linha-de-decisão) das vagas novas, em "Will be set aside", "Will be restored", "Stays as it is" e no [open-notice](../FEAT-011-upstream-change/ui-design.md#open-notice):

- **vaga de idioma:** "{título}: {valor}", "Extra language: Elvish", com o valor em `.typography-badge` e sem modo (é escolha, não resultado);
- **vaga do nome:** a forma da [written-line](../FEAT-010-write-and-roll-all/ui-design.md#written-line) sem o modo: na primeira linha, o título em `.typography-body` ("Secret Language name"); abaixo, o nome em `.typography-body`, `overflow-wrap: anywhere`. O `.typography-badge` (mono, uma linha) não serve para texto digitado;
- **"depends on Extra language"** na linha do nome quando a mudança é a da tabela (dependente transitivo; regra da FEAT-011);
- **vindas do log** (suspensa sem vaga): a escolha do idioma (`slotKind: 'choose-entity'` com `origin` de tabela) tem o título "Extra language" e o valor `result.entity.name`; o nome (`slotKind: 'name'`) tem o título "{subject.name} name" e o texto de `result.text`, sem modo. A ancestralidade continua com o título da etapa.

### applied-language

Linhas que se acrescentam à tabela do [applied](../FEAT-011-upstream-change/ui-design.md#applied) da FEAT-011 (`appliedTarget` do `Builder.tsx`):

| Variante | Destino do foco no Apply | No Keep |
| :-- | :-- | :-- |
| troca do idioma (`decide` na `choose-entity` de idioma) | o `radio` do idioma novo, agora marcado: o `opener`. O `appliedTarget` devolve `null` para a `choose-entity` com `of: 'language'`; o `h2` do detalhe fica só para a ancestralidade | o `opener`, o `radio` acionado, sem marca |
| Choose → Choose da tabela com a vaga de idioma decidida | a entrada acionada da grade, agora marcada, pelo `opener` (a regra da FEAT-011; AC-14) | o `opener`, a entrada acionada; a grade fica na 13, e a caixa do idioma continua |

- **Decisão: o destino da troca de idioma é o `opener`.** Precedente: o Choose → Choose da FEAT-011 (a entrada acionada da grade, agora marcada). Alternativas rejeitadas: o `h2` do detalhe da ancestralidade (não existe na Story); a caixa da vaga (o foco sairia do grupo de opções que a pessoa usou).

## SCR-WEB-003 — Ancestry step

- **Estratégia e fonte:** code-native. A tela é a da FEAT-007 com o Decide now da FEAT-009; esta seção troca a linha agrupada do [decide-now-tables](../FEAT-009-decide-a-table/ui-design.md#decide-now-tables) quando a etapa tem pendências abaixo das tabelas.
- **Dados:** `view.slots`: as vagas `table` concedidas pela ancestralidade numa etapa e as vagas obrigatórias sem decisão dessa etapa cuja chave descende de uma delas (`{chave da tabela}=…`), na ordem das vagas.
- **Conformidade:** sem componente nem token novo.

### decide-now-open

Com a Background 13 sem idioma, a linha agrupada dizia "6 of 6 decided." com a Story aberta. Passa a:

- "{d} of {n} decided." e, quando há pendência descendente das tabelas nessa etapa, mais " Also open: {títulos}." (rótulos de pendência, na ordem das vagas, unidos por vírgula): "6 of 6 decided. Also open: Extra language. Go to Story";
- o `link` "Go to {Step}" com `?slot=` da primeira tabela sem decisão; sem ela, da primeira pendência descendente; sem nenhuma, sem `?slot=`. Com a 13 sem idioma, o link abre a Story na caixa da vaga de idioma, com o foco nela;
- vale para toda pendência descendente: a `roll-effect` aberta (pacote fictício) também entra ("Also open: Insanity 1d6.").
- **Decisão: uma frase a mais na linha, sem mudar a contagem.** Motivo: a linha conta tabelas ("6 tables in Story"), e a contagem mudaria o sentido; a frase diz o que falta, e o atalho leva a ela. Alternativas rejeitadas: contar a vaga como mais uma ("6 of 7 decided") numa linha que diz "6 tables"; manter a linha como está, que diz "decided" com a Story aberta.
- **C7:** o único teste que lê a linha é `Builder.test.tsx:1226` (pacote fictício Gnome, "1 of 5 decided. Go to Story", com a Gnome Age em 3–7, sem efeito nem concessão): não muda. Nenhum E2E a lê (`ancestry.spec.ts:193`, `getByText('Decided.')`, roda com o Human, sem vaga `table`).

## Moldura do construtor

Acréscimos à [Builder frame](../FEAT-007-ancestry-step-map-live-summary/ui-design.md#builder-frame), valendo em qualquer etapa.

### open-decision-labels

Rótulos de pendência (o `decisionTitle` e o "onde se resolve"), que valem em Open decisions, nas caixas da Story, na lista da Professions & languages, no Decide now, no anúncio do Roll all e no diálogo:

| Vaga | Título | Onde |
| :-- | :-- | :-- |
| `choose-entity`, `of: 'ancestry'` | "Ancestry" (sem mudança) | "{Step}" |
| `choose-entity`, `of: 'language'` | "Extra language" | "{Step} · {tabela} {faixa}" ("Story · Dwarf Background 13"), pelo `from` |
| `name` | "{Idioma} name" ("Secret Language name"), pelo `entity` | "{Step} · {tabela} {faixa}", pelo `from` (o da mãe) |

A faixa com travessão ("Dwarf Background 9–10"). Com `from`, o "onde" usa ele no lugar do `source`.

### gained-so-far

A linha de idiomas de "Gained so far" do `live-summary` passa a mostrar todos os de `gained.languages`, na ordem dela: "{Idioma} ({fala, leitura, escrita})", unidos por vírgula ("Common Tongue (speak), Dwarfish (speak, read, write), Elvish (speak)"). O de nome digitado: "{nome} · {Idioma} ({…})" ("Thieves' Hand · Secret Language (speak)"), só depois de nomeado. Texto com `overflow-wrap: anywhere`.

- **Decisão: sem a origem no resumo.** Motivo: a FR-STEP-020 fica atendida pela lista da etapa; o resumo é compacto (280 px), e a origem repetiria a da lista. Alternativa rejeitada: "Elvish (speak · Dwarf Background 13)".
- Profissões no resumo e na ficha ficam com a FEAT-018.

### open-notice-languages

O [open-notice](../FEAT-011-upstream-change/ui-design.md#open-notice) da FEAT-011 mostra a escolha do idioma e o nome pelas [language-lines](#language-lines), também as vindas do log. Sem texto novo.

## Destinos de foco

Depois de cada comando desta feature (C2: a marca é posta no clique e consumida no efeito sobre o snapshot; a continuação só a desfaz numa recusa):

| Comando | Destino | Quando |
| :-- | :-- | :-- |
| escolher o idioma, aplicado direto | nenhum foco programático: fica no `radio` acionado | — |
| "Use this name" (nome novo ou trocado) | o bloco do nome (`{slotElementId}-result`, `tabindex="-1"`) | quando o snapshot mostra outro `logged` na vaga do nome |
| "Cancel" do name-again, ou o mesmo nome | "Change name" | ao fechar o formulário |
| "Undo name" | o campo do nome, vazio | quando o `logged` da vaga do nome muda (a vaga fica sem decisão) |
| recusa do nome | onde estava: "Use this name" pelo clique, o campo pela tecla Enter | — |
| Apply ou Keep da troca de idioma | o `opener` (o `radio` acionado) | no quadro seguinte ao fechamento |
| Apply ou Keep do Choose → Choose da tabela | o `opener` (a entrada acionada da grade; AC-14) | no quadro seguinte ao fechamento |
| Roll all com a Background em 13 | a frase do motivo, como na FEAT-010 | quando o snapshot mostra todas as chaves roladas |
| "Choose it in Story" / "Name it in Story" | a caixa da vaga de idioma / o bloco do nome, pelo `?slot=` | ao abrir a etapa (FR-FLOW-011) |

O fim da gravação nunca move o foco.

## Decisões entre telas

- **"Extra language" é o rótulo da vaga de idioma** em toda a interface (pergunta, Open decisions, linha pendente, diálogo, Decide now, anúncio). O chip "Language +1 (choose)" é o efeito no resultado, como no `design.md` §4.
- **A origem de um resultado é "{tabela} {faixa}"** ("Dwarf Background 13") na lista da etapa e nas pendências; o "onde se resolve" leva também a etapa ("Story · Dwarf Background 13").
- **O nome digitado nunca vai para um título nem para um chip**, como o texto escrito (FEAT-010): aparece no bloco do nome, na lista da etapa, no resumo e nas linhas do diálogo, por inteiro e quebrando.
- **"Undo" é o verbo de tirar o valor da própria vaga** (FEAT-008, FEAT-011): "Undo name".

## Textos

Fechados para a FEAT-012, revisados contra a NFR-USE-001 e o `design.md` §6 (termos da D40: "set aside", "restored", "undone"; nada de "removed", "deleted", "invalid"). `{Idioma}` é o nome do item ("Secret Language"); `{tabela} {faixa}` com travessão. Nome digitado de exemplo: "Thieves' Hand" (AC-4, inventado). Os da FEAT-007 a FEAT-011 continuam, salvo o que esta tabela troca.

**Roll-card (SCR-WEB-009)**

| Onde | Texto |
| :-- | :-- |
| Chip de idioma | aberto: "Language +1 (choose)" · decidido: "Language +1 ({Idioma})" ("Language +1 (Elvish)") |
| Chip de profissão | "Profession +1 ({nome})" ("Profession +1 (Artisan)") |
| Pergunta da subdecisão | "Extra language" |
| Opção | "{Idioma}" + selo ("Elvish" `CORE p.10`) · possuída: " · already yours" |
| Rodapé | aberta: "Or decide later: it stays in Open decisions." · tudo decidido: "Decided." |
| Campo do nome | rótulo "{Idioma} name" ("Secret Language name") · ajuda "Type its name, as you and your GM decide. Up to 100 characters." · no limite, mais: "You've reached the limit. Text past 100 characters isn't kept." |
| Ações do nome | "Use this name" · no name-again, também "Cancel" · decidido: "Change name" · "Undo name" |
| Recusas | `empty-text`: "Type a name first. Spaces alone don't count." · `invalid-value`: "Use a name of 100 characters or fewer." |
| Anúncio do Roll all, frase final | "Still open in this step: {títulos}." |

**Professions & languages (SCR-WEB-010)**

| Onde | Texto |
| :-- | :-- |
| Eyebrow | "STEP 4 OF 8" |
| Pergunta (`h1`) | "What languages and professions does your character have?" |
| Linha de regra | "Your ancestry and some of your story results give you languages and professions. Each one shows where it came from." + `CORE p.23` |
| Contador de idioma pendente | "{n} language still open in {Step}" · "{n} languages still open in {Step}" |
| Títulos | "Professions" · "Languages" |
| O que faz | "Speak" · "Speak and read" · "Speak and write" · "Speak, read and write" · "Read" · "Read and write" · "Write" |
| Origem | "{Ancestralidade}" · "{tabela} {faixa}" · várias: "{origem} ({fala, …}), {origem} ({…})" |
| Idioma digitado | "{nome} · {Idioma}" |
| Linha pendente | "Extra language" + "Not chosen yet. From {tabela} {faixa}." + "Choose it in {Step}" · "{Idioma} name" + "Not named yet. From {tabela} {faixa}." + "Name it in {Step}" |
| Vazios | profissões: "None yet." · idiomas: "None yet. Your ancestry gives you your first languages." |
| Provisório (sai na FEAT-032) | "Rolling or choosing your two starting professions isn't available yet." |

**Diálogo de impacto (SCR-WEB-007)**

| Variante | Título | Keep | Apply |
| :-- | :-- | :-- | :-- |
| Troca do idioma | "Change your extra language from {atual} to {novo}?" · vaga aberta antes: "Change your extra language to {novo}?" | "Keep current language" | "Apply new language" |

| Onde | Texto |
| :-- | :-- |
| Linha da vaga de idioma | "Extra language: {Idioma}" |
| Linha do nome | "{Idioma} name" + o nome · "depends on Extra language" |

**Moldura**

| Onde | Texto |
| :-- | :-- |
| Open decisions | "Extra language" + "{Step} · {tabela} {faixa}" · "{Idioma} name" + "{Step} · {tabela} {faixa}" |
| Gained so far | "{Idioma} ({abilities})" · "{nome} · {Idioma} ({abilities})" |
| Decide now (SCR-WEB-003) | "{d} of {n} decided." + " Also open: {títulos}." + "Go to {Step}" |

Exemplos: "Story · Dwarf Background 13" · "6 of 6 decided. Also open: Extra language. Go to Story" · "Change your extra language from Secret Language to Elvish?" · "Secret Language name" + "Thieves' Hand" + "depends on Extra language" · "1 language still open in Story".

### Nomes novos contra os localizadores do e2e/ (C1)

Conferidos todos os `getByRole`, `getByText`, `getByLabel`, `getByTitle` e `getByPlaceholder` de `e2e/` (e os `locator(...).filter({ hasText })` e as classes que os ajudantes leem) contra os nomes e textos acima, em todas as telas onde aparecem: Story, Professions & languages, Ancestry (Decide now), diálogo, Open decisions e resumo. `e2e/` não tem `getByLabel`, `getByTitle` nem `getByPlaceholder`. Lembrete: sem `exact`, o Playwright casa por substring e sem caixa.

| Localizador existente | Nome ou texto novo | Situação |
| :-- | :-- | :-- |
| `card(page, name)` = `getByRole('region', { name })` sem `exact` (`story.spec.ts:31`, `impact.spec.ts:18`, `perf.spec.ts:162`, `builder-dock.spec.ts:359`) | a caixa da subdecisão; as regiões "Professions" e "Languages" | Sem colisão: a caixa é `div` sem papel nem nome; as duas regiões novas ficam na Professions & languages, e os ajudantes só rodam na Story, com nomes de tabela. Os ajudantes não mudam. |
| `getByRole('button', { name: 'Choose Dwarf' })` (`story.spec.ts:21`, `perf.spec.ts:76`, `:155`, `ancestry.spec.ts:91`, `:196`, `builder-dock.spec.ts:327`, `leave-while-saving.spec.ts:67`) e `getByRole('radio', { name: 'Dwarf' })` (`ancestry.spec.ts:205`) | as opções "Dwarfish CORE p.10" | Sem colisão: as opções são `radio`, não botões "Choose …"; o `radio` "Dwarf" roda na Ancestry, onde a grade de idiomas não aparece. Os testes novos usam `exact: true`. |
| `grid(page, name)` = `radiogroup` "{tabela} Choose a result." sem `exact` (`story.spec.ts:33`, `impact.spec.ts:20`, `perf.spec.ts:163`) | o `radiogroup` "Extra language" | Sem colisão: o nome não contém "Choose a result.". |
| `modes(page, name)` = `radiogroup` com `{ name, exact: true }` e `getByRole('radiogroup', { name: 'Dwarf Background', exact: true })` (`builder-dock.spec.ts:346`) | "Extra language" | Sem colisão: `exact`. |
| `dialog.getByRole('listitem').filter({ hasText: 'Dwarf Background: 1 · chosen' \| 'Dwarf Age: … · rolled' \| 'Corruption' \| 'Size: 1' })` (`impact.spec.ts:133`, `:134`, `:136`, `:153`–`155`; `ancestry.spec.ts:200`) | "Extra language: Elvish", a linha do nome | Sem colisão: com a Background 1 não há vaga de idioma, e nenhuma linha nova contém esses textos. |
| `main.getByText(/^\d+ open$/)` com 0 (`story.spec.ts:194`) | "1 language still open in Story"; "Also open: …" | Sem colisão: a pílula fica na Professions & languages, o "Also open" na Ancestry, e nenhum termina em "open" sozinho com número no início (a regex é ancorada). |
| `getByText('Decided.')` (`ancestry.spec.ts:193`, Size do Human) | o rodapé "Decided." da subdecisão; "Also open: …" | Sem colisão: o rodapé fica na Story, que não está na tela; o teste roda com o Human, sem linha agrupada no Decide now. |
| `getByText('Or decide later: it stays in Open decisions.')` (`ancestry.spec.ts:110`) | o mesmo texto no rodapé da subdecisão | Sem colisão: o teste roda na Ancestry com o Human. |
| `card(page, 'Dwarf Background').locator('.effect-chip')` com `toHaveText('Corruption +1')` (`story.spec.ts:170`) | os chips de concessão | Sem colisão: a Background 1 não tem concessão. |
| `card(page, name).locator('.roll-result__calc' \| '.roll-result__entry' \| '.roll-value' \| '.roll-result__column')` (`story.spec.ts:55`, `:65`, `:69`, `:159`, `:164`, `:183`, `:184`, `:269`) | a caixa da subdecisão e o bloco do nome | Sem colisão: a caixa fica fora da coluna e não usa essas classes ([name-decided](#name-decided)). |
| `main.locator('.roll-card h2')` com `toHaveText(TABLES)` (`story.spec.ts:121`) | a pergunta "Extra language" | Sem colisão: é `p`, não `h2`. |
| `grid(...).getByText('1' \| '2', { exact: true })` e `getByRole('radio', { name: /^1 CORE p\.19$/ })` (`story.spec.ts`, `impact.spec.ts:97`, `perf.spec.ts:166`) | as opções "… CORE p.10" | Sem colisão: escopo da grade da tabela; a grade de idiomas fica fora dela. |
| `main.getByText("You can't make this choice here yet. It stays in Open decisions.")` visível na Professions & languages com o Human (`attributes.spec.ts:226`) | o corpo novo | Sem colisão: a pendência do Human continua pela lista do `FallbackStep`, com o texto provisório, uma vez só. |
| `main.getByText("There's nothing to decide in this step yet.")` (`attributes.spec.ts:224`, Story do Human; `:240`, Wealth a Review) | — | Sem colisão: essas etapas não têm `fields`; o corpo novo não usa o texto. |
| `map.nth(3)` com `toContainText('1 open')` (`attributes.spec.ts:219`) | — | Sem mudança: o estado da etapa no mapa não muda. |
| `getByRole('link', { name: /^…\s*… · Human$/ })` e `/^Dwarf Personality\s*Story · Dwarf$/` (`attributes.spec.ts:232`, `ancestry.spec.ts`, `story.spec.ts:143`); `decisions.nth(2)` com `/^Extra language or profession\s*Professions & languages · Human$/` (`ancestry.spec.ts:144`) | "Extra language" + "Story · Dwarf Background 13" | Sem colisão: regex ancoradas. "Extra language" é prefixo de "Extra language or profession": os testes novos ancoram o fim. |
| `getByRole('heading', { level: 2, name: 'Human' })` sem escopo (`builder-dock.spec.ts:229`) | `h2` "Professions" e "Languages" | Sem colisão: o teste roda na Ancestry. |
| `getByRole('button', { name: 'Back' \| 'Summary' \| 'Cancel' \| 'More' \| 'Apply adjustment' \| 'Undo adjustment' \| 'Next: …' })` | "Use this name", "Change name", "Undo name", "Cancel", "Keep current language", "Apply new language" | Sem colisão: nenhum nome novo contém os antigos ("Undo name" não contém "Undo adjustment"); o "Cancel" novo fica na Story, os existentes na Home. |
| `getByRole('button', { name: 'Keep current ancestry' \| 'Apply new ancestry', exact: true })` | "… language" | Sem colisão: `exact`. |
| `getByRole('status')` com `hasText: 'Adjustment undone.'` (`attributes.spec.ts:181`) | a frase nova do anúncio do Roll all | Sem colisão: filtro pelo texto, na Attributes. |

Conferência do §7 do technical-design com os nomes finais: os seis pontos dele se confirmam (o `card` sem `exact`, "Choose Dwarf", o `grid`, os filtros do `impact.spec.ts`, o `/^\d+ open$/` e o mapa por contagem). Nenhum contrato de `e2e/` muda por este design: nenhum ajudante passa a `exact`.

**Como escrever os localizadores novos** (T6 e T7):

| O quê | Localizador |
| :-- | :-- |
| a subdecisão | `card(page, 'Dwarf Background').getByRole('radiogroup', { name: 'Extra language', exact: true })` |
| uma opção | no grupo: `getByRole('radio', { name: 'Elvish CORE p.10', exact: true })`; clicar pelo texto: `getByText('Elvish', { exact: true })`. Sem `exact`, "Dwarf" casa com "Dwarfish" |
| "already yours" | `getByRole('radio', { name: 'Dwarfish CORE p.10', exact: true })` com `toBeDisabled()` e `toHaveAccessibleDescription('already yours')` (o texto visível é " · already yours"; conferir a descrição sem o separador, ou por regex) |
| o campo do nome | `card(page, 'Dwarf Background').getByRole('textbox', { name: 'Secret Language name', exact: true })` |
| ações | `getByRole('button', { name: 'Use this name' \| 'Change name' \| 'Undo name' \| 'Cancel', exact: true })`, no escopo do cartão |
| recusa | `card(...).getByText("Type a name first. Spaces alone don't count.")`, com `aria-invalid` no campo, `toHaveValue` e `toBeFocused()` no botão |
| o nome decidido | `card(...).getByText("Thieves' Hand", { exact: true })` (sem `exact`, casaria com a linha do diálogo) |
| chips | `card(page, 'Dwarf Background').locator('.effect-chip')` com `toHaveText(['Language +1 (choose)'])` ou `['Profession +1 (Artisan)']` |
| Open decisions | no `aside`: `getByRole('link', { name: /^Extra language\s*Story · Dwarf Background 13$/ })` (ancorar o fim: "Extra language or profession") |
| a etapa | `page.getByRole('region', { name: 'Languages', exact: true })` e `{ name: 'Professions', exact: true }`; linhas por `getByRole('listitem').filter({ hasText: 'Elvish' })` com `toHaveText(/^Elvish\s*Speak\s*Dwarf Background 13$/)` |
| a linha pendente | na região "Languages": `getByRole('link', { name: 'Choose it in Story', exact: true })`; depois do clique, a URL com `?slot=ancestry%3Ddwarf%2Fbackground%3D13%2Flanguage` e o foco em `page.locator('#slot-ancestry_dwarf_background_13_language')` |
| o contador | `main.getByText('1 language still open in Story', { exact: true })` |
| o diálogo | `page.getByRole('dialog')` sem nome; linhas por `getByRole('listitem').filter({ hasText: 'Extra language: Elvish' })`; ações com `exact: true` ("Keep current result" é substring de "Keep current results") |
| AC-14 | depois do Apply e do Keep: `grid(page, 'Dwarf Background').getByRole('radio', { name: /^2 CORE p\.19$/ })` com `toBeFocused()` |
| Firefox e o axe (C23) | o `radiogroup` da subdecisão e as regiões da Professions & languages usam `aria-labelledby`: o caso do axe segue o contorno do `docs/scaffold-notes.md` (página nova no mesmo contexto, só no projeto `firefox`), com a espera pelo texto, sem localizador por nome (`target.getByText('Language +1 (Elvish)', { exact: true })` na Story; `target.getByText('Dwarf Background 13', { exact: true })` na etapa) |

## Escalações e pendências

Uma escalação para a ux-foundations, da revisão do usuário de 2026-12-09 (decisão B: emendar o `design.md` antes da implementação, em vez de deixar para a FEAT-032), aplicada no mesmo dia (`ddb3340`), com a re-verificação desta feature. Nenhuma para o detailed-design e nenhuma pergunta aberta. Os dados do desenho vêm todos do §3 do technical-design; o "Also open" do Decide now, a frase do Roll all e a pílula do cabeçalho são derivados da visão.

- **`range-grid` de entidade e controle do `subdecision`** (`design.md` §4):
  - **O que faltava:** o §4 descrevia o `range-grid` só como grade de faixas, e o `subdecision` com "controle pequeno"; a subdecisão de idioma usa a grade para escolher uma entidade, com o nome e o selo da opção, sem faixa (C3).
  - **Situação:** aplicada (`ddb3340`): a variante de entidade no `range-grid` e "o controle da vaga" no `subdecision`. Na mesma emenda, o §9 passa a dizer que a E10 da FEAT-009 aponta a FEAT-032 desde `f87fba9` (era nota sem emenda aqui). Re-verificadas a SCR-WEB-009 (language-open, language-decided, name-open, name-decided), que conforma sem mudança no desenho, e a SCR-WEB-010, que não usa a grade nem o `subdecision`.
  - **Re-verificação de 2026-12-12** (`70cb1af`: a tabela de nomes traz `names`; na variante de entidade, a opção que a regra impede aparece desabilitada com o motivo), sem mudança no desenho. Na SCR-WEB-009, language-open, language-decided, language-switch e roll-all-grant conformam: a vaga é de falar, em que a regra não impede nenhum idioma, e só o "already yours" desabilita, com o motivo em texto. name-open, name-refused, name-decided, name-again e name-undone conformam: o campo é o da vaga do nome de um idioma, não o "Name" de uma tabela com `names`. grant-chips, a SCR-WEB-010, a SCR-WEB-007 e a SCR-WEB-003 não usam a grade.

- **Para a T6** (além do §3.4): as vagas filhas de concessão saem da lista não-tabela do `TablesStep`; o `appliedTarget` devolve `null` na `choose-entity` com `of: 'language'`; o caso do `builder-dock.spec.ts` da grade de idiomas (C18); `overflow-wrap: anywhere` nos textos com nome digitado (bloco, lista, resumo, diálogo).
- **Para a T7:** a medida a 320 px ([roll-all-grant](#roll-all-grant), notas responsivas), além do AC-13 e do AC-14.
- **Para a FEAT-032:** tira o provisório das profissões; dá o regime e o texto da etapa com as vagas; o "already yours" e a grade das profissões reusam o desta feature.
- **Notas, sem emenda:**
  - O "Decided." do rodapé e o "Or decide later: …" são os textos do Size e da `roll-effect`.
- **RTM:** recebe este `ui-design.md` na Design ref das FRs que as telas daqui realizam: FR-STEP-015, 020, 021; FR-DEC-009, 010, 013, 023; FR-FLOW-009, 011; FR-CHG-003, 004, 005.
