# Notas do scaffolding

> Registro do projeto, escrito durante o `project-scaffolding` (2026-11-12). Fatos duráveis; nada de andamento.

## Ambiente

Windows 11, PowerShell. Node 22.15.0, npm 11.19.1, git 2.49. Docker não é usado: o armazenamento é o IndexedDB do navegador (ADR-002), sem serviço local.

## Gerador

| Unidade | Gerador | Flags | Por quê |
| :-- | :-- | :-- | :-- |
| SPA (raiz) | `create-vite@9.3.4` | `--template react-ts --eslint --no-interactive --no-immediate` | ADR-006. `--eslint` porque o padrão do create-vite 9 é o Oxlint (decisão 2 abaixo). Gerado numa pasta temporária e copiado para a raiz, que já tinha `docs/`, `.gitignore` e README. |

Versões geradas: Vite 8.3, React 19.3, TypeScript 6.0 (o template fixa `~6.0.3`), ESLint 10, `@vitejs/plugin-react` 6.

Removido do template: `App.tsx`, `App.css`, `index.css`, `src/assets/`, `public/favicon.svg`, `public/icons.svg` e o README (demonstração e identidade do Vite). Acrescentado: `"strict": true` nos dois tsconfig (ADR-006 pede modo estrito; o template não liga).

## Decisões desta etapa

Candidatas a emenda da arquitetura (as ADRs não decidiam):
1. **npm** como gerenciador de pacotes: já instalado, uma unidade só.
2. **ESLint** em vez do Oxlint: as fronteiras de módulo usam o `eslint-plugin-boundaries`.
3. **Script próprio de tokens** (`scripts/build-tokens.mjs`) em vez do Style Dictionary: classes de tipografia e breakpoints pedem formato próprio.

Delegada ao scaffolding pela ADR-002 (não é emenda): **`idb`** como wrapper do IndexedDB.

## Estrutura e fronteiras

- Módulos em `src/<módulo>/` (§5.2). O ponto de entrada do template foi movido para `src/ui/main.tsx`, porque só renderiza React; não existe arquivo fora de um módulo (`boundaries/no-unknown-files`).
- `eslint-plugin-boundaries` 7.4 com `eslint-import-resolver-typescript`, `default: disallow` e `checkAllOrigins`. A dependência `engine → content` só vale com `dependency.kind: "type"`. React só no `ui`; `idb` só no `storage`. `engine`, `content` e `dice` ainda têm `no-restricted-globals` para `window`, `document`, `navigator`, `indexedDB`, `localStorage`, `sessionStorage` e o `crypto` sem `globalThis`.
- Prova de que as regras falham: violações temporárias (React e import de valor no `engine`, `ui → content` e `ui → storage`, `window.crypto` no `dice`, arquivo fora de módulo) foram todas rejeitadas, e o `import type` do `engine` passou.

## Tokens e casca

- `npm run tokens` (`scripts/build-tokens.mjs`) lê `docs/tokens.json` e gera, em `src/ui/styles/` (fora do Git):
  - `tokens.generated.css`: variáveis CSS (`--color-*`, `--space-*`…), com referências como `var()`, e os estilos `typography.*` como classes `.typography-*`;
  - `media.generated.css`: os breakpoints como `@custom-media --bp-md`, `--bp-below-md`, `--bp-xl` e `--bp-below-xl`, injetados em todo CSS pelo `@csstools/postcss-global-data` e expandidos pelo `postcss-custom-media` (`postcss.config.js`);
  - `breakpoints.generated.ts`: as mesmas consultas para `matchMedia`.
- Os scripts `predev`, `prebuild`, `pretypecheck`, `prelint`, `pretest` e `pretest:coverage` rodam o gerador. Sem `tokens.json`, nada compila.
- Fontes pelo `@fontsource`, empacotadas pelo Vite: Spectral 600, Inter 400/500/600 e IBM Plex Mono 500 (nenhum estilo tipográfico usa 700). O `@fontsource-variable/inter` foi descartado porque registra a família como "Inter Variable", e os tokens dizem "Inter".
- Casca: `app-header` (marca e About), Home, `#/about` provisório, construtor com três zonas carregado sob demanda (`React.lazy`), anel de foco, `@media print` base, error boundary na raiz e por rota.

## Esqueleto (plano §2)

Caminho: Home → **New character** → `app.createCharacter` → `content.loadBookIndex` (busca `<BASE_URL>packs/index.json` e valida com o schema Zod) → documento v1 → `storage.save` (documento e metadados numa transação do IndexedDB; `persist()` no primeiro salvamento) → `#/characters/<id>`, redirecionado para `#/characters/<id>/<etapa>` → `Builder` → `useCharacterSession` → `createCharacterSession().open` (`src/app/session.ts`) → `storage.get` → `content.loadBook` → `engine.resolve`/`evaluate` → mapa de etapas, etapa e resumo vivo. Ao recarregar, a Home lista pelos metadados, sem ler documentos nem pacotes.

Stubs (substituídos pela FEAT indicada no código):

| Onde | O que faz hoje | Quem substitui |
| :-- | :-- | :-- |
| `dice` | só a fonte `globalThis.crypto`; sem sorteio de faces | FEAT-009 |
| Home | lista nome e nível; sem cartões, estado, ordem, exclusão nem aviso | FEAT-001 |
| About | texto provisório | FEAT-022 |
| `CONTENT_VERSION` | `0.0.0` | versionamento dos pacotes (design detalhado) |
| `packs:check`, ids e chaves de vaga removidos | compara com o commit anterior (base do PR ou `github.event.before`) | `initial-deployment`: passa a comparar com o último commit publicado (ADR-008, "versão publicada anterior") |
| `packs:check`, mudanças de forma que ele não compara | aprovadas. A tabela que muda de livro: as decisões dela ficam suspensas (regra (a), ADR-004 §1). Desde o DEF-023, também: o `kind` de uma vaga raiz ou de uma concessão que muda; o efeito com dado que vira número fixo (a `roll-effect` deixa de ser gerada); a etapa tirada do `procedure.steps` (se uma concessão ou um `requires` aponta para ela, a regra de formato já recusa); uma tabela ou ancestralidade movida para um componente `default: 'off'`. Todas suspendem as decisões e avisam ao abrir. Ressalva: o procedimento, ou uma etapa listada nele, num componente `off` impede a montagem (`src/engine/resolve.ts:74`, `:77`), e todo personagem do livro abre em `pack-load-failed`; o comando não acusa, porque a regra de formato conta os componentes desligados (`src/content/schemas.ts:466`), mas as suítes com o pacote real falham | FEAT-024 (troca de fonte, `replaces` e revisão de procedimento por componente, ADR-003 §6) e FEAT-004 (componente desligado por personagem, ADR-003 §1) |
| `packs/index.json` | nome, camada e data repetem os do livro, sem checagem de consistência | FEAT-003 |
| referências de fórmula entre livros | conferidas só dentro do livro | FEAT-003 |
| erro inesperado em `session.open` (fora das quatro razões) | a promessa é relançada, e a tela fica em Loading… | FEAT-022 (FR-HELP-005) |

Fora do esqueleto, por decisão: aviso entre abas por `BroadcastChannel` (FEAT-031) e logger estruturado. A NFR-OBS-001 e a arquitetura §8 dizem "nenhuma telemetria"; fica só o error boundary.

## Pacote do core (`packs/`)

Formato 1 da FEAT-007 (`docs/features/FEAT-007-ancestry-step-map-live-summary/technical-design.md` §3.1), com objetos estritos. Páginas das etapas conferidas no PDF do core (página impressa = página do PDF − 1):

| Etapa | Página | Âncora no livro |
| :-- | :-- | :-- |
| Ancestry | 9 | "Ancestries" |
| Attributes | 10 | "Attributes", ajuste de scores |
| Story | 11 | "Ancestry Tables" |
| Professions & languages | 23 | "Professions", "Starting Professions", "Languages" |
| Wealth & equipment | 25 | "Starting Equipment", "Wealth" |
| Interesting thing | 26 | "Interesting Things" |
| Roleplaying | 27 | "Roleplaying" |

Sem conferência no PDF:
- **Review:** etapa do próprio gerador, sem página no livro. Por isso `page` é opcional na etapa.
- **`published: "2015"`:** a página de créditos só dá o ano (© 2015); o PDF é a "revised edition", sem data completa. Por isso o schema aceita `YYYY`, `YYYY-MM` ou `YYYY-MM-DD`. A precisão da data fica para o design detalhado.

Os testes usam só pacotes fictícios (`test.*`), exceto o `src/content/core-pack.test.ts`, que confere o pacote real.

## Documento do personagem v1 (FEAT-007)

O documento v1 foi redefinido sem migração (technical-design D1): camadas `sources`, `decisions`, `text` e `log`, envelope com `createdAt`/`updatedAt`, sem `name` no topo nem `level`. Personagens criados pelo esqueleto não abrem mais (mensagem de "can't be opened"). Para limpar o banco de desenvolvimento: DevTools → Application → IndexedDB → `sotdl-generator` → Delete database.

## Testes (ADR-008)

- **Vitest 5.1**: `src/**/*.test.ts(x)` ao lado do código, mais os testes dos scripts em `scripts/`. Ambiente `node`; testes de componente declaram `// @vitest-environment jsdom` (Testing Library 16 + user-event). Storage com `fake-indexeddb`.
- **Cobertura**: provedor v8, só relatada (`npm run test:coverage` → `coverage/`), sem limite e sem gate no CI.
- **Nome de teste**: começa pelo FR que verifica (NFR-MAINT-002); testes de fundação sem FR citam a ADR ou NFR (ex.: `ADR-009: …`).
- **Playwright 1.65** (`create-playwright@1.17.139 --quiet --lang=TypeScript --browser=chromium --browser=firefox --browser=webkit --no-examples`, sem `--gha`, porque o E2E roda no `ci.yml`). Projetos: Chromium, Firefox, WebKit, Pixel 7 e iPhone 15. O `webServer` faz o build com `BASE_PATH=/sotdl-character-generator/` e serve com `vite preview` (porta 4173), então a CSP está ativa e URL fixa em "/" quebra o teste. Tipos do E2E em `tsconfig.e2e.json`.
- **`e2e/skeleton.spec.ts`**: o fluxo do "pronto quando" (criar, recarregar, ver na Home), a cor de fundo vinda do `tokens.json`, a Home sem pedir pacotes nem o chunk do construtor, os pacotes buscados sob a base de caminho e nenhuma violação de CSP. O axe (`@axe-core/playwright` 4.14, WCAG 2.2 AA, falha em `serious` e `critical`) fica em testes separados, porque injeta script e estilo e geraria violações de CSP.
- Playwright: getByRole/getByText com string comparam o nome por substring e sem diferenciar maiúsculas. Um nome novo que contém um nome existente (ex.: 'More actions for …' e 'More') quebra o seletor antigo por ambiguidade. Restrinja por landmark ou use exact: true.
- WebKit no Windows com muitos workers pode ficar sem quadros por dezenas de segundos; testes que esperam por requestAnimationFrame estouram o tempo. Medidas de instabilidade e o aceite usam --workers=1, como o CI.
- **Lighthouse CI 0.16** (`lighthouserc.desktop.cjs`, `lighthouserc.mobile.cjs`): Home do build, 3 execuções, asserção sobre a mediana do LCP (2500 ms no preset desktop e 4000 ms no perfil móvel padrão). Relatórios em `.lighthouseci/`, sem envio externo. Primeira medição local: cerca de 0,21 s no desktop e 0,76 s no celular. Com teto de 100 ms, a asserção falha como esperado.

## Desvios encontrados ao rodar

- **CSP e Zod 4:** o Zod testa `Function('')` para ligar o JIT, o que gera uma violação de `script-src`. `z.config({ jitless: true })` em `src/content/schemas.ts`.
- **CSP e React Aria:** o `usePress` injeta um `<style>` (`touch-action` em `[data-react-aria-pressable]`). Liberado só o hash SHA-256 desse bloco no `style-src`. Se uma versão nova mudar o texto, o E2E acusa.
- **axe e React Aria:** depois de `isPending`, o anunciador (`[data-live-announcer]`) guarda por 7 s um nó `role="img"` com `aria-labelledby` para o botão. Quando o app navega, o botão some e o axe acusa `role-img-alt`. É um nó oculto e transitório de terceiros, por isso fica excluído da análise.
- **Firefox do Playwright no Windows:** duas análises do axe na mesma página derrubam o navegador ("Page crashed"). Cada análise roda num teste próprio. Provavelmente é o mesmo mecanismo da nota abaixo (o axe lê o `ariaLabelledByElements` nos dois mundos); não verificado.
- **Firefox do Playwright 1.65 e `ariaLabelledByElements` (FEAT-009 T9):** no firefox-1572, o processo de conteúdo morre (SIGSEGV, "Page crashed") quando o getter `element.ariaLabelledByElements` do mesmo elemento é lido no mundo isolado do Playwright e depois no mundo da página, ou ao contrário. O `getByRole(…, { name })` lê no mundo isolado; o axe, no da página. Corrigido no firefox-1578 (Playwright 1.66, hoje só alpha, com o qual o `story.spec.ts` passou 15 de 15). Nós novos (página nova, ou `innerHTML` recriado) não caem.
  - Reprodução mínima, sem CSS: `<section aria-labelledby="t"><h2 id="t">Title</h2></section>`; `await expect(page.getByRole('region', { name: 'Title' })).toBeVisible()`; depois `page.evaluate(() => document.querySelector('section').ariaLabelledByElements)` dá "Page crashed".
  - **Regra para testes novos:** no Firefox, o axe não roda na mesma página depois de um `getByRole` com `name` sobre elemento com `aria-labelledby`. O contorno, só no projeto `firefox`, é o do caso do axe do `e2e/story.spec.ts`: página nova no mesmo contexto (`context.newPage()`), o mesmo personagem, o estado esperado sem localizador por nome sobre esses elementos, e o axe nela.
  - **Pendente:** atualizar para o Playwright 1.66 estável e tirar o contorno do `story.spec.ts`.

## CI, configuração e deploy

- **`.github/workflows/ci.yml`**, em push no `main` e em PR, com quatro jobs:
  - `check`: tipos, lint, Vitest com cobertura publicada como artefato, `packs:check` e build;
  - `e2e`: `playwright install --with-deps` e `npm run e2e`;
  - `lighthouse`: build e LCP;
  - `deploy`: depende dos três anteriores.
- Actions na versão maior atual: checkout v7, setup-node v7, upload-artifact v7, configure-pages v6, upload-pages-artifact v5, deploy-pages v5. Node 22.
- **`packs:check` no CI:** `PACKS_BASE_REF` é `origin/<base>` em PR e `github.event.before` em push. Sem base (primeiro push de um branch, ou commit sumido depois de force-push), a comparação é pulada com aviso. No local, compara com `HEAD`. Compara os valores de `id` e, desde o DEF-017, as chaves que formam as chaves das vagas (de onde o motor as monta, `src/engine/evaluate.ts`): `slots` das etapas, `grants` das ancestralidades e das entradas, `entries` das tabelas e `effects` das entradas. Cada chave é qualificada pelo dono, o objeto com `id` mais próximo ("removed id: ancestry:dwarf grants.background (was in packs/sotdl.core.json)"); só conta a chave mais alta que sumiu, e só com o dono ainda presente (o dono removido já sai como id). Mudança só de `name`, chave nova e dono movido de arquivo passam. Desde o DEF-021, compara também as `options` de cada `choose-value`, contra as quais a validade confere o valor gravado (`grantedSlots`): cada opção é um valor da concessão, sem a posição ("removed id: ancestry:human grants.size.options=0.5 (was in packs/sotdl.core.json)"); opção removida é acusada, e opção acrescentada e ordem trocada passam; a concessão removida inteira acusa só a concessão. Desde o DEF-023, compara também a tabela de cada concessão `table` (dono qualquer, ancestralidade ou entrada), contra a qual a vaga se forma e a decisão é conferida (`grantedSlots`, `tableResult`): a tabela é um valor da concessão ("removed id: ancestry:dwarf grants.age.table=table:dwarf-age (was in packs/sotdl.core.json)"); a concessão apontada para outra tabela é acusada, a concessão nova passa, e a removida inteira acusa só a concessão. As demais mudanças de forma ficam na tabela de stubs. A chave de uma vaga raiz não inclui a etapa (`slotTree`): ela conta como presente se alguma etapa a tiver, e a vaga que só muda de etapa passa.
- **Deploy escrito, não executado:** o job `deploy` só roda em push no `main` com `vars.PAGES_ENABLED == 'true'`. A variável não existe; a etapa `initial-deployment` liga o Pages (fonte: GitHub Actions) e cria a variável.
- **Configuração:** a única variável é `BASE_PATH`, lida pelo `vite.config.ts` (`base`) e pelo Playwright e o Lighthouse. Nenhum segredo existe. O modelo é o `.env.example`, só com nomes. O `.env` local (fora do Git) foi gerado com `BASE_PATH=/`; para recriá-lo, copie o `.env.example` e preencha com `/`. O CI usa `/<repositório>/`.
- **Validação do workflow:** o YAML foi lido e conferido localmente (jobs, `needs` e scripts npm existem). O actionlint não rodou, porque exigiria baixar uma imagem Docker. O primeiro push valida o resto.

## Verificação (2026-11-12)

- **Clone novo com `npm ci`:** typecheck, lint, test, packs:check, build, e2e (15 testes em 5 projetos) e lighthouse passaram, sem passo manual. Os tokens gerados não existiam no clone, e os scripts `pre*` os criaram.
- **Testes de que as checagens funcionam:**
  - sem `docs/tokens.json`, o build falha;
  - uma violação de fronteira é rejeitada pelo lint;
  - um id removido de `packs/` é acusado pelo `packs:check`;
  - o teste de falha de gravação falha quando o `abort` sai;
  - a asserção do Lighthouse falha com teto de 100 ms.
- **`npm run dev`** serve a página e `packs/`.
- **`npm run lighthouse`** faz o próprio build: sem isso, mediria o `dist/` deixado pelo E2E, que tem outra base de caminho (`NO_FCP`).
- **Pendente até o `initial-deployment`:** a metade publicada do "pronto quando" (criar, recarregar e ver na Home no endereço do Pages).
