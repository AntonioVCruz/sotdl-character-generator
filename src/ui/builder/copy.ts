import {
  countsAsOpen,
  formatNumber,
  type Ability,
  type CharacteristicSummary,
  type CharacterView,
  type DiceResult,
  type EffectView,
  type EntryGrantView,
  type EntryView,
  type GainedLanguage,
  type Impact,
  type ResultRef,
  type ImpactItem,
  type OpenDecision,
  type SlotView,
  type StepStatus,
  type StepView,
  type TableResult,
  type TableView,
  toOpenDecision,
} from '../../engine'
import type { Snapshot } from '../../app'
import { STORAGE_UNAVAILABLE } from '../copy'

// Texto do construtor (ui-design §Textos, NFR-L10N-001). Nenhum id, enum ou nome de vaga aparece na tela (lição 5);
// pergunta da etapa e rótulos das pendências são do app, por id de etapa e por `kind` de vaga (D6).

export const REGIME_LABEL: Record<NonNullable<StepView['regime']>, string> = {
  choice: 'Choice',
  // ui-design da FEAT-010, Cabeçalho da etapa: com o Write (FR-DEC-002, 003).
  'roll-or-choose': 'Roll, choose or write your own',
  roll: 'Roll',
  derived: 'Calculated',
  free: 'Write your own',
}

export const STATUS_LABEL: Record<Exclude<StepStatus, 'open'>, string> = {
  done: 'Done',
  'not-started': 'Not started',
  optional: 'Optional',
  locked: 'Locked',
}

export const statusLabel = (step: Pick<StepView, 'status' | 'open'>) =>
  step.status === 'open' ? `${step.open} open` : STATUS_LABEL[step.status]

/** Rótulos de tipo de entidade (nunca o prefixo do id). */
const ENTITY_LABEL: Record<string, string> = { ancestry: 'ancestry' }

/** Texto próprio das etapas que já têm tela; as demais usam o fallback. */
const STEP_TEXT: Record<string, { question: string; rule: string; lockReason?: string }> = {
  'step:ancestry': {
    question: "What is your character's ancestry?",
    rule: 'Choose one ancestry. It sets your starting attributes, characteristics, languages and talents.',
    lockReason: 'Choose an ancestry first.',
  },
  // ui-design da FEAT-008, Textos.
  'step:attributes': {
    question: 'How strong, quick, clever and willful is your character?',
    rule: 'Your ancestry sets your starting scores. Once, you may raise one score by 1 and lower another by 1.',
  },
  // ui-design da FEAT-012, Textos (SCR-WEB-010).
  'step:professions-languages': {
    question: 'What languages and professions does your character have?',
    rule: 'Your ancestry and some of your story results give you languages and professions. Each one shows where it came from.',
  },
}

/** Texto próprio de uma etapa de tabelas, só quando ela tem vagas `table` (ui-design da FEAT-009, Etapa Story). */
const TABLES_STEP_TEXT: Record<string, { question: string; rule: string }> = {
  'step:story': {
    question: "What is your character's story?",
    rule: "Roll on each of your ancestry's tables, or choose the result you want. Some results change your scores: you'll see them under the result.",
  },
}

/** Etapa de tabelas (technical-design da FEAT-009 §3.4): sem vaga raiz e com vagas `table`. */
export const isTablesStep = (step: Pick<StepView, 'id'>, slots: SlotView[]) =>
  !slots.some((slot) => slot.stepId === step.id && slot.source === null) &&
  slots.some((slot) => slot.stepId === step.id && slot.kind === 'table')

/** A etapa tem vaga `table`, raiz ou concedida: o contador diz "decided", porque rolar não é escolher (FEAT-032, Contadores). */
export const hasTables = (step: Pick<StepView, 'id'>, slots: SlotView[]) => slots.some((slot) => slot.stepId === step.id && slot.kind === 'table')

/** A etapa tem vaga raiz `table` (FEAT-032 §3.2): os cartões das vagas e a linha de regra própria. */
export const hasRootTable = (step: Pick<StepView, 'id'>, slots: SlotView[]) =>
  slots.some((slot) => slot.stepId === step.id && slot.kind === 'table' && slot.source === null)

/** Linha de regra própria da etapa com vaga raiz `table`; sem ela, a de `STEP_TEXT` (ui-design da FEAT-032, Cabeçalho). */
const ROOT_TABLE_RULE: Record<string, string> = {
  'step:professions-languages':
    'You start with two professions. Choose each one, roll for it, or trade it for a language. The rest comes from your ancestry and your story.',
}

type TableSlot = Extract<SlotView, { kind: 'table' }>

/** A tabela ligada a uma entrada pela concessão `table` (FEAT-032 §3.2), com a chave da vaga que ela abre. */
export const linkOf = (entry: EntryView | undefined) => {
  const grant = entry?.grants.find((candidate) => candidate.kind === 'table')
  return grant?.kind === 'table' ? grant : undefined
}

/** A entrada vigente de uma vaga `table`; a aberta, a escrita e a trocada não têm. */
export const entryOf = ({ table, result }: TableSlot): EntryView | undefined =>
  result && 'entry' in result ? table.entries.find((entry) => entry.key === result.entry) : undefined

/** Pendências de uma etapa, pela regra do motor: a vaga opcional e a sem opção nunca são pendência (FEAT-008 D2; FEAT-032 D6). */
export const pendingIn = (step: Pick<StepView, 'id'>, slots: SlotView[]) =>
  slots.filter((slot) => slot.stepId === step.id && countsAsOpen(slot))

const ownText = (step: StepView, slots: SlotView[]) =>
  (isTablesStep(step, slots) ? TABLES_STEP_TEXT[step.id] : undefined) ?? STEP_TEXT[step.id]

export function stepQuestion(step: StepView, slots: SlotView[]): string {
  const own = ownText(step, slots)?.question
  if (own) return own
  const root = slots.find((slot) => slot.stepId === step.id && slot.source === null)
  if (root?.kind === 'choose-entity') return `Choose your ${ENTITY_LABEL[root.of] ?? root.of}`
  return step.name
}

export function stepRule(step: StepView, slots: SlotView[]): string | null {
  const rootRule = hasRootTable(step, slots) ? ROOT_TABLE_RULE[step.id] : undefined
  return rootRule ?? ownText(step, slots)?.rule ?? (step.page === undefined ? null : 'The rules for this step are in your book.')
}

/** Motivo de bloqueio pela etapa que falta (FR-FLOW-005). */
export function lockReason(steps: StepView[], step: StepView): string {
  const blocking = steps.find((candidate) => candidate.id === step.lockedBy[0])
  if (!blocking) return ''
  return STEP_TEXT[blocking.id]?.lockReason ?? `Finish ${blocking.name} first.`
}

export const mapLockNote = (reason: string) => `${reason.replace(/\.$/, '')} to open the other steps.`

export const formatValue = (value: number | null) => (value === null ? '—' : formatNumber(value))

/** Modificador com sinal, com o sinal de menos tipográfico ("+0", "−1"). */
export const formatModifier = (value: number | null) =>
  value === null ? '—' : value < 0 ? `−${Math.abs(value)}` : `+${value}`

/** Limite como na linha de fórmula: numérico como número ("25"); por referência, com o valor ("Will (10)"). */
export function limitText(formula: string, limit: number | null): string {
  if (limit === null || formula === formatNumber(limit)) return formula
  return `${formula} (${formatNumber(limit)})`
}

/**
 * Linha de fórmula de uma característica (FR-CALC-003; ui-design da FEAT-008): a fórmula, "Fixed" quando ela é só um
 * número, e os limites ("Health / 4, rounded down, minimum 1", "Fixed, maximum Will (10)").
 */
export function formulaLine(characteristic: CharacteristicSummary): string {
  const formula = /^-?\d+(\/\d+)?$/.test(characteristic.formula) ? 'Fixed' : characteristic.formula
  const limits = characteristic.limits.map(
    ({ bound, formula: text, limit }) => `${bound === 'max' ? 'maximum' : 'minimum'} ${limitText(text, limit)}`,
  )
  return [formula, ...limits].filter(Boolean).join(', ')
}

export const sourceBadge = (provenance: { abbr: string; page?: number }) =>
  provenance.page === undefined ? provenance.abbr : `${provenance.abbr} p.${provenance.page}`

export const TYPE_LABEL = { core: 'Core', adds: 'Adds' } as const

/** Faixa de uma entrada com travessão: a chave "4-7" vira "4–7" (ui-design da FEAT-009). */
export const rangeText = (key: string) => key.replace('-', '–')

/** Dado de um efeito, quantia somada: sempre com a contagem, como os livros ("1d6", "2d6+1"; ui-design da FEAT-009). */
export const effectDice = (dice: NonNullable<OpenDecision['dice']>) => `${dice.count}d${dice.sides}${dice.modifier ? formatModifier(dice.modifier) : ''}`

/** Dado de uma tabela, que se rola: sem o "1" ("d20", "3d6", "d6+1"; ui-design da FEAT-009). */
export const tableDice = (dice: NonNullable<OpenDecision['dice']>) =>
  `${dice.count === 1 ? '' : dice.count}d${dice.sides}${dice.modifier ? formatModifier(dice.modifier) : ''}`

// ui-design da FEAT-009, Textos (Roll-card).

/** Linha do regime (FR-DEC-002): o que o livro prevê, sem restringir. */
export const REGIME_PHRASE: Record<TableView['regime'], string> = {
  choice: 'The book says to choose.',
  'roll-or-choose': 'The book says to roll or choose.',
  roll: 'The book says to roll.',
}

export const NOT_DECIDED = 'Not decided yet. Nothing else waits for it.'
export const CHOOSE_A_RESULT = 'Choose a result.'
export const LATER = 'Or decide later: it stays in Open decisions.'
/** Rodapé da `subdecision` decidida (o do Size, FEAT-007; ui-design da FEAT-012, language-decided). */
export const DECIDED = 'Decided.'
export const NO_TEXT = 'No text added for this entry · '

/** Rótulo de um segmento do `roll-card`, um por modo (ui-design da FEAT-010, write-mode). */
export const MODE_LABEL = { roll: 'Roll', choose: 'Choose', write: 'Write' } as const

// ui-design da FEAT-010, Textos: Write (roll-card) e Roll all undecided (etapa).
export const WRITE_TEXT = {
  label: 'Your own result',
  help: 'Write it in your own words, or as your GM decides. Up to 2,000 characters.',
  limit: "You've reached the limit. Text past 2,000 characters isn't kept.",
  use: 'Use this text',
  cancel: 'Cancel',
  empty: "Write your result first. Spaces and line breaks alone don't count.",
  change: 'Change text',
} as const

export const ROLL_ALL_TEXT = {
  label: 'Roll all undecided',
  none: 'Every table in this step has a result.',
  /** Na etapa das vagas de profissão (ui-design da FEAT-032, step-roll-all): uma vaga trocada não tem resultado. */
  noneOfProfessions: 'Nothing left to roll in this step.',
} as const

/** "Roll all undecided · {n}"; sem nada a rolar, sem a quantidade. */
export const rollAllLabel = (count: number) => (count > 0 ? `${ROLL_ALL_TEXT.label} · ${count}` : ROLL_ALL_TEXT.label)

/**
 * O anúncio da aplicação direta: "Rolled {n} tables. {Tabela}: {valor}. …", na ordem das vagas; com pendências da etapa
 * depois da aplicação, "Still open in this step: {títulos}." no fim (ui-design da FEAT-012, roll-all-grant). Na etapa das
 * vagas de profissão, conta profissões (ui-design da FEAT-032, step-roll-all).
 */
export const rollAllAnnouncement = (lines: { title: string; value: string }[], open: string[] = [], noun: 'table' | 'profession' = 'table') =>
  [
    `Rolled ${lines.length} ${lines.length === 1 ? noun : `${noun}s`}.`,
    ...lines.map(({ title, value }) => `${title}: ${value}.`),
    ...(open.length > 0 ? [`Still open in this step: ${open.join(', ')}.`] : []),
  ].join(' ')

/** Ids da linha do Roll all: o motivo recebe o foco depois da aplicação (P1 = A), e o botão, se continuar habilitado. */
export const ROLL_ALL_IDS = { button: 'roll-all', reason: 'roll-all-reason' } as const

export const enterLabel = (dice: string) => `Your ${dice} roll`
export const enterHelp = ([min, max]: [number, number]) =>
  `Add up what the dice show, without any modifier. From ${min} to ${max}.`
export const outOfRange = ([min, max]: [number, number]) => `Enter a value from ${min} to ${max}.`

/** Cálculo de um resultado (FR-DEC-007): sempre com o modificador, mesmo +0. */
export function resultCalc(dice: string, result: TableResult | DiceResult): string {
  if (result.mode === 'chosen' || result.mode === 'written' || result.mode === 'traded') return ''
  const shown = result.mode === 'rolled' ? `Rolled ${dice}: ${result.faces.join(' + ')}` : `Entered for ${dice}: ${result.sum}`
  return `${shown} · Modifier ${formatModifier(result.modifier)} · Total ${result.total}`
}

/** Efeito de uma entrada: "Corruption +1", "Size 1/2", "Insanity +1d6"; decidido, "Insanity +4". */
export function effectText(effect: EffectView, decided?: number): string {
  if ('dice' in effect) return `${effect.target.name} ${decided === undefined ? `+${effectDice(effect.dice)}` : formatModifier(decided)}`
  return `${effect.target.name} ${effect.op === 'set' ? formatNumber(effect.amount) : formatModifier(effect.amount)}`
}

/** Linha agrupada do Decide now (SCR-WEB-003): "6 tables in Story". */
export const tablesIn = (count: number, step: string) => `${count} ${count === 1 ? 'table' : 'tables'} in ${step}`

/** A frase das pendências abaixo das tabelas, depois de "{d} of {n} decided." (ui-design da FEAT-012, decide-now-open). */
export const alsoOpen = (titles: string[]) => (titles.length > 0 ? ` Also open: ${titles.join(', ')}.` : '')

// ui-design da FEAT-012, Textos: subdecisão de idioma e campo do nome (SCR-WEB-009).

/** O motivo da opção desabilitada: o que o personagem já fala por outra origem (FR-DEC-013). */
export const ALREADY_YOURS = 'already yours'

/** O limite do nome digitado, imposto no campo (FEAT-012 D7): a recusa `invalid-value` do comando é só defesa. */
export const NAME_LIMIT = 100

export const NAME_TEXT = {
  help: 'Type its name, as you and your GM decide. Up to 100 characters.',
  limit: "You've reached the limit. Text past 100 characters isn't kept.",
  use: 'Use this name',
  cancel: 'Cancel',
  change: 'Change name',
  undo: 'Undo name',
} as const

/** As recusas do `write` na vaga do nome (name-refused). */
export const NAME_REFUSAL = {
  'empty-text': "Type a name first. Spaces alone don't count.",
  'invalid-value': 'Use a name of 100 characters or fewer.',
} as const

/** A origem de um resultado: "{tabela} {faixa}" ("Dwarf Background 13"; ui-design da FEAT-012, Decisões entre telas). */
export const resultOrigin = (from: ResultRef) => `${from.table.name} ${rangeText(from.entry)}`

// ui-design da FEAT-032, Textos (SCR-WEB-010): o cartão da vaga e o nome de profissão.

export const PROFESSION_TEXT = {
  /** Linha do regime própria da vaga raiz (Cartão da vaga, item 3): a p.23 deixa escolher ou rolar. */
  regime: 'The book lets you choose any profession, or roll for one.',
  trade: 'Trade for a language',
  chooseType: 'Choose a type.',
  rolledOwned: 'Already yours from another result. It still counts.',
  approval: 'Renamed with GM approval',
  approvalHelp: 'Check this if it replaces the name in the book.',
  printed: 'The name that comes with this entry. You can use your own instead.',
  tradeFor: 'Trade this profession for:',
  tradeNote: 'Neither one lets you write it.',
  traded: 'Traded for a language',
} as const

/** Uma troca pelo que ela dá (slot-trade; Textos): a opção, o valor em títulos e linhas, e o motivo de não ter opção. */
const TRADE_TEXT = {
  speak: { option: 'Speak a new language', value: 'a language to speak', unavailable: 'You already speak every language listed here.' },
  read: { option: 'Read one you speak', value: 'a language to read', unavailable: 'You can already read every language you speak.' },
} as const
export const tradeText = (abilities: Ability[]) => TRADE_TEXT[abilities.includes('speak') ? 'speak' : 'read']

/** A troca vigente de uma vaga: a opção dela na tabela. */
export const tradeIn = (table: TableView, id: string) => table.trade?.find((option) => option.id === id)

/** O valor de uma troca numa linha ou num título: "a language to speak". */
const tradeValue = (table: TableView, id: string) => {
  const option = tradeIn(table, id)
  return option ? tradeText(option.abilities).value : 'a language'
}

/** Vaga de idioma por habilidade (ui-design da FEAT-032, trade-language a reading-kept). */
export const LANGUAGE_TEXT = {
  notSpoken: "you don't speak it",
  optional: "Optional. Only some specialties of this entry give you this. Check yours in the book, and leave this empty if it doesn't.",
  undo: 'Undo choice',
} as const

/** O motivo da vaga sem nenhuma opção (read-write-unavailable). A de falar, só com pacote fictício, usa o da troca. */
export function languageUnavailable(abilities: Ability[] | undefined): string {
  if (!abilities || abilities.includes('speak')) return TRADE_TEXT.speak.unavailable
  const what = abilities.includes('write') ? 'read and write' : 'read'
  return `You can already ${what} every language you speak, so there's nothing to choose here.`
}

/** O rodapé da leitura escolhida de um idioma que já não se fala (reading-kept). */
export const readingKept = (language: string) => `You no longer speak ${language}, but this choice still counts.`

/** O rótulo da grade das entradas do tipo aberto: "Choose a result from Criminal Professions." (slot-choose). */
export const chooseFrom = (table: string) => `Choose a result from ${table}.`

/** "{Reroll|Roll} d20 keeps {Tabela}." (slot-rolled): o que a rolagem só da tabela do tipo mantém. */
export const keepsText = (action: string, table: string) => `${action} keeps ${table}.`

/** Ajuda do nome de profissão: sem nome no pacote, de onde ele vem; com nome no pacote, o que ele troca (Textos, Nome). */
export const professionNameHelp = (from: ResultRef | undefined, printed: string | undefined) =>
  printed !== undefined
    ? `Type the name to use instead of ${printed}. Up to 100 characters.`
    : `Look up ${from ? resultOrigin(from) : 'this entry'} in your book and type its name, or agree on one with your GM. Up to 100 characters.`

/**
 * Chip de uma concessão da entrada (grant-chips): o idioma pela vaga filha, na visão dada ("Language +1 (choose)",
 * "Language +1 (Elvish)"; num idioma de nome digitado, o nome do idioma, nunca o digitado), e a profissão pelo nome. A
 * leitura e a escrita dizem o que dão ("Read and write (choose)"; ui-design da FEAT-032, Resultado da vaga). A ligação a
 * outra tabela não tem chip: a tabela ligada é o nome da entrada.
 */
export function grantText(grant: Exclude<EntryGrantView, { kind: 'table' }>, slots: SlotView[], nameOf: (id: string) => string): string {
  if (grant.kind === 'profession') return `Profession +1 (${grant.name})`
  const found = slots.find((candidate) => candidate.key === grant.slot)
  const slot = found?.kind === 'choose-entity' ? found : undefined
  const chosen = slot?.decided ? nameOf(String(slot.value)) : undefined
  if (grant.abilities.includes('speak')) return `Language +1 (${chosen ?? 'choose'})`
  const open = slot?.unavailable ? 'nothing to choose' : grant.optional ? 'optional' : 'choose'
  return `${abilitiesText(grant.abilities)} (${chosen ?? open})`
}

/** Os chips de uma entrada: os efeitos e, depois deles, as concessões (ui-design da FEAT-012, grant-chips). */
export const entryChips = (entry: EntryView, slots: SlotView[], nameOf: (id: string) => string): string[] => [
  ...entry.effects.map((effect) => effectText(effect)),
  ...entry.grants.flatMap((grant) => (grant.kind === 'table' ? [] : [grantText(grant, slots, nameOf)])),
]

// ui-design da FEAT-012, Textos (SCR-WEB-010): Professions & languages.

export const FIELD_TEXT = {
  professions: 'Professions',
  languages: 'Languages',
  none: 'None yet.',
  noLanguages: 'None yet. Your ancestry gives you your first languages.',
  // Texto provisório: sai na FEAT-032, com as vagas de profissão.
  professionsLater: "Rolling or choosing your two starting professions isn't available yet.",
  /** Com um nome obrigatório em aberto na etapa (ui-design da FEAT-032, step-lists). */
  nameFirst: 'A profession shows up here once you name it.',
} as const

const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/** O que um idioma permite, na ordem fala, leitura, escrita: "Speak", "Speak and read", "Speak, read and write". */
export function abilitiesText(abilities: Ability[]): string {
  const [first, ...rest] = abilities
  if (first === undefined) return ''
  if (rest.length === 0) return capitalized(first)
  return `${[capitalized(first), ...rest.slice(0, -1)].join(', ')} and ${rest[rest.length - 1]}`
}

/**
 * A origem de um idioma ganho: a ancestralidade pelo nome; o resultado pela tabela e a faixa; a troca pela vaga ("Trade of
 * Profession 1"); várias, cada uma com o que dá.
 */
export function languageOrigin(language: GainedLanguage): string {
  const name = ({ origin }: GainedLanguage['origins'][number]) => (origin.kind === 'ancestry' ? origin.name : origin.kind === 'trade' ? `Trade of ${origin.label}` : resultOrigin(origin))
  if (language.origins.length === 1) return name(language.origins[0])
  return language.origins.map((origin) => `${name(origin)} (${origin.abilities.join(', ')})`).join(', ')
}

/** A linha pendente de idioma de outra etapa: o estado, com a origem, e o atalho (language-pending). */
export function pendingLanguageText(decision: Pick<OpenDecision, 'kind' | 'from'>, step: string): { state: string; link: string } {
  const from = decision.from ? ` From ${resultOrigin(decision.from)}.` : ''
  return decision.kind === 'name'
    ? { state: `Not named yet.${from}`, link: `Name it in ${step}` }
    : { state: `Not chosen yet.${from}`, link: `Choose it in ${step}` }
}

/** O contador de idiomas pendentes de outra etapa: "1 language still open in Story". */
export const languagesStillOpen = (count: number, step: string) => `${count} ${count === 1 ? 'language' : 'languages'} still open in ${step}`

/** As pendências de idioma de outra etapa (FR-STEP-021): a vaga de idioma e a do nome dele, na ordem de `openDecisions`. */
export const languagesElsewhere = (view: Pick<CharacterView, 'openDecisions'>, step: Pick<StepView, 'id'>) =>
  view.openDecisions.filter((decision) => decision.of === 'language' && decision.stepId !== step.id)

/**
 * Os contadores do cabeçalho para os idiomas pendentes de outra etapa, um por etapa de origem, na ordem das etapas
 * (ui-design da FEAT-012, Cabeçalho da Professions & languages). Só na etapa com o campo `languages`.
 */
export function languagePills(view: Pick<CharacterView, 'openDecisions' | 'steps'>, step: StepView): string[] {
  if (!step.fields?.includes('languages')) return []
  const pending = languagesElsewhere(view, step)
  return view.steps.flatMap((origin) => {
    const count = pending.filter((decision) => decision.stepId === origin.id).length
    return count > 0 ? [languagesStillOpen(count, origin.name)] : []
  })
}

/**
 * Título da vaga de idioma pelo que ela dá (ui-design da FEAT-032, open-decision-labels-professions): falar, "Extra
 * language"; só ler, "Language to read"; ler e escrever, "Language to read and write".
 */
function languageTitle(abilities: OpenDecision['abilities']): string {
  if (!abilities || abilities.includes('speak')) return 'Extra language'
  return abilities.includes('write') ? 'Language to read and write' : 'Language to read'
}

/** Título de uma pendência pelo `kind` da vaga. */
export function decisionTitle(
  decision: Pick<OpenDecision, 'kind' | 'target' | 'table' | 'dice' | 'of' | 'entity' | 'from'> &
    Partial<Pick<OpenDecision, 'label' | 'source' | 'abilities'>>,
  nameOf: (id: string) => string,
): string {
  switch (decision.kind) {
    // ui-design da FEAT-012, open-decision-labels: "Extra language" e "{Idioma} name"; da FEAT-032, pelo que o idioma dá.
    case 'choose-entity':
      return decision.of === 'language' ? languageTitle(decision.abilities) : 'Ancestry'
    case 'name':
      // O nome de profissão (FEAT-032): "{label} name" ("Profession 1 name"); sem `label`, "Profession name".
      if (decision.of === 'profession') return decision.label === undefined ? 'Profession name' : `${decision.label} name`
      return `${decision.entity?.name ?? 'Language'} name`
    case 'choose-value':
      return decision.target ? nameOf(decision.target) : 'Choice'
    case 'attribute-increase':
      return '+1 to one attribute'
    case 'language-or-profession':
      return 'Extra language or profession'
    case 'attribute-shift':
      return 'Score adjustment'
    // ui-design da FEAT-009, rótulos de pendência: "Dwarf Age", "Insanity 1d6". A vaga raiz `table` (FEAT-032), pelo `label`.
    case 'table':
      if (decision.source === null && decision.label !== undefined) return decision.label
      return decision.table?.name ?? 'Table'
    case 'roll-effect':
      return [decision.target && nameOf(decision.target), decision.dice && effectDice(decision.dice)].filter(Boolean).join(' ')
  }
}

/** O título no anúncio do Roll all: com a vaga entre parênteses no idioma que tem `label` (open-decision-labels-professions). */
export const announcedTitle = (decision: OpenDecision, nameOf: (id: string) => string) =>
  `${decisionTitle(decision, nameOf)}${decision.of === 'language' && decision.label !== undefined ? ` (${decision.label})` : ''}`

/**
 * Onde a pendência se resolve: "{Step}" ou "{Step} · {origem}". Com `from` (as vagas concedidas por um resultado), a
 * origem é ele, no lugar do `source`: "Story · Dwarf Background 13" (ui-design da FEAT-012, open-decision-labels).
 */
export function decisionWhere(decision: OpenDecision, steps: StepView[]): string {
  const step = steps.find((candidate) => candidate.id === decision.stepId)?.name ?? ''
  // Com `label` (FEAT-032, open-decision-labels-professions), é ele, salvo na raiz, que já o tem no título, e no nome de
  // profissão, que mostra o `from`.
  if (decision.label !== undefined && !(decision.kind === 'name' && decision.of === 'profession')) {
    return decision.source === null ? step : `${step} · ${decision.label}`
  }
  if (decision.from) return `${step} · ${resultOrigin(decision.from)}`
  return decision.source ? `${step} · ${decision.source.name}` : step
}

export const OPEN_MESSAGE = {
  'storage-unavailable': STORAGE_UNAVAILABLE,
  'not-found': "This character isn't saved in this browser. It may have been deleted, or created in another browser.",
  unreadable:
    "This character was saved by an earlier version of the generator and can't be opened. Your other characters aren't affected.",
  'pack-load-failed':
    "The rules this character uses couldn't be loaded. Nothing was changed. Check your connection and reload the page.",
} as const

export const SAVE_FAILED = "Your last choice wasn't saved. It's still on screen, but it will be lost if you leave this screen or close the page."

// ui-design da FEAT-011, Textos: diálogo de impacto (SCR-WEB-007), aviso ao abrir e linha do resumo (moldura).

export const IMPACT_TEXT = {
  current: 'Current',
  new: 'New',
  setAside: 'Will be set aside',
  restored: 'Will be restored',
  recalculated: 'Will be recalculated',
  notDecided: 'Not decided yet.',
  chosen: 'Chosen',
  // ui-design da FEAT-010, written-line: o modo de uma escrita na coluna Current ou New.
  written: 'Written',
  d40: 'Set-aside decisions stay with this character, off the sheet, and come back on their own if what they depend on returns.',
  rerollNote: "Whichever result you don't use goes to the log as undone. It isn't set aside.",
  // ui-design da FEAT-032, by-profession-reroll: o mesmo tipo, com as duas tabelas roladas de novo.
  sameTypeNote:
    "The d6 landed on the same type, so the d20 was rolled again. Whichever results you don't use go to the log as undone: they aren't set aside and won't come back.",
} as const

export const staysLabel = (count: number) => `Stays as it is · ${count}`
export const dependsOnText = (decision: string) => `depends on ${decision}`
/** O par do ajuste: "{Atributo} +1, {Atributo} −1". */
export const shiftText = (increase: string, decrease: string) => `${increase} +1, ${decrease} −1`

const ANCESTRY_ACTIONS = { keep: 'Keep current ancestry', apply: 'Apply new ancestry' }
// ui-design da FEAT-012, by-language.
const LANGUAGE_ACTIONS = { keep: 'Keep current language', apply: 'Apply new language' }
const RESULT_ACTIONS = { keep: 'Keep current result', apply: 'Apply new result' }
const RESULTS_ACTIONS = { keep: 'Keep current results', apply: 'Apply new results' }
/** O valor curto de uma escrita nos títulos, nunca o texto (ui-design da FEAT-010, Decisões entre telas). */
const OWN_RESULT = 'your own result'
/**
 * Decide, Enter result ou Roll numa vaga que não é ancestralidade, tabela nem efeito com dado: não acontece no conteúdo
 * do MVP (só essas vagas têm dependentes). O ui-design não tem texto para ela; "Apply new choice" é provisório.
 */
export const CHOICE_ACTIONS = { keep: 'Keep current choice', apply: 'Apply new choice' }

export interface ImpactWording {
  title: string
  keep: string
  apply: string
}

/** Valor curto de uma vaga decidida, para o título: faixa na tabela, total no efeito, nome ou número nas escolhas. */
function shortValue(slot: SlotView | undefined, nameOf: (id: string) => string): string | null {
  if (!slot?.decided) return null
  if (slot.kind === 'table') return slot.result ? (slot.result.mode === 'written' ? OWN_RESULT : 'entry' in slot.result ? rangeText(slot.result.entry) : null) : null
  if (slot.kind === 'roll-effect') return slot.result ? String(slot.result.total) : null
  if (slot.kind === 'choose-entity') return nameOf(String(slot.value))
  if (slot.kind === 'name') return slot.value ?? null
  if (slot.kind === 'attribute-shift') return slot.value ? shiftText(nameOf(slot.value.increase), nameOf(slot.value.decrease)) : null
  return slot.value === undefined ? null : typeof slot.value === 'number' ? formatNumber(slot.value) : String(slot.value)
}

const changeTitle = (subject: string, from: string | null, to: string | null) =>
  from === null ? `Change ${subject} to ${to}?` : `Change ${subject} from ${from} to ${to}?`

/**
 * Título e ações do diálogo pela variante (ui-design da FEAT-011 e da FEAT-010, Textos, diálogo de impacto). O `write` e
 * o Choose, o Enter result e o Roll sobre uma escrita usam o título de troca, com "your own result" como valor curto.
 */
export function impactWording(
  kind: 'decide' | 'roll' | 'enter' | 'clear' | 'write',
  slot: SlotView | undefined,
  from: SlotView | undefined,
  to: SlotView | undefined,
  nameOf: (id: string) => string,
): ImpactWording {
  const subject = slot ? decisionTitle(toOpenDecision(slot), nameOf) : ''
  const current = shortValue(from, nameOf)
  const next = shortValue(to, nameOf)
  if (kind === 'clear') {
    const noun = slot?.kind === 'table' || slot?.kind === 'roll-effect' ? 'result' : 'choice'
    return { title: `Undo your ${subject} ${noun}?`, keep: `Keep current ${noun}`, apply: 'Apply undo' }
  }
  if (slot?.kind === 'choose-entity' && slot.of === 'ancestry') {
    return { title: current === null ? changeTitle(subject, null, next) : `Switch from ${current} to ${next}?`, ...ANCESTRY_ACTIONS }
  }
  if (slot?.kind === 'choose-entity' && slot.of === 'language') return { title: changeTitle('your extra language', current, next), ...LANGUAGE_ACTIONS }
  if (slot?.kind === 'table' || slot?.kind === 'roll-effect') {
    if (kind === 'roll') return { title: current === null ? `Use this roll for ${subject}?` : `Use the new roll for ${subject}?`, ...RESULT_ACTIONS }
    return { title: changeTitle(subject, current, next), ...RESULT_ACTIONS }
  }
  return { title: changeTitle(subject, current, next), ...CHOICE_ACTIONS }
}

/** Um lado do diálogo de uma vaga de profissão: a raiz e a tabela da entrada dela. */
export interface ProfessionSide {
  root?: TableSlot
  entry?: TableSlot
}

/**
 * Current e New de uma vaga `table` com `label` (ui-design da FEAT-032, SCR-WEB-007), a partir da vaga `key`, a raiz ou a
 * filha. Cada uma sai, nesta ordem, de `impact.change`, de `impact.replaced` ou da visão da coluna. `undefined` nas outras
 * vagas, que seguem as variantes da FEAT-009 à FEAT-012.
 */
export function professionSides(impact: Impact, key: string | undefined): { label: string; from: ProfessionSide; to: ProfessionSide } | undefined {
  const slotAt = (at: string, which: 'from' | 'to'): SlotView | undefined => {
    if (impact.change?.key === at) return impact.change[which]
    const replaced = impact.replaced?.find((item) => item.key === at)
    return replaced ? replaced[which] : impact[which === 'from' ? 'before' : 'after'].slots.find((slot) => slot.key === at)
  }
  const tableAt = (at: string, which: 'from' | 'to') => {
    const slot = slotAt(at, which)
    return slot?.kind === 'table' ? slot : undefined
  }
  const changed = key === undefined ? undefined : (tableAt(key, 'from') ?? tableAt(key, 'to'))
  if (key === undefined || changed?.label === undefined) return undefined
  const side = (which: 'from' | 'to'): ProfessionSide => {
    const root = tableAt(key.split('=')[0], which)
    const link = root && linkOf(entryOf(root))
    return { root, entry: link && tableAt(link.slot, which) }
  }
  return { label: changed.label, from: side('from'), to: side('to') }
}

const isTraded = ({ root }: ProfessionSide) => root?.result?.mode === 'traded'
/** O objeto da vaga nas ações e nas notas: "profession" ou "trade" (Decisões entre telas). */
const professionNoun = (side: ProfessionSide) => (isTraded(side) ? 'trade' : 'profession')

/** O valor de uma vaga raiz em título e anúncio: "{Tabela} {faixa}", ou "a language to speak"; aberta, `null`. */
export function professionValue({ root, entry }: ProfessionSide): string | null {
  if (!root?.result) return null
  if (root.result.mode === 'traded') return tradeValue(root.table, root.result.trade)
  const type = entryOf(root)
  if (!type) return null
  const name = linkOf(type)?.table.name
  if (name === undefined) return rangeText(type.key)
  const chosen = entry && entryOf(entry)
  return chosen ? `${name} ${rangeText(chosen.key)}` : name
}

/**
 * Título e ações do diálogo de uma vaga de profissão (ui-design da FEAT-032, Textos, Diálogo), sempre pela vaga raiz, também
 * quando a mudança é da filha. `wasOpen`: a vaga da mudança estava sem decisão.
 */
export function professionWording(kind: 'decide' | 'roll', wasOpen: boolean, sides: { label: string; from: ProfessionSide; to: ProfessionSide }): ImpactWording {
  const { label, from, to } = sides
  const actions = { keep: `Keep current ${professionNoun(from)}`, apply: `Apply new ${professionNoun(to)}` }
  if (kind === 'roll') return { title: `Use ${wasOpen ? 'this' : 'the new'} roll for ${label}?`, ...actions }
  const next = professionValue(to)
  if (isTraded(to) && !isTraded(from)) return { title: `Trade ${label} for ${next}?`, ...actions }
  return { title: changeTitle(label, wasOpen ? null : professionValue(from), next), ...actions }
}

/** A nota de uma rerrolagem de profissão, pelo que o d6 indicou (by-profession-reroll). */
export function professionRerollNote(impact: Impact, { from, to }: { from: ProfessionSide; to: ProfessionSide }): string {
  if (impact.change?.key !== to.root?.key) return IMPACT_TEXT.rerollNote
  if (impact.replaced) return IMPACT_TEXT.sameTypeNote
  const noun = isTraded(from) ? 'trade' : 'type'
  if (to.entry && impact.restored.some((item) => item.key === to.entry?.key)) {
    return `The d6 landed on a type you had before, so its profession comes back and the d20 wasn't rolled. Whichever you don't use, the new d6 result or the ${noun} you have now, goes to the log as undone.`
  }
  return `Rolls you don't use go to the log as undone, not set aside. If you apply them, the ${noun} they replace goes there instead.`
}

/** O diálogo `roll-all` (ui-design da FEAT-010, by-roll-all): com uma tabela, o da rolagem numa vaga aberta. */
export function rollAllWording(count: number, subject: string): ImpactWording {
  if (count === 1) return { title: `Use this roll for ${subject}?`, ...RESULT_ACTIONS }
  return { title: `Use these rolls for ${count} tables?`, ...RESULTS_ACTIONS }
}

export const NOTICE_TEXT = {
  title: 'The rules changed since this character was last saved.',
  setAside: 'Set aside, because the current rules no longer have them:',
  reopened: "Where the rules still ask for a decision, it's open again in Open decisions.",
  restored: 'Restored, because the current rules have them again:',
  dismiss: 'Dismiss',
} as const

export const earlierDecisions = (count: number) => `${count} earlier ${count === 1 ? 'decision' : 'decisions'}`
export const setAsideCount = (count: number) => `${count} set aside`

type Decision = ImpactItem['decision']
type LogEntry = Extract<Snapshot, { status: 'ready' }>['document']['log'][number]
type DecisionEntry = Extract<LogEntry, { kind: 'decision' }>

/**
 * As partes de uma linha de decisão (ui-design da FEAT-011, Linha de decisão): título, valor e, em resultado, o modo. Na
 * escrita (ui-design da FEAT-010, written-line), sem valor: o texto inteiro, numa linha abaixo.
 */
export interface LineParts {
  title: string
  value: string
  mode?: string
  text?: string
}

/**
 * O valor de um resultado de tabela na linha: a faixa e o nome da entidade, da tabela ligada ou do pacote, se há ("7–8 Orcs",
 * "5 Religious Professions", "3 Artisan", "8–12").
 */
function entryValue(table: TableView, key: string): string {
  const entry = table.entries.find((candidate) => candidate.key === key)
  return [rangeText(key), entry?.entity?.name ?? linkOf(entry)?.table.name ?? entry?.name].filter(Boolean).join(' ')
}

/** A marca do mestre na linha de um nome de profissão (ui-design da FEAT-032, profession-lines), no lugar do modo. */
const approvedMode = (approved: true | undefined) => approved && { mode: 'renamed with GM approval' }

/**
 * A linha de uma vaga `table` decidida, pelo resultado na visão (colunas e anúncio do Roll all, FEAT-010). O título é o
 * rótulo de pendência dela (`decisionTitle`): o nome da tabela, ou o da vaga raiz de profissão. A troca não tem modo.
 */
export function resultParts(slot: TableSlot): LineParts {
  const title = decisionTitle(toOpenDecision(slot), (id) => id)
  const { result } = slot
  if (!result) return { title, value: '' }
  if (result.mode === 'traded') return { title, value: tradeValue(slot.table, result.trade) }
  if (result.mode === 'written') return { title, value: '', mode: 'written', text: result.text }
  return { title, value: entryValue(slot.table, result.entry), mode: result.mode }
}

/** Uma decisão guardada na vaga dela: o rótulo de pendência, o valor gravado e o modo, só em resultado. */
export function partsOf(slot: SlotView, decision: Decision, nameOf: (id: string) => string): LineParts {
  const title = decisionTitle(toOpenDecision(slot), nameOf)
  switch (slot.kind) {
    case 'table': {
      if (decision.mode === 'written') return { title, value: '', mode: decision.mode, text: decision.text }
      if (decision.mode === 'chosen' && typeof decision.value === 'object') {
        return { title, value: 'trade' in decision.value ? tradeValue(slot.table, decision.value.trade) : '' }
      }
      const key = decision.mode === 'chosen' ? String(decision.value) : 'entry' in decision ? (decision.entry ?? '') : ''
      return { title, value: entryValue(slot.table, key), mode: decision.mode }
    }
    case 'roll-effect':
      return { title, value: decision.mode === 'chosen' ? String(decision.value) : 'total' in decision ? String(decision.total) : '', mode: decision.mode }
    case 'attribute-shift': {
      const { increase, decrease } = (decision as Extract<Decision, { mode: 'chosen' }>).value as { increase: string; decrease: string }
      return { title, value: shiftText(nameOf(increase), nameOf(decrease)) }
    }
    case 'choose-entity': {
      const { value } = decision as Extract<Decision, { mode: 'chosen' }>
      // A leitura de um idioma de nome digitado: a written-line com o nome e o idioma (FEAT-032, profession-lines).
      if (typeof value === 'object' && 'language' in value) return { title, value: '', text: `${value.name} · ${nameOf(value.language)}` }
      return { title, value: nameOf(String(value)) }
    }
    // O nome digitado (ui-design da FEAT-012, language-lines): a forma da written-line, sem modo; no de profissão, com a
    // marca do mestre (FEAT-032).
    case 'name':
      return decision.mode === 'written' ? { title, value: '', text: decision.text, ...approvedMode(decision.approved) } : { title, value: '', text: '' }
    default: {
      const value = (decision as Extract<Decision, { mode: 'chosen' }>).value
      return { title, value: typeof value === 'number' ? formatValue(value) : String(value) }
    }
  }
}

/** O idioma decidido nestas etapas, pelo log, que não diz se era falar ou ler (ui-design da FEAT-032, Vindas do log). */
const LOGGED_LANGUAGE_TITLE: Record<string, string> = { 'step:professions-languages': 'Language' }

/** O título de uma decisão pela entrada de log dela. */
function loggedTitle({ slotKind, origin, subject, step }: DecisionEntry): string {
  // ui-design da FEAT-012, language-lines: a escolha de idioma concedida por uma tabela é "Extra language"; o nome,
  // "{Idioma} name", sem modo. A ancestralidade continua com o título da etapa.
  if (slotKind === 'choose-entity' && origin?.id.startsWith('table:')) {
    return LOGGED_LANGUAGE_TITLE[step.id] ?? decisionTitle({ kind: 'choose-entity', of: 'language' }, (id) => id)
  }
  if (slotKind === 'name') {
    // O `subject` de um nome de profissão é a tabela dele (FEAT-032 §3.3); o de um idioma, o idioma.
    const of = subject?.id.startsWith('table:') ? 'profession' : 'language'
    return decisionTitle({ kind: 'name', of, ...(subject && { entity: subject }) }, (id) => id)
  }
  return subject?.name ?? step.name
}

/**
 * Uma suspensa sem vaga (vaga não gerada): os nomes congelados da entrada `decision` original, pelo `logged`, só para
 * exibir (technical-design §3.3; ui-design, open-notice). Sem a entrada, `undefined`.
 */
export function partsOfLogged(log: LogEntry[], logged: number | undefined): LineParts | undefined {
  const entry = log.find((candidate): candidate is DecisionEntry => candidate.kind === 'decision' && candidate.id === logged)
  if (!entry) return undefined
  const title = loggedTitle(entry)
  const { result } = entry
  if ('text' in result && entry.slotKind === 'name') return { title, value: '', text: result.text, ...approvedMode(result.approved) }
  // A escrita (ui-design da FEAT-010, written-line): o texto da entrada, inteiro, com o modo `written` dela.
  if ('text' in result) return { title, value: '', mode: entry.mode, text: result.text }
  if ('trade' in result) return { title, value: 'traded for a language' }
  const value =
    'entry' in result
      ? [rangeText(result.entry), result.entity?.name].filter(Boolean).join(' ')
      : 'shift' in result
        ? shiftText(result.shift.increase.name, result.shift.decrease.name)
        : 'value' in result
          ? formatValue(result.value)
          : result.entity.name
  const isResult = entry.slotKind === 'table' || entry.slotKind === 'roll-effect'
  return { title, value, ...(isResult && { mode: entry.mode }) }
}

/** Id de elemento da vaga, para o atalho `?slot=` (FR-FLOW-011). */
export const slotElementId = (key: string) => `slot-${key.replace(/[^a-z0-9-]/g, '_')}`
