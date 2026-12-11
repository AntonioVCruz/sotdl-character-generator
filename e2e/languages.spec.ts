import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
import { createCharacter, watchCsp } from './flow.ts'

// FEAT-012 (fluxo crítico 1 com idiomas, UC-006 3 e UC-007 4, 4a; ADR-008): a partir de "New character" com Dwarf, pela
// interface, a Background 13 escolhida pela grade concede o "Extra language" (Story), que a etapa Professions & languages
// lista com a origem ou mostra como pendente, com o atalho. Só com Choose, sem sorteio. Roda nos 5 projetos, contra o
// build com a CSP ativa, sem semear o IndexedDB. Localizadores pela tabela "Como escrever os localizadores novos" do
// ui-design da FEAT-012 (C1): escopo pelo cartão, a subdecisão e as opções com `exact`, as linhas pela regex ancorada.
// O nome digitado é inventado (P22).

const isMobile = (testInfo: TestInfo) => testInfo.project.name.startsWith('mobile')

const BACKGROUND = 'ancestry=dwarf/background'
const LANGUAGE = 'ancestry=dwarf/background=13/language'
const NAME = 'ancestry=dwarf/background=13/language=secret-language/name'
/** O `id` do elemento de uma vaga (`slotElementId` do `ui`), alvo do `?slot=`. */
const slotElementId = (key: string) => `slot-${key.replace(/[^a-z0-9-]/g, '_')}`
const NAMED = "Thieves' Hand"
const EMPTY_NAME = "Type a name first. Spaces alone don't count."
const PL_HEADING = 'What languages and professions does your character have?'

/** Escolhe o Dwarf e chega à Story pelos Next (sem `page.goto`, que interromperia a gravação; FEAT-007 D11). */
async function toStory(page: Page) {
  const builder = await createCharacter(page)
  await page.locator('label.option-card').filter({ hasText: 'Dwarf' }).click()
  await page.getByRole('button', { name: 'Choose Dwarf', exact: true }).click()
  await expect(page.getByRole('radio', { name: 'Dwarf, your choice' })).toBeChecked()
  await page.getByRole('button', { name: 'Next: Attributes' }).click()
  await expect(page).toHaveURL(/\/attributes$/)
  await page.getByRole('button', { name: 'Next: Story' }).click()
  await expect(page).toHaveURL(/\/story$/)
  await expect(page.getByRole('heading', { level: 1, name: "What is your character's story?" })).toBeVisible()
  return builder
}

/** Da Story à Professions & languages pelo Next. */
async function toProfessionsAndLanguages(page: Page) {
  await page.getByRole('button', { name: 'Next: Professions & languages', exact: true }).click()
  await expect(page).toHaveURL(/\/professions-languages$/)
  await expect(page.getByRole('heading', { level: 1, name: PL_HEADING })).toBeVisible()
}

/** Da Professions & languages de volta à Story pelo Back. */
async function backToStory(page: Page) {
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(page).toHaveURL(/\/story$/)
  await expect(page.getByRole('heading', { level: 1, name: "What is your character's story?" })).toBeVisible()
}

const card = (page: Page, name: string) => page.getByRole('region', { name })
const modes = (page: Page, name: string) => card(page, name).getByRole('radiogroup', { name, exact: true })
const grid = (page: Page, name: string) => card(page, name).getByRole('radiogroup', { name: `${name} Choose a result.` })
const languages = (page: Page) => card(page, 'Dwarf Background').getByRole('radiogroup', { name: 'Extra language', exact: true })
const language = (page: Page, name: string) => languages(page).getByRole('radio', { name: `${name} CORE p.10`, exact: true })
const entry = (page: Page, range: string) => grid(page, 'Dwarf Background').getByRole('radio', { name: new RegExp(`^${range} CORE p\\.19$`) })
const languageList = (page: Page) => page.getByRole('region', { name: 'Languages', exact: true })

/** Background pela grade (Choose): decidir é marcar (FEAT-009 D5). */
async function chooseBackground(page: Page, range: string) {
  await grid(page, 'Dwarf Background').getByText(range, { exact: true }).click()
}

/** Abre o Choose da Dwarf Background e escolhe a 13. */
async function background13(page: Page) {
  await modes(page, 'Dwarf Background').getByText('Choose', { exact: true }).click()
  await expect(modes(page, 'Dwarf Background').getByRole('radio', { name: 'Choose', exact: true })).toBeChecked()
  await chooseBackground(page, '13')
  await expect(entry(page, '13')).toBeChecked()
  await expect(languages(page)).toBeVisible()
}

/** Escolhe um idioma na subdecisão, pelo texto da opção (aplicado direto, sem diálogo). */
async function chooseLanguage(page: Page, name: string) {
  await languages(page).getByText(name, { exact: true }).click()
  await expect(language(page, name)).toBeChecked()
}

/** O resumo vivo: coluna no desktop; no celular, o painel aberto pela barra "Summary". */
async function liveSummary(page: Page, testInfo: TestInfo) {
  const toggle = page.getByRole('button', { name: 'Summary' })
  if (isMobile(testInfo) && (await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click()
  return page.getByRole('complementary', { name: 'Summary' })
}

async function closeLiveSummary(page: Page, testInfo: TestInfo) {
  const toggle = page.getByRole('button', { name: 'Summary' })
  if (isMobile(testInfo) && (await toggle.getAttribute('aria-expanded')) === 'true') await toggle.click()
}

/**
 * Espera as decisões gravadas no IndexedDB antes de abrir outra página: a tela muda antes da gravação (NFR-PERF-002).
 * Cada par é a chave da vaga e o valor gravado nela.
 */
async function saved(page: Page, expected: [string, string][]) {
  await page.waitForFunction(async (expected) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('sotdl-generator')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const documents = await new Promise<{ decisions?: Record<string, { value?: unknown; setAside?: true }> }[]>((resolve) => {
      const request = db.transaction('characters').objectStore('characters').getAll()
      request.onsuccess = () => resolve(request.result)
    })
    db.close()
    const decisions = documents[0]?.decisions ?? {}
    return expected.every(([key, value]) => decisions[key] !== undefined && decisions[key].setAside !== true && JSON.stringify(decisions[key].value ?? null).includes(value))
  }, expected)
}

const checked = (radio: Locator) => expect(radio).toBeChecked()

test('FR-DEC-010, FR-DEC-013, FR-STEP-021, FR-FLOW-011, FR-STEP-020, FR-DEC-009: with Dwarf, Background 13 offers an Extra language with Common Tongue and Dwarfish "already yours"; the pending language in Professions & languages leads back to it; Elvish, and then a Secret Language whose blank name is refused and an invented name is used, appear in the list with their origin (AC-13)', async ({
  page,
}, testInfo) => {
  const csp = await watchCsp(page)
  await toStory(page)
  const background = card(page, 'Dwarf Background')

  // FR-DEC-010: a Background 13 concede a subdecisão junto do resultado, com o chip aberto.
  await background13(page)
  await expect(background.locator('.effect-chip')).toHaveText(['Language +1 (choose)'])
  await expect(languages(page).getByRole('radio')).toHaveCount(8)

  // FR-DEC-013: os idiomas do Dwarf aparecem desabilitados, com "already yours" fora do nome; os outros, habilitados.
  for (const owned of ['Common Tongue', 'Dwarfish']) {
    await expect(language(page, owned)).toBeDisabled()
    await expect(language(page, owned)).toHaveAccessibleDescription('already yours')
  }
  for (const free of ['Dark Speech', 'Elvish', 'High Archaic', 'Trollish', 'Secret Language', 'Dead Languages']) {
    await expect(language(page, free)).toBeEnabled()
    await expect(language(page, free)).not.toBeChecked()
  }
  await expect(background.getByText('Or decide later: it stays in Open decisions.', { exact: true })).toBeVisible()

  // Open decisions lista a vaga, com o "onde" pela origem (ancorada: "Extra language or profession" é do Human).
  const summary = await liveSummary(page, testInfo)
  await expect(summary.getByRole('link', { name: /^Extra language\s*Story · Dwarf Background 13$/ })).toBeVisible()
  await closeLiveSummary(page, testInfo)

  // FR-STEP-021 (UC-007 4a): sem idioma, a etapa mostra a linha pendente e o contador; o atalho leva à subdecisão.
  await toProfessionsAndLanguages(page)
  const main = page.getByRole('main')
  await expect(main.getByText('1 language still open in Story', { exact: true })).toBeVisible()
  const pending = languageList(page).getByRole('listitem').filter({ hasText: 'Extra language' })
  await expect(pending).toHaveText(/^Extra language\s*Not chosen yet\. From Dwarf Background 13\.\s*Choose it in Story$/)
  await languageList(page).getByRole('link', { name: 'Choose it in Story', exact: true }).click()

  // FR-FLOW-011: a Story abre no ponto em que a pendência se resolve, com o foco na caixa da vaga.
  await expect(page).toHaveURL(/\/story\?slot=ancestry%3Ddwarf%2Fbackground%3D13%2Flanguage$/)
  await expect(page.locator(`#${slotElementId(LANGUAGE)}`)).toBeFocused()

  // Elvish: aplicado direto; o chip passa ao idioma escolhido.
  await chooseLanguage(page, 'Elvish')
  await expect(background.locator('.effect-chip')).toHaveText(['Language +1 (Elvish)'])
  await expect(background.getByText('Decided.', { exact: true })).toBeVisible()

  // FR-STEP-020 (UC-007 4): a lista mostra fala, leitura, escrita e a origem de cada idioma; nada pendente.
  await toProfessionsAndLanguages(page)
  await expect(languageList(page).getByRole('listitem')).toHaveText([
    /^Common Tongue\s*Speak\s*Dwarf$/,
    /^Dwarfish\s*Speak, read and write\s*Dwarf$/,
    /^Elvish\s*Speak\s*Dwarf Background 13$/,
  ])
  await expect(main.getByText('1 language still open in Story', { exact: true })).toHaveCount(0)
  await expect(languageList(page).getByRole('link')).toHaveCount(0)

  // FR-DEC-009: Secret Language no lugar do Elvish (aplicado direto: o Elvish não tem nome), e o campo do nome abaixo.
  await backToStory(page)
  await chooseLanguage(page, 'Secret Language')
  await expect(background.locator('.effect-chip')).toHaveText(['Language +1 (Secret Language)'])
  const field = background.getByRole('textbox', { name: 'Secret Language name', exact: true })
  const use = background.getByRole('button', { name: 'Use this name', exact: true })

  // UC-006 3 (name-refused): só espaços é recusado, com a mensagem, o campo inválido, o valor mantido e o foco no botão.
  await field.fill('   ')
  await use.click()
  await expect(background.getByText(EMPTY_NAME)).toBeVisible()
  await expect(field).toHaveAttribute('aria-invalid', 'true')
  await expect(field).toHaveValue('   ')
  await expect(use).toBeFocused()

  // Um nome inventado é aceito (name-decided), com o foco no bloco do nome.
  await field.fill(NAMED)
  await use.click()
  await expect(background.getByText(NAMED, { exact: true })).toBeVisible()
  await expect(page.locator(`#${slotElementId(NAME)}-result`)).toBeFocused()
  await expect(background.getByRole('button', { name: 'Change name', exact: true })).toBeVisible()
  await expect(background.getByRole('button', { name: 'Undo name', exact: true })).toBeVisible()

  // A lista mostra o nome digitado e o idioma, com a origem; o Elvish saiu.
  await toProfessionsAndLanguages(page)
  await expect(languageList(page).getByRole('listitem')).toHaveText([
    /^Common Tongue\s*Speak\s*Dwarf$/,
    /^Dwarfish\s*Speak, read and write\s*Dwarf$/,
    /^Thieves' Hand · Secret Language\s*Speak\s*Dwarf Background 13$/,
  ])

  expect(csp).toEqual([])
})

test('FR-DEC-017, FR-CHG-001, FR-CHG-004, FR-CHG-018, FR-CHG-009: Choose → Choose of the Dwarf Background from 13 with Elvish sets the language aside and Apply focuses entry 2, now chosen; back to 13 restores Elvish; Keep leaves 13 and Elvish and focuses entry 2 (AC-14)', async ({
  page,
}) => {
  const csp = await watchCsp(page)
  await toStory(page)
  await background13(page)
  await chooseLanguage(page, 'Elvish')

  // 13 → 2: o diálogo, com o idioma em "Will be set aside" (FR-DEC-017, FR-CHG-001, FR-CHG-004).
  await chooseBackground(page, '2')
  let dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('heading', { level: 2 })).toHaveText('Change Dwarf Background from 13 to 2?')
  await expect(dialog.getByRole('heading', { level: 3, name: 'Will be set aside', exact: true })).toBeVisible()
  await expect(dialog.getByRole('heading', { level: 3, name: 'Will be restored', exact: true })).toHaveCount(0)
  await expect(dialog.getByRole('listitem').filter({ hasText: 'Extra language: Elvish' })).toBeVisible()

  // Apply: a 2 marcada, a subdecisão some, e o foco na entrada 2 (o `opener`; applied-language).
  await dialog.getByRole('button', { name: 'Apply new result', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await checked(entry(page, '2'))
  await expect(entry(page, '2')).toBeFocused()
  await expect(languages(page)).toHaveCount(0)

  // De volta à 13: só restauração, com o Elvish em "Will be restored" (FR-CHG-018).
  await chooseBackground(page, '13')
  dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('heading', { level: 2 })).toHaveText('Change Dwarf Background from 2 to 13?')
  await expect(dialog.getByRole('heading', { level: 3, name: 'Will be restored', exact: true })).toBeVisible()
  await expect(dialog.getByRole('heading', { level: 3, name: 'Will be set aside', exact: true })).toHaveCount(0)
  await expect(dialog.getByRole('listitem').filter({ hasText: 'Extra language: Elvish' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Apply new result', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await checked(entry(page, '13'))
  await checked(language(page, 'Elvish'))

  // 13 → 2 de novo, e Keep: a grade fica na 13, o Elvish continua, e o foco volta à entrada 2, sem marca (FR-CHG-009).
  await chooseBackground(page, '2')
  dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('listitem').filter({ hasText: 'Extra language: Elvish' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Keep current result', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await checked(entry(page, '13'))
  await expect(entry(page, '2')).not.toBeChecked()
  await expect(entry(page, '2')).toBeFocused()
  await checked(language(page, 'Elvish'))
  await expect(card(page, 'Dwarf Background').locator('.effect-chip')).toHaveText(['Language +1 (Elvish)'])

  expect(csp).toEqual([])
})

// Sem vigiar a CSP: o axe injeta script e estilo. Uma análise por teste (scaffold-notes, nota do Windows).
//
// Contorno só no Firefox; remover ao atualizar para o Playwright 1.66, junto com os do story.spec.ts e do impact.spec.ts.
// O Firefox do Playwright 1.65 (firefox-1572) derruba o processo de conteúdo ("Page crashed") quando o
// `ariaLabelledByElements` do mesmo elemento é lido no mundo isolado do Playwright (o `getByRole` com `name` sobre os
// cartões, os radiogroups e as opções da subdecisão, e as regiões da Professions & languages, que têm aria-labelledby) e
// depois no mundo da página (o axe). Corrigido no firefox-1578. O axe roda numa página nova do mesmo contexto, no mesmo
// personagem, com o estado esperado sem localizador por nome (scaffold-notes, "Desvios encontrados ao rodar"; C23).

async function axeSerious(target: Page) {
  // A análise espera o fim das transições: ao sair da Story, a linha dela no mapa de etapas deixa o fundo "current" em
  // `--duration-fast`, e no meio disso o axe mede o contraste do texto contra um fundo intermediário (como o caso do
  // diálogo do impact.spec.ts, que espera a animação de abertura). Lê só o `document`, no mundo da página.
  await target.evaluate(() => Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => undefined))).then(() => undefined))
  const { violations } = await new AxeBuilder({ page: target })
    .exclude('[data-live-announcer]')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze()
  const serious = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
  return serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)
}

test('NFR-ACC-001: the Story step with the Extra language of the Dwarf Background 13 decided has no serious axe violations (AC-13)', async ({ page, context }, testInfo) => {
  await toStory(page)
  await background13(page)
  await chooseLanguage(page, 'Elvish')
  await expect(card(page, 'Dwarf Background').locator('.effect-chip')).toHaveText(['Language +1 (Elvish)'])

  let target = page
  if (testInfo.project.name === 'firefox') {
    await saved(page, [[BACKGROUND, '13'], [LANGUAGE, 'language:elvish']])
    target = await context.newPage()
    await target.goto(page.url())
    await expect(target.locator('h1')).toHaveText("What is your character's story?")
    await expect(target.getByText('Language +1 (Elvish)', { exact: true })).toBeVisible()
  }

  expect(await axeSerious(target)).toEqual([])
})

test('NFR-ACC-001: the Professions & languages step with Elvish from the Dwarf Background 13 has no serious axe violations (AC-13)', async ({ page, context }, testInfo) => {
  await toStory(page)
  await background13(page)
  await chooseLanguage(page, 'Elvish')
  await toProfessionsAndLanguages(page)
  await expect(languageList(page).getByRole('listitem').filter({ hasText: 'Elvish' })).toHaveText(/^Elvish\s*Speak\s*Dwarf Background 13$/)

  let target = page
  if (testInfo.project.name === 'firefox') {
    await saved(page, [[BACKGROUND, '13'], [LANGUAGE, 'language:elvish']])
    target = await context.newPage()
    await target.goto(page.url())
    await expect(target.locator('h1')).toHaveText(PL_HEADING)
    await expect(target.getByText('Dwarf Background 13', { exact: true })).toBeVisible()
  }

  expect(await axeSerious(target)).toEqual([])
})

// Medida a 320 px (C17; ui-design da FEAT-012, SCR-WEB-009, roll-all-grant, notas responsivas): cada elemento medido
// pelo `getBoundingClientRect`, que vê também o que está fora do fluxo, e pelo próprio `scrollWidth`. A medida lê o
// mundo da página (`evaluate`) e roda só nos projetos de celular (Chromium e WebKit), fora do Firefox (C23).

/** Um nome inventado de 100 caracteres sem espaço (o limite da D7), para forçar a quebra. */
const LONG_NAME = 'Vrakhulmendorasst'.repeat(6).slice(0, 100)

/**
 * Elementos de `selector` (e os descendentes) fora da janela, ou com conteúdo mais largo que a própria caixa. O
 * `VisuallyHidden` do React Aria (o `span` de 1 px com `overflow: hidden` e `clip-path: inset(50%)` em volta de cada
 * `input` de rádio) recorta o conteúdo de propósito e nunca aparece: fica fora só da comparação do `scrollWidth`, e o
 * `getBoundingClientRect` dele continua medido.
 */
function outside(page: Page, selector: string) {
  return page.evaluate((selector) => {
    const root = document.querySelector(selector)
    if (!root) return [`${selector}: not found`]
    const describe = (element: Element) =>
      `${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ''}${[...element.classList].map((name) => `.${name}`).join('')}`
    const visuallyHidden = (element: Element) => {
      const style = getComputedStyle(element)
      return style.position === 'absolute' && style.overflow === 'hidden' && style.clipPath === 'inset(50%)' && element.clientWidth <= 1
    }
    const problems: string[] = []
    for (const element of [root, ...root.querySelectorAll('*')]) {
      const box = element.getBoundingClientRect()
      if (box.left < 0 || box.right > window.innerWidth) problems.push(`${describe(element)}: ${box.left}–${box.right} of ${window.innerWidth}`)
      if (element.scrollWidth > element.clientWidth && !visuallyHidden(element)) {
        problems.push(`${describe(element)}: scrollWidth ${element.scrollWidth} > clientWidth ${element.clientWidth}`)
      }
    }
    const { scrollWidth, clientWidth } = document.documentElement
    if (scrollWidth > clientWidth) problems.push(`document: scrollWidth ${scrollWidth} > clientWidth ${clientWidth}`)
    return problems
  }, selector)
}

test('NFR-COMP-002, NFR-ACC-001, FR-DEC-009: at 320 px, a 100-character Secret Language name without spaces keeps the Dwarf Background card, the open summary and Professions & languages inside the window', async ({
  page,
}, testInfo) => {
  test.skip(!isMobile(testInfo), 'A medida a 320 px é dos projetos de celular (ui-design da FEAT-012, notas responsivas).')
  await page.setViewportSize({ width: 320, height: testInfo.project.use.viewport?.height ?? 800 })

  await toStory(page)
  await background13(page)
  await chooseLanguage(page, 'Secret Language')
  const background = card(page, 'Dwarf Background')
  const field = background.getByRole('textbox', { name: 'Secret Language name', exact: true })
  await field.fill(LONG_NAME)
  await expect(field).toHaveValue(LONG_NAME)
  await background.getByRole('button', { name: 'Use this name', exact: true }).click()
  await expect(background.getByText(LONG_NAME, { exact: true })).toBeVisible()

  // O cartão da Dwarf Background, com a grade de idiomas e o bloco do nome.
  expect(await outside(page, `#${slotElementId(BACKGROUND)}`)).toEqual([])

  // O resumo aberto, com o nome em "Gained so far".
  const summary = await liveSummary(page, testInfo)
  await expect(summary.getByText(`${LONG_NAME} · Secret Language (speak)`, { exact: false })).toBeVisible()
  expect(await outside(page, '#builder-summary')).toEqual([])
  await closeLiveSummary(page, testInfo)

  // O `main` da Professions & languages, com o nome na lista.
  await toProfessionsAndLanguages(page)
  await expect(languageList(page).getByRole('listitem').filter({ hasText: LONG_NAME })).toBeVisible()
  expect(await outside(page, 'main')).toEqual([])
})
