# Technical Design: FEAT-032 — Vagas de profissão

> Feature de: `docs/implementation-plan.md` §3 (E3) e §4 (posição 8) · Épico: E3 Construtor de nível 0
> Implementa: FR-STEP-016, 017, 019; FR-DEC-006; FR-DEC-009 (parcial: profissões); FR-DEC-013 (parcial: profissões e troca); FR-DEC-016 (parcial: rolagem encadeada); FR-CONT-008 (parcial: ligações entre tabelas). Reusa a FR-DEC-010, completa no RTM desde a FEAT-012 (decisão do usuário, A′), citada nos testes
> Realiza: UC-005 (2, 2a, 3b, 3c, 2d, 2e) · UC-007 (1 a 4, 1a, 3a) · Telas: SCR-WEB-010, e na SCR-WEB-009 só o ofício da Artisan, desenhadas pelo ui-design
> Status: Verified · Data: 2026-12-12 · Decisões do usuário de 2026-12-12: D2 a D6; de 2026-12-13: D9 e D16 · Emendas de 2026-12-13 e 2026-12-14 (§8)

## 1. Intenção

Todo personagem ganha as duas profissões iniciais: rolar d6 + d20 num clique, escolher pela faixa, ou trocar a profissão por um idioma. O jogador digita o nome da profissão, que o pacote não traz (D36), e pode marcar que o nome foi combinado com o mestre. As profissões que dão leitura e escrita abrem essa escolha junto do resultado. É a oitava fatia porque usa o mecanismo de concessão por entrada da FEAT-012 e cria a rolagem encadeada e a vaga de profissão, de que o Human (FEAT-016) e o Clockwork (FEAT-017) dependem.

## 2. Contexto do código

Levantado no `70070dc` (CI 48800626573 verde: 255 passed, 60 skipped, sem flaky), por leitura de código e por uma sonda descartável numa worktree fora do repositório, já removida. A sonda teve as mudanças de tipo da §3 (`tsc -b`), um motor e uma cascata mínimos e o pacote da §4. Com ela rodaram o Vitest inteiro e o Playwright em `chromium` e `mobile-chrome` (`--retries=0 --workers=1`). O que ela mostrou está no §5 e no §7.

- **Convenções:** comandos do `app` com resultado discriminado; pipeline da FEAT-011 §3.2; snapshot antes da gravação (D11 da FEAT-007; C2); schemas estritos; nome de teste começa pelo FR; `ui` não importa `content`, `storage` nem `dice`.
- **Pontos que esta feature estende:**
  - `slotTree` (`src/engine/evaluate.ts:631`): raiz só `choose-entity` de ancestralidade e `attribute-shift`;
  - `tableSlots` (`:773`) e `tableView` (`:702`): só abrem `roll-effect` e vaga de idioma; a entrada não abre tabela;
  - `languageSlots` (`:821`): só fala; `withOwned` (`:470`) conta todo idioma da ancestralidade, com qualquer habilidade (pendência do aceite da FEAT-012);
  - `gains` (`:502`): idioma sempre com `speak`, e profissão só por concessão;
  - `rollAllKeys` (`:856`): não muda;
  - `roll` e `rollAll` (`src/app/session.ts:595`, `:656`): uma decisão por vaga, sem filhas; `rollAllChange` (`src/app/changes.ts:163`) não trata ativa que sai;
  - `FieldsStep.tsx` e o texto provisório `professionsLater` (`copy.ts`).
- **Leitores que os tipos novos quebram** (saída do `tsc -b` da sonda; C8): `session.ts:250` e `evaluate.ts:674` (`decrease` e `increase` sobre o valor da decisão, agora com mais formas de objeto); `copy.ts`: `resultCalc`, `languageOrigin`, `shortValue`, as partes da linha de decisão e a linha vinda do log; `ImpactDialog.tsx:243` e `:248`; `TablesStep.tsx:317`, `:318` e `:755`. **Sem erro de tipo, achados por leitura:** `pendingIn` (`copy.ts:81`, só olha `optional`), `decisionTitle` (a vaga raiz `table` teria o título "Profession Types" nas duas, e a `name` de profissão o nome da tabela), `isTablesStep` (`copy.ts:76`: falso com vaga raiz, então a etapa continua no `FieldsStep`), `appliedTarget` (`Builder.tsx:275`) e o `stepRoot` (`Builder.tsx:203`).
- **Conteúdo, no PDF do core** (página impressa = PDF − 1; `pdftotext -layout` e `-table`). Nenhum texto entra (P22).
  - **Conferido de novo em 2026-12-12:**
    - Profession Types (p.23): d6, seis entradas de faixa única, na ordem Academic, Common, Criminal, Martial, Religious, Wilderness, cada uma mandando rolar o d20 da tabela do tipo. Só a 1 tem efeito: ler e escrever um idioma que se sabe falar. As notas do wireframe nos princípios davam a ordem como não verificada: confere;
    - faixas: Common, Criminal e Academic (p.24), 1 a 20, uma por entrada; Martial (p.24), 14 entradas: 1, 2, 3–4, 5, 6, 7, 8, 9–10, 11–12, 13–15, 16, 17–18, 19, 20; Religious (p.25), 11 entradas: 1–2, 3–4, 5, 6, 7–8, 9–10, 11–12, 13, 14–16, 17–18, 19–20; Wilderness (p.25), 17 entradas: 1, 2, 3, 4, 5–6, 7, 8–9, 10, 11, 12, 13, 14, 15–16, 17, 18, 19, 20;
    - efeitos: Religious 1–2, 3–4, 9–10 e 11–12 dão ler e escrever um idioma que se conhece; Common 4 (Artist), o mesmo, só com dois dos meios. **Nenhuma outra entrada** das seis tabelas tem efeito ou concessão;
    - **seis entradas da Common pedem uma especialidade**: 3, 4, 9, 13, 14 e 16. O §2 da FEAT-012 não registrava isso (D4);
    - Starting Professions e Languages (p.23): duas profissões, escolhidas ou roladas; uma profissão se troca por falar outro idioma ou por ler um que já se fala, sem escrita;
    - Altering Professions (p.24): trocar uma profissão listada por outra, falando antes com o mestre. O texto não distingue nome digitado de nome trocado (D2);
    - Dwarf Background 12 (p.19): soma a profissão artisan, qualquer uma.
  - **Só herdado do §2 da FEAT-012:** os idiomas (p.10) e o que cada ancestralidade dá (p.11, p.17); as erratas do core (10oct17, 19nov17) sem toque em profissão ou idioma; a Clockwork Background 2 e 14.
  - **Não verificado:** nada do que entra no pacote.
- **Divergências do plano:** a linha lista `dice` entre os blocos. O módulo `dice` não muda: a cascata é do `app`, com o `rollDice` de hoje (emenda 1 do §8). A coluna UCs (UC-005, UC-007) confere com o RTM das FRs do cabeçalho: sem emenda.

## 3. Contratos

### 3.1 Formato do pacote (acréscimos ao `format: 1`)

```ts
Ability = 'speak' | 'read' | 'write'

step.slots[nome] += { kind: 'table', name: string, table: TableId,      // vaga raiz de tabela; `name` rotula a vaga ("Profession 1")
                      trade?: Record<localName, { abilities: Ability[] }> }  // trocar o resultado por um idioma (p.23)
table += { names?: true }          // as entradas são nomes curtos a digitar (D36), não descrições
Entry += { repeatable?: true }     // a entrada pede uma especialidade: pode se repetir (D4)
EntryGrant =
  | { kind: 'language', abilities?: Ability[], optional?: true }   // ausente = ['speak'] (Background 13, sem mudança)
  | { kind: 'profession', table: TableId, entry: EntryKey }        // FEAT-012
  | { kind: 'table', table: TableId }                              // a ligação: rolar a tabela indicada (FR-DEC-006)
```

**Regras de formato verificadas na carga**, com caminho no arquivo:
- `slots[…].table` e `grants[…].table` existem no livro e são `table:`;
- o grafo das concessões `table` entre tabelas não tem ciclo (a cascata sempre termina);
- o id de uma troca começa por letra, para nunca coincidir com uma chave de entrada na chave da vaga filha;
- `repeatable` só em tabela com `names`; `entity` nunca em tabela com `names` (D38);
- `abilities` sem repetição;
- o `name` de entrada continua só para entrada referenciada (FEAT-012 §3.1).

O `name` da vaga raiz é rótulo do gerador, como o `name` de uma etapa, não texto do livro.

### 3.2 `engine`

**Modelo da encadeada** (D7): mãe e filha pelo `childKey`. A raiz é uma vaga `table` da Profession Types; a entrada vigente abre, pela concessão `table`, outra vaga `table`. As chaves:

| Vaga | Chave |
| :-- | :-- |
| profissão 1, o tipo | `profession-1` |
| a tabela do tipo 3 | `profession-1=3/profession` |
| o nome da entrada 7 | `profession-1=3/profession=7/name` |
| ler e escrever do tipo 1 (Academic) | `profession-1=1/language` |
| ler e escrever da Religious 1–2 | `profession-1=5/profession=1-2/language` |
| trocada por falar · por ler | `profession-1=speak/language` · `profession-1=read/language` |
| nome de um idioma `typed` falado pela troca | `profession-1=speak/language=secret-language/name` |
| ofício da Background 12 | `ancestry=dwarf/background=12/profession` |

Todas passam no `slotKey` de hoje. Toda filha fica na etapa da mãe, com `source` = a tabela (o `typed`, o idioma) e o `label` da raiz.

```ts
SlotBase += { label?: string }                      // na raiz `table` e em toda descendente: "Profession 1"
SlotView (table) : source pode ser null (raiz); `grant` da raiz = o nome da vaga
TableMode += 'trade'                                // só na vaga com `trade`
TableResult += { mode: 'traded'; trade: string }    // sem entrada e sem `value` na vaga
TableView += { names?: true; trade?: TradeView[] }
TradeView = { id: string; abilities: Ability[]; slot: SlotKey; unavailable?: true }
EntryView += { repeatable?: true; owned?: true }
EntryGrantView =
  | { id; kind: 'language'; slot; abilities: Ability[]; optional?: true }
  | { id; kind: 'profession'; table; entry; name }
  | { id; kind: 'table'; slot: SlotKey; table: TableView }       // a tabela ligada inteira, para escolher antes de decidir o tipo

SlotView (choose-entity) += { abilities?: Ability[]; unavailable?: true; named?: string }   // `abilities`: em toda vaga de idioma
EntityOption += { ineligible?: 'not-spoken'; named?: NamedLanguage }                         // `named`: o valor a decidir num `typed`
NamedLanguage = { language: LanguageId; name: string }
SlotView (name) : of: 'language' | 'profession'; grant: string;
                  optional?: true; printed?: string; approved?: true     // `printed`: o nome do pacote ("Artisan")

OpenDecision += { label?: string; abilities?: Ability[]; of: 'language' | 'profession' na `name` }
GainedProfession = { table; entry; name; printed?: string; approved?: true; origin: ResultOrigin }
GainOrigin += { kind: 'trade'; key: SlotKey; stepId; label: string; slot: SlotKey }
countsAsOpen(slot: SlotView): boolean               // a regra única de "conta como decisão aberta"

Impact += { replaced?: Replaced[] }                 // as substituídas na própria vaga, fora a de `change` (D15)
Replaced = { key: SlotKey; from: SlotView; to?: SlotView; undone: Decision }
```

- **Vaga raiz `table`.** Gerada para toda ancestralidade. Modos: `roll`, `choose` e `trade`, sem `write` nem `enter`, porque o regime das tabelas é `choice` (FR-DEC-003, 004; A5.1). As filhas `table` têm `roll` e `choose`.
- **Etapa bloqueada.** As vagas de uma etapa `locked`, as raízes e as descendentes (ex.: o nome aberto de uma profissão gravada), não entram em `openDecisions`: ainda não há o que fazer nelas (FR-FLOW-004; UC-007, pré-condição). Um personagem novo continua com uma pendência, a Ancestry. As decisões guardadas nessas vagas não são tocadas.
- **Nome de profissão** (`name`, `of: 'profession'`; D2, D3). A entrada vigente de uma tabela com `names`, ou a apontada por uma concessão `profession`, abre a vaga do nome:
  - sem nome no pacote: obrigatória (FR-DEC-009: em branco conta como aberta);
  - com nome no pacote (Artisan): `optional`, com `printed`. Nunca conta como aberta; sem decisão, vale o nome do pacote.
  - Vale a decisão `written`. `entity` = a tabela do nome, `from` = a tabela e a entrada que o deram.
- **Profissões ganhas** (`gained.professions`): uma por entrada vigente de tabela com `names` e `field: 'professions'`, e uma por concessão `profession`, na ordem das vagas. `name` = o digitado, ou o do pacote; com os dois, `printed` traz o do pacote. Sem nenhum, a profissão não entra, e a vaga do nome é a pendência. Duas iguais são duas linhas.
- **Vaga de idioma por habilidade.** `abilities` diz o que a vaga dá:
  - com `speak` (Background 13; troca `speak`): todos os idiomas vigentes; o `typed` abre a vaga `name`, como na FEAT-012;
  - sem `speak` (troca `read`; Academic, Religious e Artist, `read` e `write`): os idiomas com nome, na ordem do pacote, e depois um por idioma `typed` **falado e nomeado**, pelo nome digitado (D14 da FEAT-012). O que o personagem não fala vem com `ineligible: 'not-spoken'`, esmaecido com o motivo (P31). O `typed` que ainda não tem nome não aparece. Não abre a vaga `name`.
- **"Already yours" por habilidade** (FR-DEC-013; substitui o `withOwned`). Numa vaga, conta o que o personagem tem por **outra origem**: a ancestralidade e as outras vagas, sem a própria nem as descendentes dela. `owned` quando ele já tem todas as `abilities` da vaga naquele idioma: falar desabilita os que já fala; ler, os que já lê; ler e escrever, os que já lê **e** escreve. Na vaga com `speak`, nunca num `typed` (D3 da FEAT-012); na de leitura, o `typed` aparece pelo nome, é um idioma só, e a regra vale para ele.
- **"Already yours" das profissões.** `owned` na entrada de tabela com `names` que o personagem já tem por outra origem (outra vaga, ou concessão `profession`), nunca numa `repeatable` (D4). Vale também nas tabelas aninhadas em `grants`. Os tipos nunca são `owned`.
- **Nenhuma opção disponível** (D6). Numa vaga de idioma sem decisão, `unavailable: true` quando toda opção está `owned` ou `ineligible`: as mesmas marcas que a tela usa para esmaecer. Serve só à contagem: `countsAsOpen` é "obrigatória, sem decisão, sem `unavailable`", e dela saem `open`, `total`, `openDecisions` e o status da etapa. A validade não a lê (D9 da FEAT-012). Na troca, a `TradeView` sem opção tem `unavailable`, e a tela a esmaece.
- **Validade na leitura** (ADR-004 §1). Troca: o id existe em `trade` da vaga; não leva `book`, porque a regra é da etapa, não da tabela. Idioma: o valor está no domínio da vaga. Na de falar (`abilities` com `speak`), é o id de um item `language` vigente; na de leitura, o id de um idioma com nome ou, num `typed`, só o `NamedLanguage`, porque o id sozinho não pertence à vaga. **Falar não entra na validade** (D5): se o idioma falado sai, a leitura escolhida continua valendo. A opção escolhida continua na lista: o idioma com nome, com `ineligible`; o `typed` que já não é falado, acrescentado no fim com o nome gravado e `ineligible`.
- **Idiomas ganhos.** Cada vaga de idioma entra com as suas `abilities` e a origem: o resultado, como hoje, ou `trade`, com o `label` da vaga. A junção é a de hoje (`joinLanguages`).
- **`rollAllKeys`** não muda. A etapa tem o "Roll all undecided" (D8).
- **`impact`** ganha só o `replaced` (abaixo); a assinatura e os outros campos não mudam. `reopened` continua "aberta depois, decidida antes" (FR-CHG-012). **Uma vaga que volta a contar porque ganhou opção não é reaberta:** nenhuma decisão saiu dela. Ela aparece em Open decisions e nos contadores pela visão nova, e, se a mudança não suspende nem restaura nada, aplica sem diálogo (FR-CHG-002). Ex.: a Background 13 com Elvish faz voltar a contar a segunda vaga de ler e escrever. O inverso também vale: decidir a última opção numa vaga tira a outra da contagem.
- **As substituídas no `impact`** (D9, D15). No `roll(k)`, a raiz fica como hoje, em `change` (`from`, `to`) e `undone`. Cada filha rolada de novo é um item de `replaced`, com os mesmos `from`, `to` e `undone`, na ordem das vagas de antes (a mãe antes da filha). Sai da comparação, sem parâmetro novo: é a ativa de antes, de vaga diferente de `key`, que não está guardada depois. O `to` é a vaga decidida na visão de depois; no `roll(k)`, sempre existe. A substituída não entra em `setAside`, `restored` nem `stays`, e não muda o `needsDialog`. Sem nenhuma, o campo falta: é o caso de toda mudança de uma vaga só e do Roll all (`key` nulo), em que nenhuma ativa sai. É também o do `choose`: só o primeiro elo que muda, que é a `key`, pode tirar uma ativa. A guardada que continua guardada (§3.3, `choose`) não entra em lista nenhuma, porque não é ativa nem antes nem depois.

**Contrato da cascata** (FEAT-012 §3.2): continua inteiro, porque a filha é uma vaga `table` pelo `childKey`. Precisões:
- **Sorteio por nível:** primeiro todas as vagas pedidas, na ordem das vagas; depois, numa reavaliação, todas as filhas `table` da mesma etapa das entradas sorteadas que a regra abaixo manda rolar; e assim até não haver mais. Duas profissões custam duas reavaliações. As entradas de log saem na ordem das vagas da visão final (a mãe, a filha dela, a próxima mãe).
- **Que filhas se rolam** (D9). Uma filha `table`, da mesma etapa, de uma vaga que o comando acabou de rolar está, no candidato, num de três casos:
  1. **sem ativa:** é rolada (o contrato da FEAT-012);
  2. **com a mesma ativa que tinha antes do comando:** é rolada de novo, e a ativa sai, substituída na própria vaga (FR-DEC-015). Só ocorre quando a mãe cai no mesmo valor, porque então a chave da filha não muda;
  3. **com uma ativa que antes não valia:** foi restaurada (FR-CHG-018). Não é rolada, e a cascata não desce por ela.

  A regra se repete nas filhas de cada vaga rolada, em profundidade, com qualquer número de níveis. O caso 2 só existe no `roll(k)` de uma vaga com ativa. No Roll all ele não ocorre: toda vaga pedida está sem ativa, e uma raiz sem ativa não gera filha, então nenhuma filha tinha ativa antes. `decide`, `choose` e `enter` não rolam, e a regra não os toca.
- **Só as vagas `table` se rolam de novo.** As outras filhas seguem a chave: o nome, a leitura e a escrita da entrada que sai ficam suspensos, pelo diálogo; a leitura do tipo 1 (`profession-1=1/language`) fica, se o tipo se repete. Se o d20 também cai na mesma entrada, nenhuma chave muda, nada fica suspenso, e a mudança aplica direto. O `roll` da filha rola só o d20.

### 3.3 `app`: sessão

```ts
session.choose(links: { key: SlotKey; value: EntryKey }[]): Promise<DecideResult>       // novo: escolher nos dois níveis
session.write(key, text, options?: { approved?: boolean }): Promise<DecideResult>       // a marca do mestre (D2)
session.decide(key, value)      // aceita também { trade } e NamedLanguage
PendingChange e DecideResult    // sem mudança
```

- **`roll(k)` numa vaga `table`:** Roll d6 + d20. A cascata monta o candidato; uma escrita, uma entrada `decision` por tabela rolada, cada vaga com o seu `rolls` (FR-DEC-016). O contador é da vaga: a da tabela do tipo 3 e a do tipo 5 contam separadas. A ativa de cada vaga rolada, a raiz ou uma filha rolada de novo (§3.2; D9), sai como `undone` `replaced`, com `by` = a `decision` nova da mesma vaga. Ordem do log: por vaga rolada, na ordem das vagas, a `decision` e, logo depois, a `undone` dela, se havia ativa; no fim, as `set-aside` e as `restored`. Com uma vaga só, é a ordem de hoje (FEAT-011 §3.2). O `impact` leva `key` = `k`.
- **`rollAll(step)`:** os mesmos passos, com todas as chaves; `pending.keys` traz todas as roladas, na ordem das vagas, inclusive as da cascata. Vale também na Story, onde nenhuma entrada do MVP abre tabela.
- **`choose(links)`** (D10): a primeira chave é uma vaga viva; cada seguinte é o `slot` da concessão `table` da entrada escolhida antes. Recusas sem escrita: `unknown-slot`, `invalid-value` (entrada ou ligação que não existe), `change-pending`. Os primeiros elos iguais à ativa são pulados (trocar a entrada dentro do mesmo tipo não mexe no tipo rolado); se nada muda, `ok` sem gravar. Um diálogo e uma gravação só. `pending` com `kind: 'decide'` e `key` = o primeiro elo que muda. O `decide` numa vaga `table` continua valendo. **Escrita de cada elo** (D16): as regras da FEAT-011 §3.2, aplicadas em sequência, com a ativa da vaga **antes do comando**, não a do documento do elo anterior:
  - **a vaga tinha ativa antes do comando:** substituição; só essa ativa sai do documento, como desfeita;
  - **não tinha** (aberta, ou ainda não gerada, como a filha de um tipo que mudou): vaga aberta. A decisão nova ocupa `decisions[k]`, e os candidatos que já estavam na vaga, inclusive o que o elo anterior restauraria, ficam guardados em `earlier[k]`, na mesma ordem, com a marca e sem entrada de log sobre eles (ADR-004 §3);
  - **contador:** a escolhida leva o `rolls` da prévia, que é a ativa de antes do comando ou, sem ela, a que estava em `decisions[k]` (D5 da FEAT-011);
  - **a mesma entrada:** se a escolhida é a da guardada que o elo anterior restaura, o elo não muda nada: ela volta como foi gravada (modo, faces, `rolls`, `logged`), sem decisão nova, e vai ao diálogo em `restored` e ao log como `restored`. É o caso 3 da regra das filhas (§3.2) e o "valor da ativa" do `decide`, que vale em qualquer modo (D13 da FEAT-009). Uma guardada mais antiga da vaga, que não voltaria, não conta: a escolha dela é uma decisão nova.
- **Trocar:** `decide(raiz, { trade })`: decisão `chosen`, sem `book`, com o `rolls` da prévia (D5 da FEAT-011). É substituição na própria vaga, nos dois sentidos (FR-DEC-018; D40 (4)): as filhas da profissão (entrada, nome, leitura e escrita) ficam suspensas com o diálogo e voltam se a raiz voltar ao mesmo valor. Depois, `decide` na vaga de idioma.
- **Escolher o idioma:** `decide(vaga, id)`, ou `decide(vaga, option.named)` no `typed` da leitura. Aceita toda opção da vaga, também a esmaecida (P7; D9 da FEAT-012); a tela é que a desabilita. Fora das opções, `invalid-value`.
- **Nomear, renomear e apagar:** `write` e `clear` na vaga `name`, com as recusas da FEAT-012. `approved` só vale com `of: 'profession'`; noutra vaga, `invalid-value`. Sem `options`, sem marca. O mesmo texto com a mesma marca devolve `ok` sem gravar; mudar só a marca é uma substituição. `clear` na Artisan volta ao nome do pacote.
- **Keep de uma rerrolagem com cascata** (FR-CHG-010): vai ao log um par `decision` e `undone` `declined` por tabela rolada, na ordem das vagas. O contador sobe em toda vaga rolada que tinha ativa **antes do comando**: a raiz e, quando o tipo se repete, a filha (FR-DEC-016 e ADR-004 §1: o contador conta a rolagem recusada). A filha rolada sem ativa não tem contador a subir. O `keep` lê as vagas com ativa em `impact.change.from` e em `impact.replaced`, nunca na visão de depois, em que toda vaga rolada está decidida.
- **Log:**
  - troca: `slotKind: 'table'`, `subject` a Profession Types, `source` a etapa (CORE p.23), `result: { trade }`;
  - nome de profissão: `slotKind: 'name'`, `subject` a tabela do nome, `source` a procedência dela, `result: { text, approved? }`, `origin` a tabela que o deu;
  - leitura de um `typed`: `result.entity` com o id do idioma e o nome digitado.
- **`causeOf`:** a D13 da FEAT-012 continua valendo, também com a D9 e para as suspensas. A validade depende só das regras e da própria decisão (D5), e a geração de uma vaga, só das ativas das ancestrais; então, com o documento de antes assentado, toda suspensa ou restaurada descende de uma vaga rolada que mudou de valor. A causa é a `decision` da rolada mais funda: o nome da entrada que sai aponta para o d20, não para o d6 que repetiu o tipo. A filha substituída não recebe marca, então não precisa de causa.

### 3.4 `ui`: pontos de integração

| Elemento | Fonte |
| :-- | :-- |
| As duas vagas | vagas `table` da etapa com `source` nulo, pelo `label`; modos em `table.modes` |
| Roll d6 + d20 | `session.roll(raiz)`; resultado: `result` da raiz e o da filha (`grants` `table` da entrada vigente → vaga pelo `slot`) |
| Choose: tipos e faixas | `table.entries` da raiz; em cada uma, o `grants` `table` traz a `TableView` ligada (nome, faixas, página, `owned`, `name`). Olhar os tipos é estado da tela, sem comando. Escolher: `session.choose([tipo, entrada])` |
| Campo "Name" e a marca do mestre | vaga `name` (`of: 'profession'`): `value`, `printed`, `approved`, `optional`; `session.write(key, texto, { approved })`, `session.clear(key)` |
| Trade for a language | `table.trade` (`abilities`, `unavailable`); `session.decide(raiz, { trade: id })`; depois a vaga de idioma em `slot` |
| Falar, ler, ler e escrever | vaga `choose-entity` `of: 'language'`: `abilities`, `options` (`owned`, `ineligible`, `typed`, `named`), `unavailable`, `optional` |
| Ofício da Artisan na Story | vaga `name` filha da Background 12, junto do resultado, opcional |
| Roll all undecided | `rollAllKeys(view, step.id)`, `session.rollAll(step.id)` |
| Lista de profissões | `gained.professions`: `name`, `printed`, `approved`, `origin` |
| Lista de idiomas | `gained.languages`, com a origem `trade` |
| Cabeçalho | `regime: 'choice'`; contadores da etapa |
| Rótulos das pendências | `OpenDecision`: `label`, `of`, `abilities`, `table`, `from` |

- **Controle de cada vaga** (item 7 do pedido): profissão é escolha por faixa, então a grade de faixas do `range-grid`, com o "Name"; a vaga de idioma é `choose-entity`, então a variante de entidade. O "already yours" vale nas duas. A escolha final é do ui-design.
- **Textos "Keep current choice" e "Apply new choice"** (item 8): continuam inalcançáveis. As vagas novas com dependentes são `table` (a raiz, também trocada, e a tabela do tipo) e idioma; a `name` não tem filhas. O ui-design decide as ações do diálogo para profissão e troca (o ramo `table` diz hoje "result").
- **Resumo vivo:** nada novo, salvo os idiomas, que já saem de `gained.languages`. Profissões no resumo e na ficha são da FEAT-018.
- **D11 e C2:** todo estado começa pelo snapshot; a continuação depois do `await` só trata a recusa.
- **Pendências para o ui-design:**
  - o leiaute das duas vagas e onde ficam a lista de profissões e a de idiomas; a saída do provisório; a pergunta, a linha de regra e os contadores da etapa;
  - o Reroll da raiz ("d6 + d20"), que rola os dois dados também quando o tipo se repete, e o só do d20 (D9);
  - o resultado quando o Reroll da raiz cai num tipo com profissão guardada: ela é restaurada, sem rolar o d20 (D9);
  - a marca "Renamed with GM approval": quando aparece, e o nome do pacote ao lado do digitado;
  - a vaga `unavailable` e a troca `unavailable`, com o motivo e sem cara de pendência; o idioma `not-spoken`; a leitura escolhida de um idioma que já não se fala;
  - a Artist: a subdecisão opcional, com a condição em palavras próprias (P22), e a página;
  - o diálogo com a raiz e a filha substituídas (`impact.change` e `impact.replaced`): Current e New com as duas tabelas; e, quando o tipo muda, a tabela do tipo novo na coluna New; `appliedTarget` e o foco para a troca, a profissão e o `choose`;
  - a pendência da tabela do tipo aberta sozinha (só por `clear` ou versão nova do pacote);
  - rolagem que cai numa entrada `owned`: vale (P7); dizer ou não;
  - C1 e C18 com os nomes finais.

## 4. Mudanças de esquema

**IndexedDB:** nenhuma. **Documento, `schema: 1`, sem migração** (ADR-005: só alarga):

```ts
chosen.value   += { trade: localName } | { language: LanguageId, name: string (1 a 100, aparado) }
written        += { approved?: true }
DecisionEntry.result += { trade: localName };  { text } += approved?: true
```

Conceitualmente, são valores e uma marca da Decisão (ADR-004 §1) sobre vagas (architecture.md §12). Nenhuma entidade nem fronteira nova. Idioma e tabela já são itens (ADR-003 §1); profissão não é entidade (D36).

**Pacote `packs/sotdl.core.json`:** só acréscimos; nenhum id muda ou sai. `CONTENT_VERSION` continua `0.0.0`.

| Item | Dados | Página | Conferido |
| :-- | :-- | :-- | :-- |
| `table:profession-types` | "Profession Types", d6, `choice`; 1 a 6, cada uma com `grants.profession` = `{ kind: 'table', table }` para `academic-`, `common-`, `criminal-`, `martial-`, `religious-` e `wilderness-professions`, nesta ordem; a 1, também `grants.language` = `{ kind: 'language', abilities: ['read', 'write'] }` | 23 | 2026-12-12 |
| `table:academic-professions`, `table:criminal-professions` | "Academic Professions", "Criminal Professions", d20, `choice`, `field: 'professions'`, `names`; 1 a 20 vazias | 24 | 2026-12-12 |
| `table:common-professions` | ganha `field: 'professions'` e `names`; `repeatable` na 3, 4, 9, 13, 14 e 16; a 4, `grants.language` com `['read', 'write']` e `optional` | 24 | 2026-12-12 |
| `table:martial-professions` | como as outras, com as faixas do §2 | 24 | 2026-12-12 |
| `table:religious-professions` | idem; 1–2, 3–4, 9–10 e 11–12 com `grants.language` `['read', 'write']` | 25 | 2026-12-12 |
| `table:wilderness-professions` | idem, faixas do §2 | 25 | 2026-12-12 |
| `step:professions-languages` | `regime: 'choice'`; `slots`: `profession-1` ("Profession 1") e `profession-2` ("Profession 2"), as duas `{ kind: 'table', table: 'table:profession-types', trade: { speak: { abilities: ['speak'] }, read: { abilities: ['read'] } } }` | 23 | 2026-12-12 |

O regime é `choice` porque o livro deixa escolher qualquer profissão ou rolar (p.23; princípios §1.2, item 3; D11 da FEAT-012).

## 5. Desenho dos componentes

```mermaid
sequenceDiagram
    actor J as "Jogador"
    participant UI as "ui"
    participant S as "app.session"
    participant E as "engine"
    participant R as "storage"
    J->>UI: "Roll d6 + d20 (Profession 1)"
    UI->>S: "roll(profession-1)"
    Note over S: "d6 = 5"
    S->>E: "evaluate(candidato)"
    E-->>S: "filha aberta: profession-1=5/profession"
    Note over S: "d20 = 10"
    S->>E: "evaluate(candidato): nenhuma tabela aberta"
    S->>E: "settle e impact(antes, candidato)"
    S-->>UI: "snapshot: entrada 9-10, nome e idioma abertos"
    S->>R: "save (uma escrita, duas entradas decision)"
    J->>UI: "digita o nome"
    UI->>S: "write(profession-1=5/profession=9-10/name, texto)"
```

| Onde | Arquivo | Muda |
| :-- | :-- | :-- |
| `content` | `schemas.ts` | §3.1 com as regras de formato; §4 |
| `engine` | `evaluate.ts` | raiz `table`; `tableSlots` recursiva pela concessão `table`; troca; `name` de profissão; vaga de idioma por habilidade; a segunda passada (`owned`, `ineligible`, `unavailable`) no lugar do `withOwned`; `gains`; `countsAsOpen`; `openDecisions` sem etapa bloqueada |
| `engine` | `impact.ts` | `replaced` (§3.2; D15) |
| `app` | `changes.ts` | `rollAllChange` vira a mudança de várias decisões: trata a ativa que sai (`undone`), e serve a `roll`, `rollAll` e `choose`; `decline` com várias |
| `app` | `session.ts` | a cascata, `choose`, `write` com a marca, `isValid` e `logDraft`; `keep` com um par por tabela rolada e o contador de cada vaga que tinha ativa |
| `ui` | `builder/FieldsStep.tsx` e componentes novos, `TablesStep.tsx`, `copy.ts`, `ImpactDialog.tsx`, `screens/Builder.tsx` | §3.4; a tela é do ui-design |
| `packs/`, `e2e/` | — | §4; §6, §7 |

**NFR-PERF-002, guardas unitárias**, pelo método da FEAT-011 §5 e da FEAT-010 §5 (200 execuções, p95 ≤ 20 ms, um quinto de 100 ms):
- `evaluate.perf.test.ts`: Dwarf com as seis tabelas, a Background 13 com o Secret Language nomeado, o ajuste, a Profession 1 no tipo 1 e a 2 na Religious 1–2, nomeadas, com as duas leituras. Na sonda, 0,84 ms.
- `changes.perf.test.ts`: o comando inteiro da cascata do "Roll all" da etapa, com faces fixas: os dois níveis, as reavaliações, a mudança, `settle` e `impact`. A medida inclui as reavaliações, que a guarda da FEAT-010 não tem. Indicação da sonda: 0,84 ms por `evaluate`, e 2,1 ms no candidato de seis tabelas.
- As guardas existentes continuam, com a expectativa 8 do §7.
- Sem E2E de tempo novo: `roll`, `choose` e `write` usam o pipeline que o `perf.spec.ts` da FEAT-008 já mede (FEAT-010 D10). Sem medida de interface nova, a C25 não se aplica.

## 6. Critérios de aceitação

Nomes de profissão nos testes são inventados ("Bell-counter", "Fog-seller", "Lamp-mender"); só Artisan vem do pacote.

| # | Critério | Origem |
| :-- | :-- | :-- |
| AC-1 | Pacote real: as tabelas, ligações, concessões, `repeatable` e vagas da §4, com faixas e páginas exatas; nenhuma outra entrada com campo; só a Common 3 com `name`. | FR-CONT-008 (parcial), FR-CONT-005; D36 |
| AC-2 | Regras de formato (pacote fictício): recusam, com caminho, tabela inexistente na vaga e na concessão; ciclo entre tabelas; id de troca que começa por dígito; `repeatable` fora de `names`; `names` com `entity`; `abilities` repetida. | FR-CONT-008 (parcial) |
| AC-3 | Motor, pacote real: com Dwarf e com Human, a etapa tem as duas raízes, com `label`, `source` nulo e modos `roll`, `choose`, `trade`; contam 2 abertas. Sem ancestralidade, a etapa está bloqueada, e `openDecisions` só tem a Ancestry; uma profissão já gravada não é suspensa, e o nome aberto dela também não conta. | FR-STEP-016; FR-FLOW-004, 010 |
| AC-4 | Motor: o tipo 3 abre `profession-1=3/profession`, com a Criminal Professions, e a raiz fica decidida; a entrada 7 abre a vaga do nome, obrigatória. Nomeada, a profissão entra em `gained.professions` com a origem; sem nome, não entra, e a vaga conta como aberta. | FR-DEC-006, FR-DEC-009 (parcial), FR-DEC-011 |
| AC-5 | Motor: a Common 3 e a Background 12 abrem a vaga do nome `optional`, com `printed` Artisan. Sem decisão, `name` é Artisan e nada conta como aberto (Story "6 of 6", `done`); com "Lamp-mender", `name` é esse e `printed`, Artisan. | FR-STEP-019, FR-DEC-010; D3 |
| AC-6 | Motor: a troca `speak` abre a vaga de falar, com Elvish ganho com `speak` e origem `trade`; com Secret Language, a vaga `name`. A `read` abre a de ler, só com `read`. Nenhuma dá escrita. | FR-STEP-017 |
| AC-7 | Motor: o tipo 1 e as Religious 1–2, 3–4, 9–10 e 11–12 abrem ler e escrever, que conta; a Common 4, a mesma vaga, opcional, que não conta. Opções da leitura: os falados livres, os não falados com `not-spoken`, um `typed` falado pelo nome, e o `typed` sem nome ausente. A lista da etapa mostra Common Tongue com fala, leitura e escrita e as duas origens. | FR-DEC-010, 011, 013 (parcial); FR-STEP-020; D4 da FEAT-012 |
| AC-8 | "Already yours" por habilidade. **Discrimina:** num pacote fictício cuja ancestralidade só **lê** um idioma, a vaga de falar não o marca (o `withOwned` de hoje marcaria). Com o Dwarf: falar marca Common Tongue e Dwarfish; ler e ler e escrever marcam só o Dwarfish; com Common Tongue só lido pela troca, ler o marca, e ler e escrever, não. A própria vaga não conta. | FR-DEC-013 (parcial); D9 da FEAT-012 |
| AC-9 | Nenhuma opção: Dwarf com as duas profissões no tipo 1 e Common Tongue lido e escrito pela primeira: a segunda vaga tem `unavailable`, e o personagem não tem decisão aberta. **O impacto discrimina:** passar a Background 2 a 13 com Elvish faz a vaga voltar a `openDecisions`, com `reopened` vazio e `needsDialog` falso; um `reopened` calculado como "aberta depois e não antes" a traria. Uma vaga de leitura decidida com um id que some do pacote continua em `reopened`. Uma decisão gravada numa vaga em que toda opção está `owned` continua valendo. | FR-DEC-011, FR-CHG-002, 012; D6 |
| AC-10 | A leitura continua valendo: Academic com Elvish, falado pela Background 13; trocada pela 2, a vaga continua decidida, nada dela em `setAside`, a lista mostra Elvish com leitura e escrita, e a opção fica marcada com `not-spoken`. Idem com um `typed`, pelo nome gravado. | FR-CHG-002; P7; D5 |
| AC-11 | "Already yours" das profissões: com a Criminal 7 na Profession 1, só ela fica `owned` na 2, e não na própria; com a Background 12 ou a Common 3 escolhida, nenhuma das seis `repeatable` fica `owned`. Pacote fictício: a entrada de uma concessão `profession`, sem `repeatable`, fica `owned`. | FR-DEC-013 (parcial); D4 |
| AC-12 | Sessão, sequência fixa: `roll('profession-1')` com d6 = 5 e d20 = 10 grava uma vez, com duas `decision` (a mãe, a filha), `rolls` 1 em cada, e o snapshot muda antes da gravação. Com o nome decidido, um segundo `roll` com d6 = 3 e d20 = 7: `needs-confirmation`, com a entrada e o nome antigos em `setAside` e sem `replaced`; Apply não sorteia. Keep: dois pares `decision` e `declined`, e `rolls` 2 só na raiz. **O mesmo tipo** (D9), sempre a partir de 5 e 10 com o nome decidido: **(i)** d6 = 5 e d20 = 14: os dois dados sorteados; `needs-confirmation`; em `setAside`, só o nome; o impacto traz as duas ativas como desfeitas, a raiz em `change` e `undone` e a filha em `replaced`, de 9–10 para 14–16, e em nenhuma outra lista. Apply não sorteia e grava `decision` e `undone` `replaced` da raiz, as duas da filha e a `set-aside` do nome, com a causa na `decision` do d20; `rolls` 2 nas duas. **Discrimina:** o `impact` de antes desta feature não traz a filha em campo nenhum (também em `impact.test.ts`, com pacote fictício). **(ii)** d6 = 5 e d20 = 9, a mesma entrada: aplica direto, com duas substituições no log e `rolls` 2 nas duas, e o nome continua ativo. **(iii)** Keep no caso (i): dois pares `decision` e `declined`; `rolls` 2 na raiz e na filha; as duas ativas e o nome como estavam. **(iv)** Depois do Apply de 3 e 7, d6 = 5: só o d6 é sorteado; a entrada 9–10 e o nome em `restored`, sem `replaced`, e a filha continua com `rolls` 1. | FR-DEC-006, 016 (parcial), 015, 017; FR-CHG-004, 010, 018; NFR-REL-001; D9, D15 |
| AC-13 | `rollAll` da etapa: d6, d6, d20, d20, nessa ordem; quatro entradas na ordem das vagas; uma gravação. A vaga decidida ou trocada não é rolada. Pacote fictício: na Story, uma entrada com concessão `table` rola em três níveis; uma filha guardada volta restaurada, sem sorteio, com a causa na mais funda; uma filha de outra etapa não é rolada; `replaced` falta no impacto. **`roll(k)` em profundidade,** no mesmo pacote de três níveis, com a raiz, a filha e a neta decididas: a raiz cai no mesmo valor, e a filha é rolada de novo; se ela também cai no mesmo valor, a neta é rolada de novo, com três sorteios e a filha e a neta em `replaced`, nessa ordem; se a filha cai noutro valor, a neta de antes fica em `setAside` e a da entrada nova é rolada como vaga aberta. | FR-DEC-023, FR-DEC-006, FR-DEC-015; D9; contrato da FEAT-012 §3.2 |
| AC-14 | `choose`: tipo e entrada numa gravação, com duas `decision` `chosen`, sem dado; trocar só a entrada dentro de um tipo rolado não mexe na raiz; os mesmos valores não gravam; ligação que não é da entrada dá `invalid-value`; com o nome decidido, um diálogo só. **Num tipo com profissão guardada** (D16), sempre a partir de: `roll('profession-1')` com d6 = 5 e d20 = 10, nome "Bell-counter"; `choose` [3, 7] com Apply, nome "Fog-seller" (a 9–10 e "Bell-counter" ficam guardados no tipo 5). **(i)** `choose` [5, 1–2]: um diálogo só, com a entrada 7 e "Fog-seller" em `setAside`, `restored` vazio, sem `replaced`, e nada da 9–10 nem de "Bell-counter" em lista nenhuma. Apply grava a 1–2 em `decisions[k]`, com `rolls` 1 (o da 9–10), e a 9–10 à frente de `earlier[k]`, com a marca; o log ganha a `decision` e a `undone` da raiz, a `decision` da 1–2 e as duas `set-aside`, sem `undone` da 9–10. **Discrimina:** com os elos aplicados sobre o documento do elo anterior, a 9–10 sairia do documento e iria ao log como desfeita. **(ii)** A raiz trocada por falar, com Elvish decidido, e depois `choose` [5, 1–2]: um diálogo só, com Elvish em `setAside`; a 1–2, a 9–10 e o log dela como em (i), e a `undone` da raiz é a da troca. **(iii)** `choose` [5, 9–10], a mesma entrada da guardada: em `setAside`, a 7 e "Fog-seller"; em `restored`, a 9–10 e "Bell-counter". Apply grava uma `decision` só, a da raiz; a 9–10 volta sem a marca, com as faces, o `rolls` 1 e o `logged` de antes, e `earlier` falta. | FR-DEC-024, 009 (parcial), 016 (parcial); FR-CHG-004, 018, 019; ADR-004 §3, §5; D10, D16 |
| AC-15 | Nome: aparado, vazio e acima de 100 recusados; `approved` grava a marca na decisão e no log; mudar só a marca substitui (`undone` `replaced`); o mesmo texto e a mesma marca não gravam; `clear` na Artisan volta ao nome do pacote; `approved` num idioma dá `invalid-value`. | FR-STEP-019, FR-DEC-009 (parcial); FR-LOG-003, 007, 008; D2 |
| AC-16 | Troca na sessão: profissão nomeada → troca: diálogo com a entrada e o nome em `setAside`; Apply e Elvish; voltar à mesma entrada: Elvish suspenso, o nome restaurado. A entrada de log da troca é a da §3.3. | FR-STEP-017; FR-DEC-017, 018; FR-CHG-018; UC-010 |
| AC-17 | Documentos e logs gravados até a FEAT-012 continuam válidos: os testes de schema atuais não mudam, e um documento do Dwarf completo da FEAT-012 (Secret Language nomeado) abre sem gravar nada, sem aviso, com as duas profissões como pendência e todo o resto da visão igual. | ADR-004 §1; ADR-005; FR-CONT-015 |
| AC-18 | Tela SCR-WEB-010 e o ofício na SCR-WEB-009, pelos estados do ui-design, com a gravação retida e o `save-failed` da moldura. O provisório das profissões não aparece mais. | FR-STEP-016, 017, 019; FR-DEC-010, 013 (parcial); C2 |
| AC-19 | E2E do fluxo crítico 1 (spec novo), nos 5 projetos. Por Choose: Criminal 7 com "Bell-counter"; na segunda vaga, a 7 "already yours"; a troca por ler Common Tongue, com a origem na lista; a volta a uma profissão, pelo diálogo. Um caso com Roll, só com o que vale para todo sorteio: os dois cálculos no formato e a raiz fora de Open decisions. axe sem violação grave. | UC-007; UC-005 2a, 3b; ADR-008 fluxo 1; NFR-ACC-001 |
| AC-20 | Guardas da §5. | NFR-PERF-002 |
| AC-21 | As expectativas do §7 mudam como escritas, e nenhuma outra. `story.spec.ts` passa com `--repeat-each=10` nos 5 projetos. | C7, C13 |

**NFRs:** NFR-PERF-002 (AC-20); NFR-REL-001 (AC-12); NFR-ACC-001 (AC-19); NFR-USE-001 e NFR-L10N-001 (ui-design); NFR-MAINT-002 (cada FR com teste que a cita).

**Parciais:** FR-DEC-009 e FR-DEC-013 fecham aqui com a FEAT-012; FR-DEC-016, com as FEAT-009 a 011; FR-CONT-008, com as FEAT-009 e 012. A FR-STEP-018 (a vaga do Human) é da FEAT-016.

## 7. Decisões

- **D1. A fatia fica inteira.** Depois da conferência (§2), o que motivou a D1 da FEAT-012 já existe: concessão por entrada, subdecisão e nome digitado. Alternativas rejeitadas: troca e leitura noutra fatia, que montaria duas vezes o controle da mesma vaga e faria personagens "Complete" voltarem a "Creating" quando as vagas de leitura chegassem; o renomear à parte, que é uma marca na mesma vaga.
- **D2. Um nome só, com a marca do mestre** (decisão do usuário). Digitar e renomear são o mesmo comando; renomear é gravar um nome com `approved`, que o jogador declara, já na primeira vez ou depois. Motivo: o pacote não traz o nome impresso (D36), então só o jogador sabe se digitou outro. Alternativas rejeitadas: nome e novo nome em camadas (digita-se duas vezes); toda troca de nome como renomear (um erro de digitação contaria). O "renomear" da ADR-004 §5 não vira comando próprio. A marca não é concessão do mestre (P23; FR-DEC-025): nada é concedido.
- **D3. O ofício da Artisan é opcional, junto do resultado** (decisão do usuário): na Story para a Background 12, na etapa para a Common 3. Não conta como aberta, então as contagens da Story não mudam, e a Background rolada com dado real não abre pendência nova. Precedente: a Artist (D4 da FEAT-012). Alternativas rejeitadas: decisão aberta na Story; decisão aberta na Professions & languages, longe do resultado.
- **D4. As seis entradas com especialidade nunca são "already yours"** (decisão do usuário): `repeatable` na Common 3, 4, 9, 13, 14 e 16. Precedente: os idiomas `typed` (D3 da FEAT-012). Alternativa rejeitada: desabilitar sempre, o que impediria uma combinação que o livro permite. Consequência: emenda 2 do §8.
- **D5. A leitura escolhida continua valendo se o idioma falado sai** (decisão do usuário). Motivo: P7 e a D9 da FEAT-012; a elegibilidade como validade é Should (D39, FR-CHG-021). Alternativa rejeitada: suspender, que criaria uma dependência fora da chave da vaga (ADR-004 §3) e quebraria a premissa do `causeOf`. Consequência: a leitura de um `typed` guarda o nome (`NamedLanguage`); renomear o idioma falado deixa duas linhas na lista até a leitura ser escolhida de novo. Alternativa rejeitada para o valor: a chave da vaga que deu a fala, que ficaria sem nome quando ela saísse.
- **D6. Vaga sem opção não conta como aberta** (decisão do usuário, com duas condições). (a) Sai das marcas de exibição (`owned`, `ineligible`), na contagem, nunca na validade. (b) Quando volta a contar, não é "reaberta" no impacto (§3.2; AC-9). Alternativas rejeitadas: liberar a opção repetida, contra a FR-DEC-013; deixar a pendência sem saída. Consequência: emenda 2 do §8.
- **D7. Encadeada como vaga mãe e filha pelo `childKey`.** Motivo: ADR-004 §3 e FEAT-012 D5; a suspensão, a restauração e o contrato da cascata valem sem código próprio, e cada tabela tem o seu `rolls`. Alternativa rejeitada: uma vaga só com dois dados na decisão, que pediria regras próprias de suspensão, contador e log, e não serviria à entrada que abre outra tabela em outros livros.
- **D8. A etapa tem o "Roll all undecided".** Motivo: a FR-DEC-023 fala das tabelas da etapa, e a Story é o precedente. Alternativa rejeitada: só o Roll por vaga, uma exceção sem requisito.
- **D9. O Reroll da raiz rola os dois dados, também quando o tipo se repete** (B, decisão do usuário de 2026-12-13; substitui a A, de 2026-12-12). Cair no mesmo tipo rola o d20 de novo: a profissão ativa é substituída na própria vaga, vai ao log como desfeita e não fica guardada (FR-DEC-015); o nome, a leitura e a escrita dela, se mudam de chave, ficam suspensos, pelo diálogo. Cair num tipo com profissão guardada que passa na validade a restaura, sem rolar o d20 (FR-CHG-018, Must). O Reroll só do d20 continua. Motivo: o rótulo diz "d6 + d20", e a FEAT-014 herda a regra: a FR-STEP-026 (Must) pede "Reroll type and item". Consequências: a regra geral das filhas na §3.2, o `replaced` no `impact` (D15) e as emendas 5 e 6 do §8. Alternativas rejeitadas:
  - (A) manter a profissão quando o tipo se repete, a decisão de 2026-12-12: cerca de 1 em 6 Rerolls da raiz não sorteia outra profissão, e a FEAT-014 herdaria o mesmo, contra o rótulo da FR-STEP-026;
  - forçar a rolagem só na FEAT-014: duas regras para a mesma cascata, e esta feature revista depois de aceita;
  - rolar o d20 também no tipo com profissão guardada: contra a FR-CHG-018, pediria emenda do SRS.
- **D10. `choose` decide o tipo e a entrada numa mudança só.** Motivo: olhar os tipos não pode gravar nem abrir o diálogo, e a escolha é uma (FR-DEC-009: "no Choose, escolhe-se a faixa"). Por isso a `EntryView` traz a tabela ligada. Alternativa rejeitada: `decide` no tipo e depois na entrada, que abriria o diálogo ao trocar de aba com a profissão decidida.
- **D11. Tabela de nomes marcada por `names: true`.** Alternativas rejeitadas: pelo `field` (a Dwarf Personality, de descrições, e uma tabela de traços teriam o mesmo campo); pela ausência de texto (as de história também não têm); por entrada (as seis tabelas são inteiras de nomes). As de entidade continuam marcadas por `entity`. Com isso, a frase pendente do `design.md` se fecha (emenda 4).
- **D12. A troca é um modo da vaga `table`**, com valor objeto, como o ajuste de scores (FEAT-008). Alternativas rejeitadas: uma vaga acima, "profissão ou idioma", com um clique e uma chave a mais; um `kind` novo, que repetiria Roll, Choose, contador e Roll all.
- **D13. Uma concessão de idioma só, com `abilities`.** Alternativa rejeitada: um `kind` para leitura e escrita, que duplicaria a vaga, a validade e o log.
- **D14. "Already yours" vale para o `typed` nas escolhas de leitura**, onde ele aparece pelo nome. A nota da FR-DEC-009 diz que o "already yours" nunca o desabilita "como opção"; o motivo dela (pode haver mais de um) só existe na vaga de falar. A leitura da nota fica para a emenda 2.
- **D15. As filhas substituídas vão em `replaced`, um campo opcional do `impact`.** Motivo: só acrescenta. A raiz continua em `change` e `undone`, que o diálogo, o foco do Apply e o `keep` já leem, e nenhuma asserção existente muda. Alternativas rejeitadas: `change` e `undone` como listas, que mudariam as asserções do `impact.test.ts` e do `session.test.ts` e os três leitores por um caso que só a cascata tem; a filha em `setAside`, contra a FR-DEC-015 (ela não fica guardada), que abriria o diálogo sem nada suspenso.
- **D16. No `choose`, só sai do documento a ativa de antes do comando** (decisão do usuário de 2026-12-13). A profissão guardada no tipo escolhido continua guardada quando se escolhe outra entrada, e volta quando se escolhe a mesma (§3.3). Motivo: ela não era ativa antes do comando, então o diálogo não mostraria a saída dela; a FR-CHG-019 (Must) manda guardá-la até ser restaurada ou descartada, e a ADR-004 §5 só deixa a substituição tirar a ativa da vaga. A decisão nova é a mais recente, então vale ela (desempate da FR-CHG-018). É a referência do caso 3 da regra das filhas (D9): a restaurada não é substituída. Alternativa rejeitada: aplicar cada elo sobre o documento do elo anterior, aceitar o descarte e registrá-lo, o que pediria emenda da ADR-004 §5 e contraria a FR-CHG-019.

**Contratos e testes existentes que mudam** (C7), neste commit, antes de qualquer teste. Achados pela sonda (17 unitários, e 7 E2E iguais em `chromium` e `mobile-chrome`) e pela leitura do resto de cada teste. Firefox e WebKit não rodaram na sonda; as asserções são as mesmas.

1. `src/content/core-pack.test.ts`:
   - l.161 (Common Professions, T2): `field` passa a `'professions'`, com `names: true`; as entradas com campo passam de `[['3', { name: 'Artisan' }]]` às da §4 (3, 4, 9, 13, 14, 16). O título troca "only 3 named Artisan, with no field" por "only 3 named Artisan, six repeatable, 4 with an optional language grant";
   - l.169 (etapa, T9): `not.toHaveProperty('slots')` passa às duas vagas da §4, por inteiro, e ao `regime: 'choice'`.
2. `src/engine/core-view.test.ts`, na T3:
   - l.419: a pendência do nome ganha `of: 'language'`; l.392: a da vaga de idioma ganha `abilities: ['speak']`;
   - AC-5 da FEAT-012 (l.448): com a 12, as vagas são as da 2 mais `ancestry=dwarf/background=12/profession`, logo depois da Background; "with no new slot" passa a "with only the optional name slot"; o `grants` da 13 ganha `abilities: ['speak']`.
3. `src/engine/core-view.test.ts`, na T9 (as vagas no pacote):
   - l.171: a etapa do Human passa a `{ decided: 0, open: 3, total: 3 }`;
   - l.294 e l.306: o filtro das vagas `table` ganha `stepId === 'step:story'`, com a mesma lista (e vazia no Human);
   - l.333, 392, 419 e 477: as listas de `openDecisions` ganham, no fim, as duas raízes; l.339 e l.400: `[]` passa às duas raízes.
4. `src/app/session.test.ts`, na T9: l.1828, `openDecisions` de `[]` às chaves `profession-1` e `profession-2`; l.2043, as duas no fim da lista.
5. `src/ui/screens/Builder.test.tsx`, bloco da Professions & languages (l.2934), na T9: o `PROVISIONAL` sai, e as duas asserções dele passam a `queryByText(…)` nulo; o eyebrow (l.2947) ganha o regime; "sem contador" (l.2951, l.3002) e "1 language still open in Story" sozinho (l.2982, l.2997) ganham os contadores das duas vagas abertas; no Human, "Chosen 0 of 1" e "1 open" passam a 3, e "You can't make this choice here yet" continua **uma vez**; a lista de regiões (l.2953) ganha as das vagas, se o ui-design as fizer regiões. Os textos finais são do ui-design, que os registra no §7 dele.
6. `e2e/`, na T9, só números e linhas a mais:
   - `home.spec.ts:94`, `:101`, `:103` (e o comentário da l.29): Human "Creating · 5 open", Dwarf "Creating · 8 open", também no título. A l.85 ("1 open" do personagem novo) **não muda**;
   - `ancestry.spec.ts:138`–`144`: "Open decisions · 5", contagem 5; as três primeiras linhas iguais, e duas novas no fim, as das raízes; **l.212 e l.221** (fora da lista do pedido): "Open decisions · 2" passa a 4, com o comentário da l.209;
   - `attributes.spec.ts:219` (e o comentário da l.215): "3 open" na Professions & languages. As l.213, 214 e 217 (Attributes) e a l.226 (o texto provisório, uma vez só) não mudam;
   - `story.spec.ts:142` (**fora da lista do pedido**): "Open decisions · 6" passa a 8.
7. `e2e/story.spec.ts:203` e `:291` ("Complete" na Home), na T9: a asserção fica. Antes de voltar à Home, o teste vai à Professions & languages e decide as duas vagas por **Choose**, com nome: Criminal 7, "Bell-counter", e Wilderness 14, "Fog-seller", sem concessão, por um ajudante `decideProfessions(page)` no `e2e/flow.ts`. Nenhum sorteio a mais (C13). As asserções da Story ("6 of 6 decided", nenhum "N open") ficam antes disso, sem mudança.
8. `src/engine/evaluate.perf.test.ts:350`, na T9: `[]` passa às duas raízes. A medida e o limite não mudam.

Também conferidos, **sem mudança**:
- **`Impact.replaced`** (emenda de 2026-12-13): nenhuma asserção muda. Conferido numa cópia do `e301e6e` fora do repositório, já descartada, com o campo no `impact.ts`: `tsc -b` sem erro e os 456 testes do Vitest verdes, sem tocar em nenhum. Um caso a mais, com a mãe no mesmo valor e a filha trocada, falhou com o `impact` de hoje (a filha em lista nenhuma) e passou com o campo.
- Da lista do pedido: `Home.test`, `index.test` e `evaluate.test` usam metadados prontos ou pacotes fictícios sem vaga raiz `table`, e passaram na sonda, como os outros 439 unitários.
- A Artisan não abre decisão (D3), então o AC-12 da FEAT-010, o `perf.spec.ts` e as guardas do Roll all da Story não ficam dependentes do sorteio. No `story.spec.ts`, a Background já é escolhida antes do Roll all.
- `languages.spec.ts`, `impact.spec.ts`, `perf.spec.ts`, `builder-dock.spec.ts`, `capacity.spec.ts`, `skeleton.spec.ts` e `leave-while-saving.spec.ts` passaram na sonda. Ela não tinha a tela nova: o ui-design confere os nomes de novo.

**Localizadores contra os nomes novos** (C1), para o ui-design:
- `card(page, name)` = `getByRole('region', { name })` sem `exact` (`story`, `impact`, `perf`, `builder-dock`): só roda na Story, com nomes de tabela. Regiões novas na Professions & languages não colidem;
- as regiões da etapa se acham com `exact: true` (`languages.spec.ts:57`, "Languages"; o ui-design da FEAT-012 manda o mesmo em "Professions"): sem `exact`, "Criminal Professions" casaria com "Professions";
- `getByText('Choose' | 'Roll' | 'Write', { exact: true })` tem escopo do grupo da tabela; "Choose" e "Roll" novos ficam noutra etapa;
- `getByRole('button', { name: 'Roll 3d6' })`: "Roll d6 + d20" não o contém;
- o atalho "Extra language" é prefixo de "Extra language or profession": um rótulo novo de leitura não deve começar igual sem âncora;
- `main.getByText(/^\d+ open$/)` com 0 (`story.spec.ts:194`) roda na Story.

## 8. Escalações e pendências

Rodam logo depois deste design, num prompt à parte, cada uma na skill dona (C11). Nada foi aplicado aqui. As 1 a 4 foram aplicadas em 2026-12-12; a 5 e a 6 são da emenda de 2026-12-13, no fim desta seção.

1. **implementation-planning** (plano): na linha da FEAT-032, tirar `dice` dos blocos e trocar "O design decide: …" pelas respostas (D2, D7, D8, D11); na da FEAT-016, dizer que a profissão aleatória do Human usa a vaga `table` da Profession Types; na da FEAT-017, que a Background 2 usa a concessão `table`, com a etapa da filha a decidir; na da FEAT-030, a pendência da D5: o design dela diz se a leitura escolhida de um idioma que deixou de ser falado fica suspensa pela elegibilidade (FR-CHG-021) ou continua valendo como no MVP; na da FEAT-015, a nota "Para a FEAT-015" abaixo: a tabela de traços pode usar `names`. A versão do SRS que a emenda 2 der entra nos cabeçalhos do plano (Entradas) e do RTM (Fonte). UCs, FRs, ordem e grafo sem mudança; RTM sem mudança de Plan ref.
2. **requirements-engineering** (SRS, só notas, nenhum requisito muda):
   - FR-DEC-011: uma subdecisão sem nenhuma opção disponível (todas já possuídas ou não permitidas) não conta enquanto estiver assim (D6);
   - FR-DEC-013: em idiomas, a posse é por habilidade; a entrada que pede uma especialidade nunca fica desabilitada (D4); na nota da FR-DEC-009, dizer que "nunca desabilita um idioma de nome digitado" vale para a escolha de falar (D14);
   - FR-STEP-019: renomear é gravar o nome com a marca, declarada pelo jogador (D2);
   - FR-FLOW-004: as vagas de uma etapa bloqueada não contam como decisão aberta até a etapa se abrir, e as decisões guardadas nelas não são tocadas (§3.2, "Etapa bloqueada"; muda o que conta em FR-CHAR-006 e FR-DEC-011);
   - FR-CHG-018: a decisão de troca, que não tem livro nem entrada, segue a regra das demais vagas da ADR-004 §1 (emenda 3), sem exceção nova.
3. **software-architecture** (ADR-004 §1, §3 e §5, sem citar feature, C19): na linha `decisions` da tabela de camadas, a troca por idioma como valor da vaga e a marca de aprovação do mestre no nome digitado; no §5, que o nome digitado se muda por decisão na própria vaga, e "renomear" é o do personagem. Na validade (§1, §3), a decisão de troca, que não tem livro nem entrada, segue a regra das demais vagas: o valor existe nas regras vigentes e pertence à vaga, ou seja, o id está no `trade` da vaga. Não há exceção nova; o precedente é a decisão escrita (revisão de 2026-11-24). O texto da validade muda para dizer isso; nenhuma entidade nem fronteira muda.
4. **ux-foundations:**
   - `design.md` §4, `range-grid`, e `ux-foundations.md` l.138: "Como o pacote marca uma tabela de nomes fica para o detailed-design da FEAT-032" passa a "a tabela traz `names`" (D11);
   - `design.md` §4, `range-grid`: na variante de entidade, a opção que a regra impede aparece desabilitada com o motivo em texto, como a "already yours" (P31; hoje o componente só descreve a já possuída). Pede a re-verificação dos ui-designs que usam a grade (FEAT-009, FEAT-012), sem mudança de desenho prevista.
5. **requirements-engineering** (SRS, só nota, nenhum requisito muda; D9): na FR-DEC-006, o Reroll de uma rolagem encadeada. Se a etapa anterior volta a indicar a mesma tabela, ela é rolada de novo, e o resultado anterior dela vai ao log como desfeito (FR-DEC-015); se indica outra tabela, com um resultado guardado e válido, ele é restaurado sem rolar (FR-CHG-018).
6. **implementation-planning** (plano e RTM): a versão do SRS que a emenda 5 der, nas Entradas do plano e na Fonte do RTM; na linha da FEAT-014, que o "Reroll type and item" (FR-STEP-026) segue a D9 e a nota da FR-DEC-006; na linha da FEAT-032, a SCR-WEB-009 na coluna Telas, pelo ofício da Artisan (D3). As duas últimas são pendências da revisão do usuário de 2026-12-12. UCs, FRs, ordem, grafo, Plan ref e Design ref sem mudança.

- **Nota para o ui-design desta feature:** a linha "Para a FEAT-032" do ui-design da FEAT-012 diz que a grade das profissões reusa a da feature dela. O que se reusa é o estado "already yours" e os alvos; a grade das profissões é a de **faixas** do `design.md` §4, e a de entidade serve só aos idiomas. Sem emenda própria.
- **Para a FEAT-016 e a FEAT-017** (sem decidir aqui): a profissão aleatória do Human é uma vaga `table` sobre a Profession Types, com a cascata, os nomes e o "already yours" desta feature; o idioma a mais, a vaga de idioma com `speak`. A Clockwork Background 2 (herdado da FEAT-012 §2) é uma concessão `table` para a Profession Types; a filha herda a etapa da mãe, então a FEAT-017 decide se ela se resolve na Story ou se a concessão ganha `step` (o contrato da cascata já deixa as de outra etapa de fora). A 14 pede leitura e escrita de um idioma fixo, que esta concessão não tem.
- **Para a FEAT-015:** a tabela de traços (FR-STEP-030, "conforme FR-DEC-009") pode usar `names`.
- **Conhecido:** um personagem gravado como "Complete" antes desta feature continua "Complete" na Home até a próxima gravação, porque abrir sem diferença não grava (ADR-004 §1). Aceitável enquanto o site não é divulgado (plano §7).
- **Fora do escopo, sem toque:** DEF-015 e DEF-024; itens e dinheiro da Background (FEAT-013); a profissão da família (FEAT-005); a ficha (FEAT-018); ajustes e concessões do mestre (FEAT-019).
- **Dados não verificados:** nenhum.
- **RTM:** Design ref acrescentado nas oito FRs do cabeçalho.
- **Emenda de 2026-12-12, depois da revisão do usuário** (antes das emendas 1 a 4 acima, que saem com os textos atualizados por ela; nenhum contrato, AC, tarefa, código nem teste muda):
  - (a) **D9** (decisão do usuário: A): reescrita, com a alternativa B rejeitada; a pergunta aberta sai deste §8.
  - (b) **Etapa bloqueada** (decisão do usuário): a regra da §3.2 muda o que conta como decisão aberta, então a emenda 2 ganha a nota na FR-FLOW-004.
  - (c) **Emenda 1**: entram a linha da FEAT-030 (a pendência da D5), a da FEAT-015 (`names`) e a versão do SRS nos cabeçalhos do plano e do RTM.
  - (d) **Validade da troca** (decisão do usuário): a emenda 3 dizia "nenhuma regra de validade muda", mas a ADR-004 (§1, §3) e a nota da FR-CHG-018 dão à decisão de uma vaga de tabela a validade por (a) livro e (b) entrada, com exceção só para a escrita; pela letra, a troca nunca valeria. A frase foi corrigida, e as emendas 2 e 3 ganham o texto. O comportamento da §3.2 ("Validade na leitura") não muda.
- **Emenda de 2026-12-13, depois da revisão do usuário das emendas de 2026-12-12** (achado 2; nenhuma tarefa feita, nenhum código nem teste mudou):
  - (a) **D9** passa de A a B (decisão do usuário). Origem: a FR-STEP-026 da FEAT-014 pede "Reroll type and item", e pela A rerrolar o tipo e cair no mesmo manteria o item.
  - (b) **Contrato da cascata** (§3.2): a regra geral das filhas que se rolam, em qualquer profundidade, no lugar de "a filha continua decidida". O contrato da FEAT-012 §3.2 é emendado junto, no design dela.
  - (c) **`impact`**: `replaced`, com a D15, e a linha do `impact.ts` na §5. Nenhum contrato existente muda (§7).
  - (d) **Sessão** (§3.3): o `undone` `replaced` de cada vaga rolada que tinha ativa, com a ordem do log, e o Keep com o contador de cada uma.
  - (e) **ui-design** (§3.4): três pendências reescritas. **AC-12 e AC-13** (§6): os casos do mesmo tipo e a profundidade. No tasks.md, a T6.
  - (f) **Escalações:** as emendas 5 e 6, acima. A **ADR-004 não muda**: o §3 (substituir na própria vaga) e o §4 (a recusa vai ao log e sobe o contador da ativa) valem para cada vaga rolada.
- **Emenda de 2026-12-13 (2), o `choose` num tipo com profissão guardada** (nenhuma tarefa feita, nenhum código nem teste mudou). Origem: o achado do relato da emenda anterior. Com cada elo "sobre o documento do elo anterior", o primeiro restaurava a guardada e o segundo a substituía: ela saía do documento como desfeita, sem aparecer no diálogo. Decisão do usuário: manter a guardada.
  - (a) **`choose`** (§3.3): a regra de escrita de cada elo, com o contador e o caso da mesma entrada; a **D16**; os casos (i) a (iii) do AC-14. No tasks.md, a T6.
  - (b) **`impact`** (§3.2): só a precisão sobre o `choose` e a guardada; nenhum campo novo, e o diálogo não muda. Conferido numa sonda fora do repositório, já descartada, com o `place`, o `settle` e o `impact` de hoje e a `ancestry` no lugar da raiz: as duas regras dão o mesmo impacto, e só a antiga tira a guardada do documento e escreve a `undone` dela.
  - (c) **Sem escalação:** SRS, ADR-004, plano e RTM não mudam.
- **Emenda de 2026-12-14, duas divergências entre o texto e o código** (T1 a T5 feitas). Origem: o relato da T1 à T5. Decisão do usuário: o código fica como está, e o design passa a dizer o que ele faz.
  - (a) **Etapa bloqueada** (§3.2): não contam as vagas da etapa, as raízes e as descendentes, e não só as raízes obrigatórias, como já dizem a nota da FR-FLOW-004 (v1.3.2) e a emenda 2 acima. No AC-3, o caso do nome aberto de uma profissão gravada, que o teste da T3 já cobre.
  - (b) **Validade na leitura** (§3.2): a frase do idioma passa a dizer o domínio de cada vaga, de falar e de leitura. Falar continua fora da validade (D5).
  - (c) **Nada mais muda:** código, testes, tasks.md, SRS, ADR-004, plano e RTM ficam como estão.
