# Tasks: FEAT-032 — Vagas de profissão

> Executa: `docs/features/FEAT-032-profession-slots/technical-design.md`
> Status: uma tarefa por vez, na ordem; a caixa marcada é a tarefa feita · Última atualização: 2026-12-13 (nenhuma feita; T6 com a D9 revista e a D16)

Regras para todas: typecheck, lint e `npm test` verdes ao fim de cada tarefa (C8), e o E2E das features anteriores verde no CI entre as tarefas. Nome de teste começa pelo FR. Nomes de profissão nos testes são inventados (design §6). Uma expectativa antiga só muda como está no §7 do design, na tarefa indicada lá (C7). No Windows, a C24.

**As vagas entram no pacote só na T9.** Até lá, os testes do motor e da sessão com o core real usam `withProfessionSlots(core)`, um ajudante de teste que acrescenta à etapa o `regime` e os `slots` da §4. Assim, a tela e o E2E das outras features não mudam no meio do caminho. A T9 apaga o ajudante.

**Antes da T7**, o `ui-design.md` desta feature precisa existir. As emendas do §8 do design rodam antes da T1.

- [x] T1 — Schemas: formato do pacote, decisão e log (design §3.1, §4)
      `content/schemas.ts`: a vaga raiz `table` com `trade`; `names`, `repeatable`, `abilities`, `optional` e a concessão `table`; as regras de formato; os valores `{ trade }` e `{ language, name }`; `approved`; os resultados novos do log. Tratar sem gerar vaga nova os leitores que deixam de compilar: `session.ts:250` e `evaluate.ts:674` (`'decrease' in value`), e o `tableView` com a concessão `table`.
      Pronto quando: os testes do AC-2 e os de schema do AC-17 passam (um documento e um log com cada forma nova; os testes atuais de documentos e logs, sem mudança); `npm run packs:check`, typecheck e lint verdes.

- [x] T2 — Pacote: as seis tabelas, as ligações e a Common completa (design §4)
      `packs/sotdl.core.json`, sem os `slots` nem o `regime` da etapa. Reconferir faixas e páginas no PDF (p.23–25) ao escrever.
      Pronto quando: os testes do AC-1 passam, salvo a etapa; a expectativa 1 (l.161) do §7 mudada; `npm run packs:check` sem id removido; typecheck e lint verdes.

- [x] T3 — Motor: vagas, nomes e ganhos (design §3.2)
      Raiz `table`, troca, `tableSlots` pela concessão `table` com a `TableView` ligada, vaga do nome de profissão (obrigatória e opcional), `label`, `abilities` na vaga de idioma, `gains` com a troca, a leitura e as profissões, `OpenDecision`, `openDecisions` sem etapa bloqueada. Os leitores da `ui` do §2 tratam os casos novos com o mínimo que compila e não muda a tela de hoje.
      Pronto quando: os testes do AC-3 ao AC-6 passam; a expectativa 2 do §7 mudada; typecheck e lint verdes.

- [x] T4 — Motor: "already yours" por habilidade e vaga sem opção (design §3.2; D4, D6)
      A segunda passada (`owned`, `ineligible`, `unavailable`) no lugar do `withOwned`, também nas tabelas aninhadas e nas trocas; `countsAsOpen` exportada e usada no `evaluate` e no `pendingIn`.
      Pronto quando: os testes do AC-7 ao AC-11 passam, e o caso que discrimina do AC-8 foi visto falhar com o `withOwned` antigo (dizer como no relato da tarefa); typecheck e lint verdes.

- [ ] T5 — Sessão: trocar, ler e nomear com a marca (design §3.3)
      `isValid`, `decide` com os valores novos, `write` com `approved`, `logDraft`.
      Pronto quando: os testes do AC-15 e do AC-16 e o de abertura do AC-17 passam; typecheck e lint verdes.

- [ ] T6 — Sessão: cascata, `impact`, `choose` e guardas de tempo (design §3.2 "Contrato da cascata" e "As substituídas no `impact`", §3.3, §5; D9, D15, D16)
      A mudança de várias decisões no `changes.ts`, com a ativa que sai; a cascata em `roll` e `rollAll`, com a filha rolada de novo quando a mãe cai no mesmo valor; o `replaced` no `engine/impact.ts`; `choose`; o `decline` com várias e o `keep` com um par por tabela rolada, subindo o contador de cada vaga rolada que tinha ativa. As duas guardas da §5.
      Pronto quando: os testes do AC-12 (com os casos i a iv), AC-13 (com a profundidade), AC-14 (com os casos i a iii) e AC-20 passam; o caso que discrimina do AC-12 foi visto falhar com o `impact` antigo, e o do AC-14 (i), com os elos do `choose` aplicados sobre o documento do elo anterior (dizer como no relato da tarefa); os de Roll all e de rerrolagem das FEAT-010 a 012 e o `impact.test.ts` de hoje passam sem mudança; typecheck e lint verdes.

- [ ] T7 — Tela: as vagas com Roll, Choose e o nome (design §3.4; `ui-design.md`)
      Os componentes das vagas, com a grade de faixas, o campo do nome e a marca do mestre, testados com `withProfessionSlots` servido pelo fetch falso.
      Pronto quando: os estados do ui-design dessa parte têm teste (AC-18), com a gravação retida; typecheck e lint verdes; o E2E das features anteriores verde.

- [ ] T8 — Tela: troca, leitura e escrita, Roll all, listas, diálogo e o ofício na Story (design §3.4; `ui-design.md`)
      Pronto quando: os estados restantes do ui-design têm teste (AC-18), inclusive a vaga e a troca sem opção e o diálogo da profissão e da troca; typecheck e lint verdes; o E2E das features anteriores verde.

- [ ] T9 — Ativar: as vagas no pacote (design §4, §7)
      `slots` e `regime` na etapa; sai o `professionsLater` e o ajudante `withProfessionSlots`; as expectativas 1 (l.169) e 3 a 8 do §7, e `decideProfessions` no `e2e/flow.ts`.
      Pronto quando: o teste da etapa no AC-1 passa; `npm test` verde; `ancestry`, `attributes`, `home` e `story.spec.ts` verdes nos 5 projetos (`npx playwright test … --retries=0 --workers=1`), com o `story.spec.ts` também em `--repeat-each=10` (AC-21); nenhuma asserção mudada fora do §7; typecheck e lint verdes.

- [ ] T10 — E2E: o fluxo crítico 1 com as profissões [UC-005, UC-007]
      Spec novo, com os localizadores do ui-design (C1) e o contorno do axe no Firefox (C23); o caso do anel de foco no `builder-dock.spec.ts`, se o ui-design o pedir (C18).
      Pronto quando: o AC-19 passa nos 5 projetos com `--retries=0 --workers=1 --repeat-each=3`; typecheck e lint verdes.

- [ ] T11 — Verificação
      Pronto quando: todos os critérios da §6 demonstrados; typecheck, lint, `npm test`, `npm run packs:check`, `npm run build` e o E2E inteiro (`npx playwright test --retries=0 --workers=1`) verdes; CI verde sem linha de flaky.
