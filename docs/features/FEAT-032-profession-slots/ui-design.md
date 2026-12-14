# UI Design: FEAT-032 — Vagas de profissão

> Feature de: `docs/implementation-plan.md` · Par com: `technical-design.md`
> Telas: SCR-WEB-010, SCR-WEB-009 (o ofício da Artisan), SCR-WEB-007 e a moldura · Modo: por feature, re-verificado depois da emenda E13 do `design.md` (`8d3c319`) · Status: Verified · Data: 2026-12-13

Autoridade: `docs/design.md` e `docs/tokens.json`. Todo valor visual abaixo é token (`--…`) ou classe `.typography-*`; breakpoints pelos `@custom-media` da FEAT-007. Ícones Lucide, decorativos com `aria-hidden`. Texto da interface em inglês, sem texto dos livros (P22): nomes de profissão inventados ("Bell-counter", "Fog-seller", "Lamp-mender"); só Artisan vem do pacote. Este documento acrescenta e troca estados das telas da FEAT-007 à FEAT-012, sem editá-las. Fora desta feature: o `language-or-profession` do Human (FEAT-016), o Clockwork (FEAT-017), a profissão da família (FEAT-005), as profissões no resumo e na ficha (FEAT-018) e as concessões do mestre (FEAT-019).

**Regra de entrada dos estados (C2; D11 da FEAT-007; technical-design §3.4):** todo estado desta feature começa por uma mudança do snapshot, antes da gravação, e vale também com `save-failed` (o alerta é o da moldura). A exceção é o estado local da tela (segmento mostrado, tipo aberto, rascunho do nome), que não grava nada. A continuação depois do `await` só trata a recusa (`empty-text` e `invalid-value` no campo do nome, e só se nenhuma ação veio depois do clique, DEF-006) e desfaz a marca do clique; `needs-confirmation` conta como recusa. Ela nunca move o foco.

## SCR-WEB-010 — Professions & languages step

- **Estratégia e fonte:** code-native; esta seção é o design dos estados das vagas. A tela é a da FEAT-012, cujas listas continuam.
- **Composição:** a moldura com o corpo da etapa, nesta ordem:
  1. `step-header` ([Cabeçalho](#cabeçalho-com-as-vagas));
  2. alertas da moldura;
  3. a linha do Roll all ([step-roll-all](#step-roll-all));
  4. um `roll-card` por vaga raiz `table`, na ordem de `view.slots`: "Profession 1" e "Profession 2", empilhados com `--space-3` ([Cartão da vaga](#cartão-da-vaga));
  5. os dois `sheet-field` da FEAT-012, "Professions" e "Languages" ([step-lists](#step-lists));
  6. as pendências da etapa que nenhum cartão mostra (a `language-or-profession` do Human), pela lista do `FallbackStep`, até a FEAT-016;
  7. Back e Next.
- **Dados** (technical-design §3.2 a §3.4): vagas `table` com `source` nulo e as descendentes delas (`{chave da raiz}=…`); `table.entries[].grants` `table` com a `TableView` ligada; `table.trade`; vagas `name` e `choose-entity`; `gained.professions` e `gained.languages`; `rollAllKeys`; `decisions[key].logged` para a marca do clique. Comandos: `roll`, `choose`, `decide`, `write`, `clear`, `rollAll`.
- **Conformidade:** `step-header`, `pill-counter`, `roll-card`, `segmented-control` (com a quebra, E5), `range-grid` de faixas e de entidade, `subdecision`, `text-input`, `checkbox`, `effect-chip`, `source-badge`, `sheet-field`, `button-primary` e `button-secondary`, como o `design.md` §4 os define. Sem componente nem variante nova. O `checkbox` é usado pela primeira vez, com a caixa em `--size-checkbox` (**E13**, aplicada).
- **Decisões de leiaute:**
  - **As vagas antes das listas.** Motivo: é o que se decide aqui; as listas são o saldo, com o que veio também da ancestralidade e da Story. Alternativa rejeitada: as listas primeiro, que empurraria a decisão para fora da primeira tela no celular.
  - **Um cartão por vaga, com as duas tabelas dentro.** Motivo: a encadeada é uma decisão para o jogador ("Roll d6 + d20"; D10). Alternativa rejeitada: um `roll-card` para a Profession Types e outro para a tabela do tipo, que dobraria os cartões e separaria o nome da vaga.

### Cabeçalho com as vagas

- **Eyebrow:** "STEP 4 OF 8 · CHOICE" (`regime: 'choice'`, pelo `REGIME_LABEL`).
- **`h1`:** sem mudança, "What languages and professions does your character have?".
- **Linha de regra:** "You start with two professions. Choose each one, roll for it, or trade it for a language. The rest comes from your ancestry and your story." + `CORE p.23`. Vale quando a etapa tem vaga raiz `table`, como o texto próprio da Story só vale com tabelas; sem ela, fica o texto da FEAT-012. Assim nenhum teste muda antes da T9.
- **Contadores** (P29; FR-FLOW-009): "{d} of {t} decided" e "{n} open", com os números da etapa, e depois a pílula da FEAT-012 ("1 language still open in Story"). Toda etapa com vaga `table` usa "decided".

| Caso | Pílulas |
| :-- | :-- |
| Dwarf, nada decidido | "0 of 2 decided" · "2 open" |
| Dwarf, a Profession 1 rolada sem nome | "2 of 4 decided" · "2 open" |
| Dwarf, as duas nomeadas | "6 of 6 decided", preenchida |
| Human, nada decidido | "0 of 3 decided" · "3 open", com a `language-or-profession` e o texto provisório no fim da etapa |

- **Decisão: "decided", não "Chosen {d} of {t}".** Precedente: o cabeçalho da Story (FEAT-009), "rolar não é escolher". Alternativa rejeitada: manter "Chosen", que o `isTablesStep` daria por a etapa ter vaga raiz.
- No mapa, a etapa do Dwarf diz "Not started" até a primeira decisão, pela regra de status que já existe.

### Cartão da vaga

`section` com `aria-labelledby` no título (papel `region`, nome "Profession 1"), `card` padrão, `id` = `slotElementId(raiz)`, `tabindex="-1"` (alvo do `?slot=`, FR-FLOW-011).

```
┌ card ─────────────────────────────────────────────────────────────┐
│ Profession 1  d6 + d20          [ Roll | Choose | Trade for a language ] │
│ The book lets you choose any profession, or roll for one. CORE p.23│
│ (corpo do segmento)                                                │
│ (o resultado: tipo e entrada, ou a troca)                          │
│ ┌ o nome ┐ ┌ ler e escrever, ou o idioma da troca ┐                │
└────────────────────────────────────────────────────────────────────┘
```

1. **Título:** `h2` com o `label` da vaga em `.typography-title` e, ao lado, o dado em `.typography-badge` `--color-text-secondary`: o da raiz mais o das tabelas ligadas, "d6 + d20". Se as ligadas tiverem dados diferentes (pacote fictício), só o da raiz.
2. **Segmentos** (`table.modes`): "Roll" · "Choose" · "Trade for a language", sem Write nem Enter result. Nome por `aria-labelledby` no `h2`; `data-focus-ring` em cada segmento.
3. **Linha do regime** (FR-DEC-002), frase própria da vaga raiz: "The book lets you choose any profession, or roll for one." + `CORE p.23`.
4. **Segmento inicial:** Choose, a regra da FEAT-009 para o regime `choice`. Com decisão: Trade na trocada; senão, o modo da entrada (o da filha, ou o da raiz se a filha está aberta): Roll na rolada, Choose na escolhida. Volta ao da decisão quando o snapshot muda esse modo; o Keep não o muda.
5. **Em qualquer segmento,** abaixo do corpo dele, vêm o resultado vigente e as caixas das vagas filhas. Trocar de segmento só troca o corpo, sem gravar.

- **Decisões:**
  - **Segmento "Roll", com o dado no título e no botão.** Motivo: é o texto do `segmented-control` no `design.md` §4, e o da Story. Alternativa rejeitada: "Roll d6 + d20" também no segmento, como o wireframe, que daria o mesmo rótulo a um `radio` e a um botão.
  - **Frase de regime própria.** Motivo: a do regime `choice`, "The book says to choose.", seria falsa aqui, porque a p.23 deixa rolar. Alternativa rejeitada: reusar a frase da Dwarf Hatred.

#### Resultado da vaga

Bloco com `id` = `{slotElementId(raiz)}-result` e `tabindex="-1"`, com duas linhas `.roll-result`, `--space-3` entre elas:

```
┌──────┐  Rolled d6: 5 · Modifier +0 · Total 5
│  5   │  5  Religious Professions  CORE p.23
│rolled│
└──────┘
┌──────┐  Rolled d20: 10 · Modifier +0 · Total 10
│  10  │  9–10
│rolled│  No text added for this entry · CORE p.25
└──────┘  [Read and write (choose)]
```

- **Linha do tipo:** a faixa em `.typography-badge`, o nome da tabela ligada em `.typography-title-sm` e o selo. Sem "No text added": o conteúdo da entrada é a ligação, que o pacote traz. No Academic, o chip da leitura e escrita fica nesta linha.
- **Linha da entrada:** com `id` = `slotElementId(filha)`, e a coluna com `id` = `{slotElementId(filha)}-result`, as duas com `tabindex="-1"`. A faixa, o nome do pacote quando há ("3 Artisan"), o "No text added for this entry · " com o selo (FR-DEC-008) e os chips.
- **Caixa de valor e cálculo** só na tabela rolada: a caixa no segmento Roll, o cálculo em todos. Uma tabela rolada com a outra escolhida mostra cada uma pelo seu modo.
- **Chips** (`effect-chip`) da leitura e escrita: "Read and write (choose)" aberta, "Read and write ({Idioma})" decidida, "Read and write (optional)" na opcional sem decisão, "Read and write (nothing to choose)" na vaga sem opção. Num idioma de nome digitado, o nome do idioma, nunca o digitado (FEAT-012).
- **Trocada:** uma linha só, sem caixa: "Traded for a language" em `.typography-title-sm` e, em `.typography-meta`, a troca e o selo: "Speak a new language · " `CORE p.23`.

### slot-empty

Começa quando o snapshot mostra a raiz sem decisão (personagem novo).

- **Choose** (inicial): a grade dos tipos ([slot-choose](#slot-choose)) e "Not decided yet. Nothing else waits for it.";
- **Roll:** `button-primary` "Roll d6 + d20" e a mesma frase ao lado;
- **Trade for a language:** as duas trocas ([slot-trade](#slot-trade)) e a mesma frase.

### slot-rolled

Começa quando o snapshot mostra a raiz e a filha com `result.mode: 'rolled'` (UC-007 2, 3; FR-DEC-006). "Roll d6 + d20" chama `session.roll(raiz)`: um clique, uma mudança, as duas linhas do resultado juntas. Abaixo, a caixa do nome ([profession-name-open](#profession-name-open)) e, se a entrada dá, a de leitura e escrita ([read-write-open](#read-write-open)).

**Linha de ações** do segmento Roll, `--space-3` abaixo do resultado, com `flex-wrap`, tudo `button-secondary`:

| Decisão | Botões |
| :-- | :-- |
| as duas roladas | "Reroll d6 + d20" · "Reroll d20" |
| tipo rolado, entrada escolhida | "Reroll d6 + d20" · "Roll d20" |
| as duas escolhidas | "Roll d6 + d20" · "Roll d20" |
| trocada | "Roll d6 + d20" |

"Reroll" só sobre a tabela rolada (regra da FEAT-011). Abaixo dos botões, em `.typography-meta`: "{Reroll|Roll} d20 keeps {Tabela}." ("Reroll d20 keeps Religious Professions.").

### slot-reroll

"Reroll d6 + d20" chama `session.roll(raiz)`; "Reroll d20", `session.roll(filha)`. O que a tela mostra, pela D9 (B):

| O d6 cai | O d20 | Resultado na tela |
| :-- | :-- | :-- |
| noutro tipo, sem profissão guardada | é rolado | diálogo: a profissão atual vai para "Will be set aside" |
| no mesmo tipo, com dependente decidido que muda | é rolado de novo | diálogo com as duas tabelas em Current e New; a profissão substituída não entra em lista nenhuma: fica só no log, e não volta |
| no mesmo tipo, sem nada a deixar de lado (entrada sem nome, ou a mesma entrada) | é rolado de novo | aplica direto: as duas linhas com os dados novos |
| num tipo com profissão guardada | não é rolado | diálogo: a guardada em "Will be restored"; depois do Apply, a linha da entrada volta com os dados originais dela |

As notas do diálogo dizem cada caso ([by-profession-reroll](#by-profession-reroll)). O cartão não repete: o resultado já mostra os valores.

- **Keep:** o resultado de antes continua, e os valores recusados vão ao log (FR-CHG-010).

### slot-choose

Duas grades de faixas (`range-grid`), uma abaixo da outra, `--space-3` entre elas:

1. **Tipos.** Rótulo "Choose a type." em `.typography-meta`; `RadioGroup` com nome "Profession 1 Choose a type." (`aria-labelledby` no `h2` e no rótulo, como a FEAT-009). Seis entradas, "5 Religious Professions": a faixa e o nome da tabela ligada. **Marcar um tipo só o abre: estado local, sem comando** (D10). O marcado é o tipo aberto: o da decisão, se há; senão, nenhum. Volta ao da decisão quando o snapshot muda o tipo.
2. **Entradas do tipo aberto.** Rótulo "Choose a result from {Tabela}."; nome "Profession 1 Choose a result from Criminal Professions.". Cada entrada com a faixa e o selo ("7 `CORE p.24`"), ou com o nome do pacote ("3 Artisan"). Escolher chama `session.choose([{ raiz, tipo }, { filha, entrada }])`, uma mudança só. A marcada é a da decisão, e só quando o tipo aberto é o dela; acionar a marcada não chama comando.

- **"Already yours"** (FR-DEC-013): a entrada `owned` desabilitada, com " · already yours" em `.typography-meta` e `aria-describedby`, como na grade de idiomas da FEAT-012. As seis `repeatable` nunca (D4); os tipos, nunca.
- **Abaixo das grades:** o resultado vigente, sem caixa de valor e sem ações, ou "Not decided yet. Nothing else waits for it.". Com outro tipo aberto, o resultado continua dizendo o tipo e a entrada atuais.
- **Aplicado direto:** foco no `radio` acionado, sem foco programático (FEAT-009). Com dependentes, o diálogo ([by-profession](#by-profession)).
- **Decisões:**
  - **Grade de faixas para os tipos.** Motivo: são seis opções, acima do limite do `segmented-control` (2 a 4), e são entradas de tabela, com faixa (FR-DEC-012). Alternativa rejeitada: abas, como o wireframe, que não existem no `design.md`.
  - **O tipo aberto usa a marca comum da grade, e o resultado abaixo diz a decisão.** Alternativa rejeitada: duas marcas (aberto e decidido), como a prévia do `option-card`, que seria uma variante nova do `range-grid`.

### type-entry-open

Começa quando o snapshot mostra a raiz com entrada e a filha sem decisão. Só ocorre por `clear` ou por versão nova do pacote.

- A linha do tipo fica; a da entrada mostra "Not decided yet. Nothing else waits for it." e, no segmento Roll, `button-primary` "Roll d20", com "Reroll d6 + d20" (ou "Roll d6 + d20") na linha de ações. No Choose, a grade do tipo, sem marcada.
- Em Open decisions: "Criminal Professions" · "Professions & languages · Profession 1". O `?slot=` leva à linha da entrada.

### rolled-already-yours

A rolagem que cai numa entrada `owned` vale (P7). A tela fala disso, numa linha em `.typography-meta` abaixo do selo da entrada: "Already yours from another result. It still counts.". Sem pendência, alerta nem botão a mais.

- **Decisão: dizer.** Motivo: a grade desabilita a mesma entrada com "already yours", e quem vê as duas coisas precisa saber que a rolagem não deu errado. Alternativa rejeitada: silêncio, que deixaria duas linhas iguais na lista sem explicação.

### profession-name-open

Começa quando o snapshot mostra a vaga `name` (`of: 'profession'`), obrigatória e sem decisão (FR-DEC-009): a "rolada sem nome" e a "escolhida sem nome". Primeira caixa abaixo do resultado, na largura do cartão: `subdecision` tracejada, `id` = `slotElementId(key)`, `tabindex="-1"`.

```
Profession 1 name                                      ← <label> .typography-label
[                                              ]       ← text-input
Look up Criminal Professions 7 in your book and type its name, or agree on one with your GM. Up to 100 characters.
[ ] Renamed with GM approval                           ← checkbox
    Check this if it replaces the name in the book.    ← .typography-meta
[ Use this name ]                                      ← button-primary
Or decide later: it stays in Open decisions.
```

- **Campo:** o do [name-open](../FEAT-012-professions-and-languages/ui-design.md#name-open) da FEAT-012 (`maxLength={100}`, a frase do limite, Enter envia, rascunho local que sobrevive à troca de segmento). Rótulo "{label} name", o mesmo da pendência; ajuda com `from` ("{Tabela} {faixa}").
- **Marca do mestre** (D2; FR-STEP-019): `checkbox` do `design.md` §4, `--space-3` abaixo da ajuda, desmarcado; o rótulo é o nome (C9), e a frase abaixo vai por `aria-describedby`. Aparece em todo formulário de nome de profissão, nunca no de idioma. Marcar não grava: vai com "Use this name". O `label` desenha o anel e leva `data-focus-ring` (C18).
- **Confirmar:** marca do clique e `session.write(key, texto, { approved })`.
- **Decisão: rótulo "Profession 1 name", não só "Name".** Motivo: precedente da FEAT-012 (o campo tem o título da pendência), e há dois campos na página. O "Name" do `design.md` §4 é o nome do campo da grade; o rótulo diz de quê.

### profession-name-refused

O [name-refused](../FEAT-012-professions-and-languages/ui-design.md#name-refused) da FEAT-012, com os mesmos textos, a região `aria-live` já no formulário e o foco onde estava. O campo e a marca ficam como a pessoa os deixou.

### profession-named

Começa quando o snapshot mostra a vaga com valor:

```
Profession 1 name                        ← .typography-label
Fog-seller                               ← .typography-body, overflow-wrap: anywhere
Renamed with GM approval                 ← .typography-meta, só com `approved`
[ Change name ]  [ Undo name ]           ← button-secondary
Decided.
```

A caixa passa a sólida. Bloco do nome com `id` = `{slotElementId(key)}-result` e `tabindex="-1"`. Com a marca, é o estado "renomeada com aval do mestre" do inventário.

### profession-name-again

"Change name" abre o formulário no lugar (D34), com o nome e a marca atuais, o foco no campo e o cursor no fim, "Use this name" e "Cancel":

- mudar só a marca é uma mudança: `write` com o mesmo texto;
- o mesmo texto aparado com a mesma marca fecha sem comando, como "Cancel";
- outro nome mantém a marca como está no formulário: a pessoa a vê e decide.

### profession-name-undone

"Undo name" chama `session.clear(key)`. Quando o snapshot mostra a vaga sem decisão, volta o [profession-name-open](#profession-name-open), vazio e desmarcado, com o foco no campo.

### printed-name

Começa quando o snapshot mostra uma vaga `name` `optional` com `printed` (a Common 3; D3). Sem cara de pendência: caixa sólida (`--color-border-divider`), sem "Or decide later", fora dos contadores.

- **Sem decisão:** rótulo "Profession 1 name", "Artisan" em `.typography-body`, e em `.typography-meta` "The name that comes with this entry. You can use your own instead."; `button-secondary` "Change name".
- **"Change name":** o formulário com o campo vazio, a ajuda "Type the name to use instead of Artisan. Up to 100 characters.", a marca, "Use this name" e "Cancel".
- **Decidida:** "Lamp-mender" e, ao lado, " · Artisan" em `.typography-meta` (o `printed`); a marca, se houver; "Change name" e "Undo name". Sem "Decided.".
- **"Undo name"** volta ao nome do pacote: o bloco mostra "Artisan" e recebe o foco, porque não há campo aberto.
- **Decisão: formulário fechado.** Motivo: um campo vazio aberto leria como pendência. Alternativa rejeitada: o campo aberto com "optional" no rótulo.

### slot-trade

Segmento "Trade for a language" (FR-STEP-017): rótulo "Trade this profession for:" em `.typography-label` e um `segmented-control` de duas trocas, com nome por `aria-labelledby` no `h2` e no rótulo; abaixo, em `.typography-meta`, "Neither one lets you write it.".

| `abilities` | Segmento |
| :-- | :-- |
| `speak` | "Speak a new language" |
| `read` | "Read one you speak" |

- Escolher chama `session.decide(raiz, { trade })`, no clique, como o Size (FEAT-007). Nada marcado sem troca decidida. A marcada não chama comando.
- **Troca `unavailable`:** segmento desabilitado (`--opacity-disabled`) com o motivo abaixo, em `.typography-meta`, por `aria-describedby` (P31): "You can already read every language you speak." ou "You already speak every language listed here.".
- **Profissão ↔ troca:** com a profissão ou o idioma decidido, pelo diálogo ([by-trade](#by-trade)). Voltar é escolher ou rolar nos outros segmentos; a mesma entrada volta com o nome.
- **Decisão: `segmented-control`.** Precedente: o Size, duas opções que decidem no clique. Alternativa rejeitada: dois botões, que não mostrariam a troca vigente.

### trade-language

Começa quando o snapshot mostra a raiz trocada: o resultado "Traded for a language" e a caixa do idioma (`subdecision`), com a variante de entidade do `range-grid`, como no [language-open](../FEAT-012-professions-and-languages/ui-design.md#language-open) da FEAT-012. `session.decide(vaga, id)`, ou `option.named` num nome digitado.

- **Falar:** pergunta "Extra language". Os que já fala, "already yours"; Secret Language e Dead Languages, nunca desabilitados, abrem a vaga do nome na mesma caixa (os estados name-* da FEAT-012, sem a marca do mestre).
- **Ler:** pergunta "Language to read". Os que já lê, "already yours"; os que não fala (`not-spoken`), desabilitados com " · you don't speak it", pelo mesmo tratamento. Os de nome digitado aparecem pelo nome, com o idioma: "Thieves' Hand · Secret Language `CORE p.10`".
- **Decidida:** caixa sólida e "Decided.", como o [language-decided](../FEAT-012-professions-and-languages/ui-design.md#language-decided).

### read-write-open

Começa quando o snapshot mostra a vaga de ler e escrever: do tipo 1 (Academic) ou das Religious 1–2, 3–4, 9–10 e 11–12 (FR-DEC-010, 011). Caixa abaixo da do nome, na ordem de `view.slots`; pergunta "Language to read and write"; as opções e os motivos são os da leitura do [trade-language](#trade-language). "Already yours" só em quem já lê e escreve. Tracejada, com "Or decide later: it stays in Open decisions."; decidida, sólida, com "Decided.".

### read-write-unavailable

Começa quando o snapshot mostra uma vaga de idioma com `unavailable` (D6). Caixa sólida, sem grade, sem "Or decide later" e fora dos contadores: a pergunta e o motivo em `.typography-meta`:

- ler e escrever: "You can already read and write every language you speak, so there's nothing to choose here.";
- ler: "You can already read every language you speak, so there's nothing to choose here.".

Quando uma opção aparece (a Background 13 com Elvish), o snapshot traz a vaga de volta como [read-write-open](#read-write-open), sem diálogo nem anúncio próprio.

- **Decisão: só o motivo, sem a grade.** Motivo: a frase explica todas as opções de uma vez (`design.md` §7), e uma grade toda desabilitada parece um erro.

### read-write-optional

Começa quando o snapshot mostra a vaga opcional da Common 4 (D4 da FEAT-012). Caixa sólida, sem contar como pendência: a pergunta "Language to read and write" e, abaixo dela, em `.typography-meta`: "Optional. Only some specialties of this entry give you this. Check yours in the book, and leave this empty if it doesn't." + `CORE p.24`; depois, a grade.

- **Decidida:** a opção marcada e `button-secondary` "Undo choice", que chama `session.clear(key)` (FEAT-011 §3.2), porque uma grade não desmarca. Foco depois: a caixa.
- A condição é dita em geral: o nome da entrada e os exemplos são texto do livro (P22).

### reading-kept

A leitura escolhida de um idioma que o personagem já não fala continua valendo (D5; P7). A opção fica marcada e desabilitada, com " · you don't speak it", e o rodapé passa a "You no longer speak {Idioma}, but this choice still counts.". Num nome digitado, `{Idioma}` é o nome gravado ("You no longer speak Thieves' Hand, …"), com `overflow-wrap: anywhere`. A caixa continua sólida; as outras opções seguem disponíveis.

### step-roll-all

A linha do [roll-all](../FEAT-010-write-and-roll-all/ui-design.md#roll-all) da FEAT-010 (D8), com o mesmo `button-secondary`, ícone e ids, acima do primeiro cartão:

- "Roll all undecided · {n}", com `n` = `rollAllKeys(view, step.id)`: as vagas sem decisão, não os dados (cada profissão conta uma);
- **nada a rolar:** "Roll all undecided" desabilitado, com o motivo "Nothing left to roll in this step." (`aria-describedby`, `tabindex="-1"`). Alternativa rejeitada: "Every table in this step has a result.", falso com uma vaga trocada;
- **aplicado:** quando o snapshot mostra outro `logged` em todas as chaves da marca, os cartões entram no [slot-rolled](#slot-rolled), o foco vai ao motivo, e a região `role="status"` anuncia: "Rolled 2 professions. Profession 1: Religious Professions 9–10. Profession 2: Criminal Professions 7. Still open in this step: Profession 1 name, Language to read and write (Profession 1), Profession 2 name.";
- com restauradas (só com documento de outra versão do pacote), o [by-roll-all](../FEAT-010-write-and-roll-all/ui-design.md#by-roll-all), sem mudança, com os rótulos novos.

### step-lists

- **Professions:** uma linha por `gained.professions` (FR-STEP-015):
  1. o nome em `.typography-body`, com `overflow-wrap: anywhere`, e " · {printed}" em `.typography-meta` quando há ("Lamp-mender · Artisan");
  2. "Renamed with GM approval" em `.typography-meta`, só com a marca;
  3. a origem em `.typography-caption` `--color-text-muted`: "Criminal Professions 7", "Dwarf Background 12".
- Com um nome obrigatório em aberto na etapa, no fim, em `.typography-meta`: "A profession shows up here once you name it.". Vazia: "None yet." (FEAT-012). O provisório `professionsLater` sai.
- **Languages:** a da FEAT-012 (FR-STEP-020), com a origem da troca pelo `label`: "Trade of Profession 1". Várias: "Dwarf (speak), Trade of Profession 1 (read)". Do tipo 1: "Profession Types 1"; da Religious: "Religious Professions 1–2". A linha pendente e a pílula continuam só para idioma de outra etapa.

- **Teclado:** cabeçalho → Roll all → por cartão: segmentos → corpo do segmento (a grade dos tipos → a das entradas; ou as trocas) → ações → o nome (campo → marca → "Use this name" → "Cancel", ou "Change name" → "Undo name") → a grade do idioma → próximo cartão → os links da lista → Back → Next. No segmento Roll, as ações vêm logo abaixo do resultado.
- **Notas responsivas:**
  - **celular (< `--bp-md`):** os três segmentos usam a quebra em 2 colunas (E5): Roll e Choose em cima, "Trade for a language" embaixo; as duas trocas, lado a lado, com o rótulo em até duas linhas, centrado. As ações e os botões do nome quebram com `flex-wrap`;
  - **320 px** (por cálculo, a medir): a largura útil do cartão é 254 px; a grade dos tipos e a das entradas, 2 colunas de 123 px, em que cabe "Professions"; a linha do resultado, 72 + 12 + 170 px; dentro da caixa, 220 px, com 2 colunas de 106 px;
  - nada entra na região fixa.
- **Medida (C17), com `getBoundingClientRect`, para a T10:** a 320 px, nos projetos de celular, com o ajudante `outside` do `languages.spec.ts` e um nome inventado de 100 caracteres sem espaço: (1) o `main` com a grade de tipos e a de entradas abertas; (2) com o formulário do nome e a marca; (3) com o nome decidido e marcado, a caixa de leitura e as listas; (4) com as duas trocas e a caixa do idioma; (5) o diálogo com a linha do nome. **Atenção na T9:** o caso de 320 px do `languages.spec.ts` já mede o `main` inteiro desta etapa, então passa a medir os cartões no estado inicial.
- **Anel de foco (C18), para a T10:** um caso no `e2e/builder-dock.spec.ts`, a 320 e a 412 px: Tab até uma entrada da grade dos tipos e até a marca "Renamed with GM approval", cada uma parcialmente sob a região fixa, as leva inteiras para cima dela.

## SCR-WEB-009 — Story step

- **Estratégia e fonte:** code-native. Só o ofício da Artisan, concedido pela Background 12 (D3).
- **Dados:** a vaga `name` (`of: 'profession'`, `optional`, `printed`) cuja `parentKey` é a vaga `table` do cartão; `session.write` com `approved`; `session.clear`.
- **Conformidade:** os componentes do [printed-name](#printed-name), com a caixa do `checkbox` em `--size-checkbox` (**E13**, aplicada).

### artisan-name

Começa quando o snapshot mostra a Background na entrada 12. Abaixo da coluna de resultado, no lugar da subdecisão de idioma, a caixa do [printed-name](#printed-name), em qualquer segmento:

- rótulo "Profession name" (a vaga não tem `label`), "Artisan", "The name that comes with this entry. You can use your own instead." e "Change name"; os mesmos estados, ajuda, marca, recusas e foco;
- sem tracejado, sem "Or decide later", fora dos contadores da Story, de Open decisions, do "Also open" do Decide now e do "Still open in this step" do Roll all;
- o chip continua "Profession +1 (Artisan)", mesmo com outro nome: o nome digitado nunca vai para um chip (FEAT-012);
- na Professions & languages, a lista mostra "Lamp-mender · Artisan", com a origem "Dwarf Background 12".

## SCR-WEB-007 — Impact dialog

- **Estratégia e fonte:** code-native; variantes que se acrescentam ao diálogo da FEAT-011, sem mudar estrutura, foco ao abrir, Esc, listas nem responsivo.
- **Dados:** `pending.kind` `decide` e `roll` numa vaga `table` com `label`; `impact.change`, `impact.replaced` (D15), `impact.restored`, `impact.before` e `impact.after`.
- **Conformidade:** "Keep current …" / "Apply …" pelo objeto da vaga (`design.md` §4). Sem componente, token nem `checkbox`.

**Current × New,** em todas as variantes abaixo, com as duas tabelas: na primeira linha, a raiz; na segunda, `--space-2` abaixo, a tabela do tipo. Cada uma com a faixa, o nome, o cálculo ou "Chosen", e os chips, como a coluna `table` da FEAT-011.

- a raiz vem de `impact.change` quando ela é a vaga da mudança; se a mudança é só da entrada (`change.key` = a filha), a raiz vem de `before` e `after` e é igual nas duas colunas;
- a segunda linha vem, nesta ordem: de `impact.change`, se a vaga é a filha; de `impact.replaced` (`from`, `to`), se o tipo se repetiu; senão, da filha da entrada de cada coluna, pela concessão `table`, em `before` e em `after` (o tipo mudou: a tabela do tipo novo em New);
- trocada: "Traded for a language" + `CORE p.23` e, abaixo, "Speak a new language" ou "Read one you speak";
- sem decisão: "Not decided yet.".

O nome digitado não vai para as colunas nem para o título: fica na linha dele, nas listas (FEAT-012).

### by-profession

`choose` com dependentes, ou a volta da troca por Choose:

- **Título:** "Change Profession 1 from Criminal Professions 7 to Religious Professions 1–2?". De uma troca: "Change Profession 1 from a language to speak to Criminal Professions 7?". Vaga aberta antes: "Change Profession 1 to Criminal Professions 7?".
- **Tipo diferente:** em "Will be set aside", "Criminal Professions: 7 · chosen" e o nome, com "depends on Criminal Professions". **Mesmo tipo:** a entrada que sai fica em Current e vai ao log; em "Will be set aside", só o nome e a leitura dela.
- **Tipo com profissão guardada** (D16): escolhida outra entrada, a guardada não aparece em lista nenhuma e continua guardada; escolhida a mesma, ela e o nome vão para "Will be restored".
- **Ações:** "Keep current profession" · "Apply new profession".

### by-profession-reroll

`pending.kind === 'roll'` na raiz ou na filha. Título "Use the new roll for Profession 1?", nos dois Rerolls; as ações do [by-profession](#by-profession). A nota, no lugar da da FEAT-011:

| Caso | Como se reconhece | Nota |
| :-- | :-- | :-- |
| só o d20 | `change.key` é a filha | a da FEAT-011: "Whichever result you don't use goes to the log as undone. It isn't set aside." |
| o mesmo tipo, duas desfeitas | `impact.replaced` presente | "The d6 landed on the same type, so the d20 was rolled again. Whichever results you don't use go to the log as undone: they aren't set aside and won't come back." |
| tipo com profissão guardada | a filha de New está em `impact.restored` | "The d6 landed on a type you had before, so its profession comes back and the d20 wasn't rolled. Whichever you don't use, the new d6 result or the {type\|trade} you have now, goes to the log as undone." |
| outro tipo | os demais | "Rolls you don't use go to the log as undone, not set aside. If you apply them, the {type\|trade} they replace goes there instead." |

`{type|trade}`: "trade" quando Current é uma troca.

### by-trade

`decide(raiz, { trade })` com dependentes:

- **da profissão:** "Trade Profession 1 for a language to speak?" ou "… for a language to read?"; em "Will be set aside", a entrada, o nome e a leitura; com a troca já feita antes, o idioma dela em "Will be restored";
- **de uma troca à outra,** com o idioma decidido: "Change Profession 1 from a language to speak to a language to read?";
- **ações:** o objeto de cada lado: "Keep current profession" ou "Keep current trade" · "Apply new trade". Na volta, "Keep current trade" · "Apply new profession", também no Roll.

**"Keep current choice" / "Apply new choice"** (`CHOICE_ACTIONS`) continuam inalcançáveis: as vagas com dependentes são ancestralidade, tabela, `roll-effect` e idioma, e cada uma tem o seu texto. Ficam como defesa para pacote fictício. A vaga de ler, ou de ler e escrever, não tem filhas e nunca abre o diálogo; a de falar, com nome digitado, usa o [by-language](../FEAT-012-professions-and-languages/ui-design.md#by-language) sem mudança.

### profession-lines

A [linha de decisão](../FEAT-011-upstream-change/ui-design.md#linha-de-decisão) das vagas novas, nas listas do diálogo e no open-notice:

| Vaga | Linha |
| :-- | :-- |
| raiz, com entrada | "Profession 1: 5 Religious Professions · rolled" |
| raiz, trocada | "Profession 1: a language to speak", sem modo |
| tabela do tipo | "Religious Professions: 9–10 · rolled" · "Common Professions: 3 Artisan · chosen" |
| nome | a forma da written-line: "Profession 1 name", com " · renamed with GM approval" se marcado, e o nome abaixo; sem `label`, "Profession name" |
| idioma | "Extra language: Elvish" · "Language to read: Elvish" · "Language to read and write: Elvish"; num nome digitado, a written-line com "Thieves' Hand · Secret Language" |

"depends on {título}" pela regra da FEAT-011: a entrada, que é filha direta da raiz, não leva; o nome leva "depends on Religious Professions".

**Vindas do log** (vaga não gerada, open-notice): raiz e troca, "Profession Types: 5 · rolled" e "Profession Types: traded for a language"; nome, "Profession name"; idioma decidido na Professions & languages (`entry.step`), "Language: {nome}", porque o log não diz se era falar ou ler; os da Story continuam "Extra language". Todo valor de idioma com `overflow-wrap: anywhere`.

### applied-profession

Linhas que se acrescentam ao [applied](../FEAT-011-upstream-change/ui-design.md#applied). O `appliedTarget` do `Builder.tsx` já dá esses destinos, porque a vaga é `table`; nenhuma regra nova:

| Variante | Apply | Keep |
| :-- | :-- | :-- |
| `choose` | o `opener`: a entrada acionada, agora marcada | o `opener`; o tipo aberto continua aberto |
| troca | o `opener`: o segmento da troca, agora marcado | o `opener`; o segmento fica sem marca |
| Reroll d6 + d20, ou Roll sobre escolhida ou troca | o bloco do resultado da vaga, `{slotElementId(raiz)}-result` | o botão acionado |
| Reroll d20 | a coluna da entrada, `{slotElementId(filha)}-result` | o botão acionado |

Para o `opener` valer, a grade das entradas e o grupo das trocas não podem ser remontados pela mudança: a `key` do React é a do tipo aberto, não a da decisão.

## Moldura do construtor

### open-decision-labels-professions

Acréscimos à tabela da FEAT-012. Valem em Open decisions, nas caixas, no anúncio e no diálogo:

| Vaga | Título | Onde |
| :-- | :-- | :-- |
| `table` raiz | "{label}" ("Profession 1") | "Professions & languages" |
| `table` filha, aberta sozinha | "{Tabela}" ("Criminal Professions") | "Professions & languages · Profession 1" |
| `name`, `of: 'profession'` | "{label} name" ("Profession 1 name"); sem `label`, "Profession name" | "Professions & languages · Criminal Professions 7" |
| `name`, `of: 'language'`, da troca | "{Idioma} name" (sem mudança) | "Professions & languages · Profession 1" |
| idioma com `speak` | "Extra language" (sem mudança) | da troca: "Professions & languages · Profession 1" |
| idioma, só ler | "Language to read" | "Professions & languages · Profession 1" |
| idioma, ler e escrever | "Language to read and write" | "Professions & languages · Profession 1" |

Regra do "onde": com `label`, é ele, salvo no nome de profissão, que já o tem no título e mostra o `from`; sem `label`, a regra da FEAT-012. No anúncio do Roll all, o idioma com `label` leva a vaga entre parênteses.

A pendência `language-or-profession` do Human e a vaga de idioma da Background 13 não mudam.

## Telas conferidas, sem mudança

- **SCR-WEB-003 (Decide now):** as raízes têm `source` nulo e não descendem das tabelas da Ancestry, então não entram no bloco; o ofício da Artisan é opcional e não entra no "Also open".
- **Home (SCR-WEB-001):** só os números: Human "Creating · 5 open", Dwarf "Creating · 8 open"; o personagem novo continua "Creating · 1 open" (etapa bloqueada).
- **Resumo vivo:** os idiomas da troca já saem de `gained.languages`; profissões ficam com a FEAT-018.

## Destinos de foco

A marca é posta no clique e consumida no efeito sobre o snapshot, no quadro seguinte (C2). O fim da gravação nunca move o foco.

| Comando | Destino | Quando |
| :-- | :-- | :-- |
| "Roll d6 + d20", "Reroll d6 + d20" | o bloco do resultado da vaga | outro `logged` na raiz |
| "Roll d20", "Reroll d20" | a coluna da entrada | outro `logged` na filha |
| abrir um tipo | fica no `radio`; nenhum foco programático | — |
| escolher a entrada, a troca ou o idioma, direto | fica no `radio` acionado | — |
| "Use this name", com nome ou marca novos | o bloco do nome | outro `logged` na vaga do nome |
| marcar "Renamed with GM approval" | fica na marca | — |
| "Cancel", ou nada mudou | "Change name" | ao fechar o formulário |
| "Undo name", nome obrigatório | o campo, vazio | a vaga fica sem decisão |
| "Undo name", nome opcional | o bloco do nome, com "Artisan" | a vaga fica sem decisão |
| "Undo choice" (leitura opcional) | a caixa da vaga | a vaga fica sem decisão |
| recusa do nome | onde estava: o botão pelo clique, o campo pelo Enter | — |
| Roll all aplicado, direto ou pelo Apply | o motivo, "Nothing left to roll in this step." | outro `logged` em todas as chaves |
| Apply e Keep do diálogo | [applied-profession](#applied-profession) | no quadro seguinte ao fechamento |

O bloco do resultado é lido a partir do cálculo do d6: "Rolled d6: 5 · … 5 Religious Professions … Rolled d20: 10 · …".

## Decisões entre telas

- **"Profession" e "trade" são os objetos da vaga** nas ações do diálogo; "result" continua nas tabelas da Story.
- **Uma profissão se cita por "{Tabela} {faixa}"** em título, origem e anúncio. O nome digitado aparece no bloco do nome, na lista da etapa e nas linhas do diálogo.
- **Tracejado só para o que conta como aberto.** Vaga opcional e vaga sem opção usam a caixa sólida da decidida (FEAT-007).

## Textos

Fechados para a FEAT-032, revisados contra a NFR-USE-001 e o `design.md` §6 (termos da D40; nada de "removed", "invalid" ou "slot"). Os da FEAT-007 à FEAT-012 continuam, salvo o que esta tabela troca.

**Etapa**

| Onde | Texto |
| :-- | :-- |
| Eyebrow | "STEP 4 OF 8 · CHOICE" |
| Pergunta | sem mudança |
| Linha de regra | "You start with two professions. Choose each one, roll for it, or trade it for a language. The rest comes from your ancestry and your story." + `CORE p.23` |
| Contadores | "{d} of {t} decided" · "{n} open" |
| Roll all | "Roll all undecided · {n}" · nada a rolar: "Roll all undecided" + "Nothing left to roll in this step." |
| Anúncio | "Rolled {n} professions. {label}: {Tabela} {faixa}. … Still open in this step: {títulos}." · com uma: "Rolled 1 profession. …" |
| Lista de profissões | "{nome} · {printed}" · "Renamed with GM approval" · "{Tabela} {faixa}" · "A profession shows up here once you name it." |
| Origem da troca | "Trade of Profession 1" |

**Cartão da vaga**

| Onde | Texto |
| :-- | :-- |
| Título · dado | "Profession 1" · "d6 + d20" |
| Regime | "The book lets you choose any profession, or roll for one." + `CORE p.23` |
| Segmentos | "Roll" · "Choose" · "Trade for a language" |
| Roll | "Roll d6 + d20" · "Reroll d6 + d20" · "Roll d20" · "Reroll d20" · "{Reroll\|Roll} d20 keeps {Tabela}." |
| Choose | "Choose a type." · "Choose a result from {Tabela}." |
| Rolagem repetida | "Already yours from another result. It still counts." |
| Troca | "Trade this profession for:" · "Speak a new language" · "Read one you speak" · "Neither one lets you write it." |
| Troca sem opção | "You can already read every language you speak." · "You already speak every language listed here." |
| Trocada | "Traded for a language" |
| Chip | "Read and write (choose)" · "({Idioma})" · "(optional)" · "(nothing to choose)" |

**Nome**

| Onde | Texto |
| :-- | :-- |
| Rótulo | "Profession 1 name" · Story: "Profession name" |
| Ajuda | "Look up {Tabela} {faixa} in your book and type its name, or agree on one with your GM. Up to 100 characters." · com nome do pacote: "Type the name to use instead of Artisan. Up to 100 characters." |
| Marca | "Renamed with GM approval" · "Check this if it replaces the name in the book." |
| Nome do pacote | "The name that comes with this entry. You can use your own instead." |
| Ações, limite, recusas | os da FEAT-012: "Use this name" · "Cancel" · "Change name" · "Undo name" |

**Ler e escrever**

| Onde | Texto |
| :-- | :-- |
| Perguntas | "Extra language" · "Language to read" · "Language to read and write" |
| Motivos na opção | " · already yours" · " · you don't speak it" |
| Vaga sem opção | "You can already read and write every language you speak, so there's nothing to choose here." · "You can already read every language you speak, so there's nothing to choose here." |
| Opcional | "Optional. Only some specialties of this entry give you this. Check yours in the book, and leave this empty if it doesn't." + `CORE p.24` · "Undo choice" |
| Leitura mantida | "You no longer speak {Idioma}, but this choice still counts." |
| Rodapé | "Or decide later: it stays in Open decisions." · "Decided." |

**Diálogo**

| Variante | Título | Keep | Apply |
| :-- | :-- | :-- | :-- |
| Choose | "Change Profession 1 from {atual} to {novo}?" · aberta antes: "Change Profession 1 to {novo}?" | "Keep current profession" | "Apply new profession" |
| Roll, Reroll | "Use the new roll for Profession 1?" · aberta antes: "Use this roll for Profession 1?" | idem | idem |
| Profissão → troca | "Trade Profession 1 for a language to {speak\|read}?" | "Keep current profession" | "Apply new trade" |
| Troca → troca | "Change Profession 1 from a language to speak to a language to read?" | "Keep current trade" | "Apply new trade" |
| Troca → profissão | o título do Choose ou do Roll | "Keep current trade" | "Apply new profession" |

`{atual}` e `{novo}`: "{Tabela} {faixa}", "a language to speak" ou "a language to read". As notas estão em [by-profession-reroll](#by-profession-reroll).

## 7. Textos finais para os testes e contratos que mudam

**Textos finais do item 5 do §7 do technical-design** (`src/ui/screens/Builder.test.tsx`, bloco "Professions & languages step", l.2934; na T9):

| Linha | Hoje | Passa a |
| :-- | :-- | :-- |
| l.2935, 2962, 3009 | o `PROVISIONAL` presente | sai a constante; as duas asserções passam a `queryByText(…)` nulo |
| eyebrow (l.2947) | "Step 4 of 8" | "Step 4 of 8 · Choice" |
| linha de regra (l.2948) | o texto da FEAT-012 | "You start with two professions. Choose each one, roll for it, or trade it for a language. The rest comes from your ancestry and your story. CORE p.23" |
| contadores, Dwarf (l.2951, 3002) | nulo | "0 of 2 decided2 open" (`textContent` das pílulas) |
| contadores, idioma pendente (l.2982, 2997) | "1 language still open in Story" | "0 of 2 decided2 open1 language still open in Story" |
| contadores, Human (l.3020) | "Chosen 0 of 11 open" | "0 of 3 decided3 open" |
| regiões (l.2953) | "Professions", "Languages" | "Profession 1", "Profession 2", "Professions", "Languages" |
| provisório do Human | uma vez | uma vez, sem mudança; a `.fallback-list` só com a `language-or-profession` |

A linha de regra não estava na lista do item 5; entra aqui porque o §3.4 a deixa para este design. "None yet." e as linhas das listas não mudam. Os títulos dos dois testes que citam o texto provisório acompanham.

**Contratos de `e2e/`:** nenhum ajudante nem localizador muda por causa dos nomes daqui (tabela abaixo). Os números e as decisões a mais são os dos itens 6 e 7 do technical-design.

### Nomes novos contra os localizadores do e2e/ (C1)

Conferidos os `getByRole`, `getByText` e `locator(…)` de todos os arquivos de `e2e/` contra os nomes acima, nas telas onde aparecem. `e2e/` não tem `getByLabel`, `getByTitle` nem `getByPlaceholder`. Sem `exact`, o Playwright casa por substring e sem caixa.

| Localizador existente | Nome ou texto novo | Situação |
| :-- | :-- | :-- |
| `card(page, name)` = `region` sem `exact` (`story`, `impact`, `perf`, `languages`, `builder-dock`) | "Profession 1", "Profession 2" | Sem colisão: só roda na Story, com nomes de tabela. A caixa do ofício é `div`, sem papel nem nome. |
| `region` "Languages" com `exact` (`languages.spec.ts:57`) | "Professions", "Profession 1" | Sem colisão. "Criminal Professions" não é região. |
| `button` "Roll 3d6" (`story.spec.ts:42`, `:137`; `exact` em `impact`, `perf`) | "Roll d6 + d20", "Roll d20" | Sem colisão: nenhum contém "roll 3d6", e ficam noutra etapa. |
| `getByText('Choose' \| 'Roll' \| 'Write', { exact })` e os `radio` iguais | segmentos "Roll" e "Choose" | Sem colisão: escopo do grupo da tabela, na Story. |
| `grid(page, name)` = "{tabela} Choose a result." | "Profession 1 Choose a result from …" | Sem colisão: não contém "Choose a result." com o ponto, e fica noutra etapa. |
| `link` `/^Extra language\s*Story · Dwarf Background 13$/` e `/^Extra language or profession\s*…$/` | "Extra language" da troca, "Language to read" | Sem colisão: regex ancoradas, e o "onde" difere. |
| `main.getByText(/^\d+ open$/)` com 0 (`story.spec.ts:194`) | "2 open" | Sem colisão: roda na Story. |
| `getByText('1 open' \| '6 open', { exact })`, "Chosen 0 of 1" (`ancestry`, `attributes`, `story`) | "0 of 3 decided", "3 open" | Sem colisão: rodam noutras etapas. |
| `map.nth(3)` com "1 open" (`attributes.spec.ts:219`) | "3 open" | Muda pelo item 6 do technical-design. |
| `getByText("You can't make this choice here yet. …")` visível (`attributes.spec.ts:226`) | os cartões das vagas | Sem colisão: continua uma vez só, porque as raízes não entram na lista do fallback. |
| `heading` "Open decisions · {n}" | "Roll all undecided · 2" | Sem colisão: o novo é botão. Os números mudam pelo item 6. |
| `button` "Roll all undecided · 4" com `exact`, e o motivo "Every table in this step has a result." (`story.spec.ts`) | "Nothing left to roll in this step." | Sem colisão: outra etapa, outro texto. |
| `main.locator('.roll-card h2')`, `.roll-result__calc`, `.roll-result__entry`, `.effect-chip` | as mesmas classes nos cartões das vagas | Sem colisão: só lidas na Story, onde a caixa do ofício não as usa. |
| `button` "Use this name", "Change name", "Undo name", `textbox` "Secret Language name" com `exact` (`languages.spec.ts`) | os mesmos botões, "Profession 1 name" | Sem colisão: escopo do cartão da Background 13, que não tem ofício. |
| `getByText('Decided.')` e "Or decide later: …" (`ancestry.spec.ts:110`, `:193`) | os mesmos rodapés | Sem colisão: rodam na Ancestry. |
| `button` "Back", "Summary", "Cancel", "More", "Next: …", `Choose ${name}` | todos os botões novos | Sem colisão: nenhum novo contém esses textos; o "Cancel" existente é da Home. |
| `dialog.getByRole('listitem').filter({ hasText })` (`impact`, `languages`, `ancestry`) e "Keep current ancestry", "Apply new ancestry", "Keep current result", "Apply new result" com `exact` | "Keep current profession", "Apply new trade", as linhas novas | Sem colisão: esses testes não decidem profissão, e as ações são `exact`. |
| `radio` `/your choice/` e "Dwarf" (`ancestry.spec.ts`) | "5 Religious Professions", os idiomas | Sem colisão: outra etapa. |
| `getByRole('status')` filtrado por texto (`attributes.spec.ts:181`) | o anúncio do Roll all | Sem colisão. |

A conferência do §7 do technical-design se confirma nos seis pontos.

**Como escrever os localizadores novos** (T7, T8 e T10):

| O quê | Localizador |
| :-- | :-- |
| a vaga | `page.getByRole('region', { name: 'Profession 1', exact: true })`; tudo o mais no escopo dela |
| os segmentos | `getByRole('radiogroup', { name: 'Profession 1', exact: true })`, e clicar pelo texto: `getByText('Trade for a language', { exact: true })` |
| um tipo | no grupo `{ name: 'Profession 1 Choose a type.', exact: true }`: `getByText('Criminal Professions', { exact: true })` |
| uma entrada | no grupo `{ name: 'Profession 1 Choose a result from Criminal Professions.', exact: true }`: clicar `getByText('7', { exact: true })`; conferir `getByRole('radio', { name: '7 CORE p.24', exact: true })`. Sem `exact`, "7" casa com "17" |
| "already yours" | o `radio` com `toBeDisabled()` e `toHaveAccessibleDescription('already yours')`; nos não falados, `"you don't speak it"` |
| rolar | `getByRole('button', { name: 'Roll d6 + d20', exact: true })`: sem `exact`, casa com "Reroll d6 + d20"; idem "Roll d20" |
| os dois cálculos | `.roll-result__calc` no escopo da vaga, `nth(0)` o d6 e `nth(1)` o d20 |
| o nome | `getByRole('textbox', { name: 'Profession 1 name', exact: true })` |
| a marca | conferir `getByRole('checkbox', { name: 'Renamed with GM approval', exact: true })`; clicar no texto do rótulo, porque o `input` é oculto |
| a troca | o grupo `{ name: 'Profession 1 Trade this profession for:', exact: true }` |
| o idioma | o grupo `{ name: 'Language to read', exact: true }`: sem `exact`, casa com "Language to read and write" |
| as listas | `region` "Professions" e "Languages" com `exact`; `listitem` com `toHaveText(/^Common Tongue\s*Speak and read\s*Dwarf \(speak\), Trade of Profession 1 \(read\)$/)` |
| Open decisions | no `aside`, ancorados: `/^Profession 1\s*Professions & languages$/`, `/^Profession 1 name\s*Professions & languages · Criminal Professions 7$/` |
| o diálogo | `getByRole('dialog')` sem nome; ações com `exact` |
| o ofício | no `card(page, 'Dwarf Background')`: `getByRole('textbox', { name: 'Profession name', exact: true })` |
| Firefox e o axe (C23) | página nova no mesmo contexto, só no projeto `firefox`, com a espera pelo texto: `target.getByText('Bell-counter', { exact: true }).first()` (o nome aparece no cartão e na lista) |

Atenção: o nome decidido aparece duas vezes na página, no cartão e na lista. Todo `getByText` dele leva o escopo da região.

## Escalações e pendências

Uma escalação para a ux-foundations, aplicada e re-verificada. Nenhuma para o detailed-design: os dados do desenho vêm todos do §3 do technical-design. Nenhuma pergunta aberta.

- **E13. `checkbox`: a caixa de 18px não tinha token** (`design.md` §2 e §4; `tokens.json`).
  - **O que faltava:** o §4 pedia "caixa 18px", e nenhum `--size-*` tinha esse valor. É a primeira tela com `checkbox`, e o §9 proíbe número solto no código.
  - **Telas:** SCR-WEB-010 e SCR-WEB-009 (o formulário do nome de profissão); adiante, o "This result has a rules effect" da FEAT-019.
  - **Alternativas:**
    - **A (escolhida pelo usuário em 2026-12-13): token novo `size.checkbox` = 18px** (`--size-checkbox`). Prós: mantém a medida do §4 e do wireframe; o ícone `check` de 16px cabe com a borda de 1px. Contra: um token a mais. Precedente: o `size.roll-value` (E8).
    - **B: a caixa passa a `--size-icon-md`, 20px.** Prós: sem token novo. Contras: muda o §4, e o token é de ícone, não de controle.
    - **C: a caixa passa a `--size-icon-sm`, 16px.** Prós: sem token novo. Contras: muda o §4; sobram 14px por dentro, e o ícone de 16px não cabe.
  - **Situação:** aplicada: `size.checkbox` no `tokens.json` (`40eb39d`) e `--size-checkbox` no `design.md` §2 e §4 (`8d3c319`). A T7 já pode usar a variável.
  - **Re-verificação de 2026-12-13** (`8d3c319`), sem mudança no desenho:
    - **SCR-WEB-010:** os estados com o formulário do nome e a marca (profession-name-open, profession-name-refused, profession-name-again, profession-name-undone, printed-name) conformam, com a caixa em `--size-checkbox`. O profession-named e o step-lists dizem a marca em texto, sem `checkbox`; os outros estados não o usam.
    - **SCR-WEB-009:** o artisan-name conforma, pelo mesmo formulário do printed-name. Os estados das outras features não usam o `checkbox`.
    - **SCR-WEB-007 e moldura:** não usam o `checkbox`.

Para as tarefas, além do §3.4 do technical-design:

- **T7:** o `FieldsStep` passa a receber a sessão e o snapshot; as raízes e as descendentes delas saem da lista de pendências do `FallbackStep`; o contador "decided" vale para etapa com vaga `table`; conferir no DOM o `aria-describedby` e o `data-focus-ring` do `Checkbox` (C4).
- **T8:** `languagesElsewhere` filtra por `of: 'language'`, porque a vaga `name` agora também é de profissão; nas grades de leitura, o valor de cada `radio` precisa distinguir dois nomes do mesmo idioma.
- **Nota para a FEAT-020** (tela do log): a entrada de log de uma escolha de idioma não diz a habilidade (falar, ler, ler e escrever). Aqui o rótulo "Language" basta; a tela do log pode precisar do dado.
- **RTM:** recebe este `ui-design.md` na Design ref das FRs que as telas daqui realizam: FR-STEP-015, 016, 017, 019, 020; FR-DEC-002, 006, 009, 010, 011, 013, 015, 018, 023, 024; FR-FLOW-009, 011; FR-CHG-003, 004, 005, 010, 018. A FR-DEC-016 fica de fora: o contador não aparece na tela.
