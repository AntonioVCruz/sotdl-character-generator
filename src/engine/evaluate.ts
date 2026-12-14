import type {
  AncestryItem,
  AttributeShift,
  CharacterDocument,
  Decision,
  DecisionValue,
  Dice,
  EntryKey,
  Formula,
  LanguageItem,
  GrantedSlot,
  NamedLanguage,
  Regime,
  SheetField,
  SlotDef,
  TableItem,
  TableRegime,
} from '../content'
import { evaluateFormula, evaluateFormulas, formatFormula, type Finish, type Value } from './formula'
import { differsFromDefault, mechanics } from './mechanics'
import { isKind, type Provenance, type Resolved, type Rules } from './resolve'

// Visão do personagem (ADR-004 §3; technical-design §3.3 `CharacterView`): função pura das regras e das decisões.

export type StepStatus = 'locked' | 'optional' | 'not-started' | 'open' | 'done'

export interface StepView {
  id: string
  /** Parte local do id, usada na rota (`#/characters/:id/:step`). */
  slug: string
  name: string
  page?: number
  regime?: Regime
  index: number
  status: StepStatus
  /** Etapas de `requires` com vaga raiz em aberto (FR-FLOW-005). */
  lockedBy: string[]
  /** Contadores só das vagas obrigatórias: a vaga `optional` fica fora (FEAT-008 D2). */
  decided: number
  open: number
  total: number
  /** Campos da ficha que a etapa reúne (P28; FEAT-012 D12): o corpo da tela. */
  fields?: SheetField[]
}

export interface SlotSource {
  id: string
  name: string
}

export interface EntityOption {
  id: string
  name: string
  provenance: Provenance
  /** Linha de mecânica gerada dos dados (FR-CONT-009). */
  mechanics: string[]
  /**
   * "Already yours" (FEAT-012 D9; FR-DEC-013): o personagem já tem por outra origem tudo o que a vaga dá no idioma
   * (FEAT-032 §3.2). Só exibição.
   */
  owned?: true
  /** Por que a regra impede a opção (P31): ler pede um idioma que o personagem fala. Só exibição (FEAT-032 D5). */
  ineligible?: 'not-spoken'
  /** O nome se digita (FEAT-012 D3). */
  typed?: true
  /** Na leitura de um `typed`: o valor a decidir, com o nome com que ele foi falado (FEAT-032 §3.2). */
  named?: NamedLanguage
}

interface SlotBase {
  key: string
  stepId: string
  /** Na raiz `table` e em toda descendente dela, o nome da vaga: "Profession 1" (FEAT-032 §3.2). */
  label?: string
  decided: boolean
  value?: string | number
  /** Na vaga decidida: o índice da ativa entre os candidatos (FEAT-011 §3.1); 0 é `decisions[key]`. */
  candidate?: number
  /** Entidade que concedeu a vaga; `null` na vaga raiz da etapa. */
  source: SlotSource | null
}

export interface NamedRef {
  id: string
  name: string
}

/** O resultado que concedeu uma vaga filha de uma entrada (FEAT-012 §3.2): a tabela e a entrada vigente. */
export interface ResultRef {
  table: NamedRef
  entry: EntryKey
}

export type Ability = 'speak' | 'read' | 'write'

/** Efeito de uma entrada (FEAT-009 §3.3): quantia fixa, ou dado decidido na vaga `roll-effect` de chave `slot`. */
export type EffectView =
  | { id: string; target: NamedRef; op: 'add' | 'set'; amount: number }
  | { id: string; target: NamedRef; op: 'add'; dice: Dice; slot: string }

export interface EntryView {
  key: EntryKey
  range: [number, number]
  /** A página da entrada, ou a da tabela (FR-DEC-008, 012). */
  provenance: Provenance
  entity?: NamedRef
  /** Nome curto referenciado por outra regra (D36; FEAT-012 §3.1). */
  name?: string
  /** A entrada pede uma especialidade: pode se repetir (FEAT-032 D4). */
  repeatable?: true
  /** "Already yours" (FR-DEC-013): numa tabela de nomes, o personagem já tem a profissão por outra origem. Só exibição. */
  owned?: true
  effects: EffectView[]
  /** Concessões da entrada (FEAT-012 §3.2); `[]` na entrada sem concessão. */
  grants: EntryGrantView[]
}

/**
 * Concessão de uma entrada: `language` abre a vaga `slot` (D5), com o que ela dá em `abilities`; `profession` dá a entrada
 * nomeada `entry` de `table` (D10); `table` abre a vaga `slot` da tabela ligada, que vem inteira, para escolher nela antes
 * de decidir a entrada (FEAT-032 §3.2; FR-DEC-006).
 */
export type EntryGrantView =
  | { id: string; kind: 'language'; slot: string; abilities: Ability[]; optional?: true }
  | { id: string; kind: 'profession'; table: NamedRef; entry: EntryKey; name: string }
  | { id: string; kind: 'table'; slot: string; table: TableView }

/** Troca do resultado por um idioma (FEAT-032 §3.2; D12): `slot` é a vaga de idioma que ela abre. */
export interface TradeView {
  id: string
  abilities: Ability[]
  slot: string
  /** Nenhum idioma a escolher nela: todos já possuídos ou impedidos (FEAT-032 D6). */
  unavailable?: true
}

export type TableMode = 'roll' | 'choose' | 'enter' | 'write' | 'trade'

export interface TableView {
  id: string
  name: string
  provenance: Provenance
  dice: Dice
  /** Do total: `count + modifier` a `count × sides + modifier`. */
  range: [number, number]
  /** Do Enter result: a soma que os dados mostram, `count` a `count × sides` (D4). */
  enterRange: [number, number]
  regime: TableRegime
  field?: SheetField
  /** As entradas são nomes curtos a digitar (D36; FEAT-032 D11). */
  names?: true
  /**
   * Roll e Choose sempre; Enter result também no regime `roll` (D6; FR-DEC-001, 004); Write no `roll-or-choose` (FEAT-010
   * D4); Trade na vaga com `trade` (FEAT-032 D12).
   */
  modes: TableMode[]
  trade?: TradeView[]
  /** Na ordem do início da faixa, nunca na das chaves do objeto (§3.1). */
  entries: EntryView[]
}

/**
 * O que foi gravado (D3): faces ou soma, modificador, total e entrada nunca são recalculados pelo dado atual. A escrita
 * (FEAT-010 D1) tem só o texto do jogador, sem entrada; a troca (FEAT-032 D12), só o id dela.
 */
export type TableResult =
  | { mode: 'rolled'; entry: EntryKey; faces: number[]; modifier: number; total: number; rolls: number }
  | { mode: 'entered'; entry: EntryKey; sum: number; modifier: number; total: number }
  | { mode: 'chosen'; entry: EntryKey }
  | { mode: 'written'; text: string }
  | { mode: 'traded'; trade: string }

export type DiceResult =
  | { mode: 'rolled'; faces: number[]; modifier: number; total: number }
  | { mode: 'entered'; sum: number; modifier: number; total: number }

export type SlotView =
  // A ancestralidade (vaga raiz) ou, filha de uma entrada ou de uma troca, o idioma (FEAT-012 D6; FEAT-032 §3.2), com
  // `grant`, o que ela dá em `abilities` e, na de uma entrada, `from`. `named` é o nome gravado na leitura de um `typed`.
  | (SlotBase & {
      kind: 'choose-entity'
      of: 'ancestry' | 'language'
      options: EntityOption[]
      optional?: true
      grant?: string
      from?: ResultRef
      abilities?: Ability[]
      named?: string
      /** Sem decisão e sem opção disponível: não conta como aberta (FEAT-032 D6). A validade não a lê. */
      unavailable?: true
    })
  // O nome de um idioma `typed` (FEAT-012 D7), filha da vaga do idioma: `source` e `entity` são o idioma, `from` o da mãe.
  // O nome de uma profissão (FEAT-032 D2, D3), filha da entrada que a dá: `entity` é a tabela do nome, `from` a tabela e a
  // entrada que o deram; `printed` é o nome do pacote, e com ele a vaga é `optional`; `approved`, a marca do mestre.
  | (SlotBase & {
      kind: 'name'
      of: 'language' | 'profession'
      grant: string
      entity: NamedRef
      from?: ResultRef
      value?: string
      optional?: true
      printed?: string
      approved?: true
    })
  | (SlotBase & { grant: string } & Exclude<GrantedSlot, { kind: 'table' }>)
  // Ajuste de scores (FEAT-008 §3.3): as opções são os atributos vigentes.
  | (Omit<SlotBase, 'value'> &
      Extract<SlotDef, { kind: 'attribute-shift' }> & { options: { id: string; name: string }[]; value?: AttributeShift })
  // FEAT-009 §3.3: a tabela concedida e o efeito com dado da entrada vigente (D7). Com a ativa escrita ou trocada, sem
  // `value`. Na vaga raiz (FEAT-032 §3.2), `source` é nulo e `grant` é o nome da vaga na etapa.
  | (SlotBase & { kind: 'table'; grant: string; table: TableView; value?: EntryKey; result?: TableResult })
  | (SlotBase & { kind: 'roll-effect'; dice: Dice; enterRange: [number, number]; target: NamedRef; result?: DiceResult })

export type SlotKind = SlotView['kind']

export interface OpenDecision {
  key: string
  kind: SlotKind
  stepId: string
  source: SlotSource | null
  /** O nome da vaga raiz `table`, nela e nas descendentes: "Profession 1" (FEAT-032 §3.2). */
  label?: string
  target?: string
  /** Na vaga `table`, para o rótulo ("Dwarf Age"). */
  table?: NamedRef
  /** Na vaga `roll-effect`, com `target`, para o rótulo ("Insanity 1d6"). */
  dice?: Dice
  /** Em toda `choose-entity` (FEAT-012 D17) e em toda `name` (FEAT-032 §3.2). */
  of?: 'ancestry' | 'language' | 'profession'
  /** Na vaga de idioma: o que ela dá (FEAT-032 §3.2). */
  abilities?: Ability[]
  /** Na vaga `name`: o que se nomeia. */
  entity?: NamedRef
  /** Na filha de uma entrada, e na neta: o resultado que a concedeu. */
  from?: ResultRef
}

/** A vaga na forma de pendência: o que o rótulo dela precisa (FR-FLOW-010). */
export function toOpenDecision(slot: SlotView): OpenDecision {
  return {
    key: slot.key,
    kind: slot.kind,
    stepId: slot.stepId,
    source: slot.source,
    ...(slot.label !== undefined && { label: slot.label }),
    ...(slot.kind === 'choose-value' && { target: slot.target }),
    ...(slot.kind === 'table' && { table: { id: slot.table.id, name: slot.table.name } }),
    ...(slot.kind === 'roll-effect' && { target: slot.target.id, dice: slot.dice }),
    ...(slot.kind === 'choose-entity' && { of: slot.of, ...(slot.abilities && { abilities: slot.abilities }) }),
    ...(slot.kind === 'name' && { of: slot.of, entity: slot.entity }),
    ...((slot.kind === 'choose-entity' || slot.kind === 'name') && slot.from && { from: slot.from }),
  }
}

/**
 * Parcela de um valor, na ordem dos estágios do P11b (FR-CALC-005). Toda parcela é aditiva: o total é a soma dos
 * `value` (FEAT-008 D5). `define`, `sum` e `manual` são pontos de extensão (FEAT-009, FEAT-019).
 */
export type Stage =
  | {
      stage: 'base'
      value: Value
      formula?: string
      origin: { kind: 'ancestry'; id: string; name: string } | { kind: 'default'; id: string }
    }
  | { stage: 'modifier'; value: number; origin: { kind: 'slot'; key: string; stepId: string; slotKind: SlotKind } }
  // FEAT-009 §3.3: efeitos de resultado. No `define`, `value` é a diferença para o total anterior, e `set` o valor posto;
  // no `sum` pendente (efeito com dado sem decisão), `value` é `null`.
  | { stage: 'define'; value: Value; set: number; origin: ResultOrigin }
  | { stage: 'sum'; value: Value; origin: ResultOrigin }
  // Só quando o limite corta (FR-CALC-007): `value` é a diferença, `limit` o valor do limite e `formula` o texto dele.
  | { stage: 'limit'; value: number; bound: 'max' | 'min'; limit: number; formula: string; origin: { kind: 'default'; id: string } }

/** De onde vem um efeito de resultado: a vaga `table` e a entrada vigente (FEAT-009 §3.3). */
export interface ResultOrigin {
  kind: 'table'
  key: string
  stepId: string
  table: NamedRef
  entry: EntryKey
}

type ModifierStage = Extract<Stage, { stage: 'modifier' }>
type ResultStage = Extract<Stage, { stage: 'define' | 'sum' }>
/** Efeito de resultado coletado para um alvo: `amount` é `null` enquanto a vaga `roll-effect` (`pendingOn`) está aberta. */
type ResultEffect = { op: 'set' | 'add'; amount: number | null; pendingOn?: string; origin: ResultOrigin }
type LimitStage = Extract<Stage, { stage: 'limit' }>

export interface AttributeSummary {
  id: string
  name: string
  score: Value
  modifier: Value
  /** Vaga cuja decisão falta para o valor: a `roll-effect` de um efeito com dado (FEAT-009 §3.3). */
  pendingOn?: string
  composition: Stage[]
}

export interface CharacteristicSummary {
  id: string
  name: string
  value: Value
  formula: string
  /** Vaga cuja decisão falta para o valor (ex.: `ancestry=human/size`). */
  pendingOn?: string
  /** Os limites declarados, cortando ou não, para a linha legível (FR-CALC-003). */
  limits: { bound: 'max' | 'min'; formula: string; limit: Value }[]
  composition: Stage[]
}

/**
 * De onde vem um idioma ganho (FEAT-012 §3.2): a ancestralidade; o resultado, com a chave da vaga do idioma em `slot`; ou
 * a troca de um resultado (FEAT-032 §3.2), com a vaga trocada em `key` e o nome dela em `label`.
 */
export type GainOrigin =
  | { kind: 'ancestry'; id: string; name: string }
  | (ResultOrigin & { slot: string })
  | { kind: 'trade'; key: string; stepId: string; label: string; slot: string }

/**
 * Um idioma ganho (FR-STEP-020; D8, D14): `abilities` é a união das origens, na ordem fala, leitura, escrita. No `typed`,
 * `name` é o nome digitado.
 */
export interface GainedLanguage {
  id: string
  name: string
  typed?: true
  abilities: Ability[]
  origins: { abilities: Ability[]; origin: GainOrigin }[]
}

/**
 * Uma profissão ganha (FEAT-032 §3.2; FR-STEP-015, 016): `table` e `entry` são os do nome, e `origin`, o resultado que a
 * deu. `name` é o digitado ou, sem ele, o do pacote; com os dois, `printed` traz o do pacote. `approved` é a marca do
 * mestre no nome digitado (D2).
 */
export interface GainedProfession {
  table: NamedRef
  entry: EntryKey
  name: string
  printed?: string
  approved?: true
  origin: ResultOrigin
}

export interface Summary {
  attributes: AttributeSummary[]
  characteristics: CharacteristicSummary[]
  gained: {
    languages: GainedLanguage[]
    professions: GainedProfession[]
    talents: { id: string; name: string; page: number }[]
  }
}

/**
 * Uma decisão guardada e onde está (FEAT-011 §3.1): `index` 0 é `decisions[key]`, e i ≥ 1 é `earlier[key][i − 1]`.
 * `decision` vem sem a marca `setAside`; `parent` é a vaga mãe (`parentKey`).
 */
export interface StoredRef {
  key: string
  index: number
  decision: Decision
  parent: string | null
}

/** Por que uma guardada não é a ativa (ADR-004 §1): vaga não gerada, validade, ou outra mais recente que passa (FR-CHG-018). */
export type SetAsideReason = 'not-generated' | 'invalid' | 'superseded'

/** Suspensa (D40): `slot` vem quando a vaga é gerada. */
export type SetAsideRef = StoredRef & { reason: SetAsideReason; slot?: SlotView }

export interface CharacterView {
  level: 0
  ancestry: string | null
  steps: StepView[]
  slots: SlotView[]
  /** Vagas vivas sem decisão, na ordem das etapas (FR-FLOW-010, FR-DEC-011). */
  openDecisions: OpenDecision[]
  /** Resumo vivo (FR-FLOW-012): calculado a cada avaliação, nunca gravado (FR-CALC-001). */
  summary: Summary
  /**
   * Guardadas e não ativas (D40; FR-CHG-019), na ordem das vagas e, no fim, as de vagas não geradas por chave. Não
   * contam como decisão aberta (FR-CHG-012).
   */
  setAside: SetAsideRef[]
}

/** Chave de vaga filha: `<mãe>=<parte local do valor>/<grantId>` (ex.: `ancestry=human/size`). */
export function childKey(parent: string, value: string, grant: string): string {
  return `${parent}=${value.slice(value.indexOf(':') + 1)}/${grant}`
}

export const isRootKey = (key: string) => !key.includes('=')

/** A vaga mãe (FEAT-011 §3.1): `ancestry=dwarf/background=2/insanity` → `ancestry=dwarf/background`; raiz → `null`. */
export function parentKey(key: string): string | null {
  const at = key.lastIndexOf('=')
  return at < 0 ? null : key.slice(0, at)
}

/** Candidatos de uma vaga (ADR-004 §3): `decisions[key]` e depois `earlier[key]`, da mais recente para a mais antiga. */
export function candidatesOf(character: CharacterDocument, key: string): Decision[] {
  const latest = character.decisions[key]
  return latest === undefined ? [] : [latest, ...(character.earlier?.[key] ?? [])]
}

/** A decisão como a visão a mostra: sem a marca, que o motor nunca lê (ADR-004 §1, cuidado 3). */
export function unmarked(decision: Decision): Decision {
  const copy = { ...decision }
  delete copy.setAside
  return copy
}

/** Quais candidatos de cada vaga gerada passam na validade dela, por chave. */
type Checked = Map<string, boolean[]>

/**
 * A ativa de uma vaga gerada (ADR-004 §3): o primeiro candidato que passa na validade (`judge` devolve o valor dele).
 * Registra em `checked` o resultado de cada candidato, para as suspensas da visão.
 */
function activeOf<T>(
  character: CharacterDocument,
  key: string,
  checked: Checked,
  judge: (decision: Decision) => T | undefined,
): { index: number; value: T } | undefined {
  const judged = candidatesOf(character, key).map(judge)
  checked.set(
    key,
    judged.map((value) => value !== undefined),
  )
  const index = judged.findIndex((value) => value !== undefined)
  return index < 0 ? undefined : { index, value: judged[index] as T }
}

/** As suspensas (FEAT-011 §3.1): por vaga gerada, as não ativas; no fim, as de vagas não geradas, por chave. */
function setAsideOf(character: CharacterDocument, slots: SlotView[], checked: Checked): SetAsideRef[] {
  const stored = (key: string, index: number, decision: Decision): StoredRef => ({
    key,
    index,
    decision: unmarked(decision),
    parent: parentKey(key),
  })
  const generated = slots.flatMap((slot) => {
    const valid = checked.get(slot.key) ?? []
    const active = slot.decided ? slot.candidate! : -1
    return candidatesOf(character, slot.key).flatMap((decision, index): SetAsideRef[] => {
      if (index === active) return []
      const reason: SetAsideReason = valid[index] && active >= 0 && index > active ? 'superseded' : 'invalid'
      return [{ ...stored(slot.key, index, decision), reason, slot }]
    })
  })
  const live = new Set(slots.map((slot) => slot.key))
  const orphans = Object.keys(character.decisions)
    .filter((key) => !live.has(key))
    .sort()
    .flatMap((key) =>
      candidatesOf(character, key).map((decision, index): SetAsideRef => ({ ...stored(key, index, decision), reason: 'not-generated' })),
    )
  return [...generated, ...orphans]
}

export function evaluate(rules: Rules, character: CharacterDocument): CharacterView {
  const checked: Checked = new Map()
  const tree = slotTree(rules, character, checked)
  const root = tree.find((slot) => slot.kind === 'choose-entity' && slot.of === 'ancestry' && slot.decided)
  const ancestry = root ? (rules.items.get(root.value as string) as AncestryItem) : null
  const granted = gains(tree)
  const slots = withPossessions(rules, tree, languagesHeld(rules, ancestry, granted))

  const rootOpen = (stepId: string) => slots.some((slot) => slot.stepId === stepId && isRootKey(slot.key) && countsAsOpen(slot))
  const steps = rules.steps.map((step, index): StepView => {
    const all = slots.filter((slot) => slot.stepId === step.id)
    const decided = all.filter((slot) => slot.decided && !isOptional(slot)).length
    const open = all.filter(countsAsOpen).length
    // Só vaga raiz obrigatória de etapa em `requires` bloqueia; vaga concedida nunca bloqueia etapa (P4, FR-FLOW-007).
    const lockedBy = (step.requires ?? []).filter(rootOpen)
    // FEAT-008 §3.3: `done` com ao menos uma vaga (contando as opcionais) e nenhuma obrigatória aberta; `open` com
    // obrigatória aberta e alguma vaga decidida ou concedida por outra etapa; o resto, `not-started`.
    const started = all.some((slot) => slot.decided || slot.source !== null)
    const status: StepStatus = lockedBy.length
      ? 'locked'
      : step.optional
        ? 'optional'
        : all.length > 0 && open === 0
          ? 'done'
          : open > 0 && started
            ? 'open'
            : 'not-started'
    return {
      id: step.id,
      slug: step.id.slice(step.id.indexOf(':') + 1),
      name: step.name,
      ...(step.page !== undefined && { page: step.page }),
      ...(step.regime && { regime: step.regime }),
      index,
      status,
      lockedBy,
      decided,
      open,
      total: decided + open,
      ...(step.fields && { fields: step.fields }),
    }
  })

  const stepIndex = new Map(steps.map((step) => [step.id, step.index]))
  // As vagas de uma etapa bloqueada não são pendência até ela se abrir (FR-FLOW-004; FEAT-032 §3.2).
  const locked = new Set(steps.filter((step) => step.status === 'locked').map((step) => step.id))
  const openDecisions = slots
    .filter((slot) => countsAsOpen(slot) && !locked.has(slot.stepId))
    .map(toOpenDecision)
    .sort((a, b) => stepIndex.get(a.stepId)! - stepIndex.get(b.stepId)!)

  const summary = summarize(
    rules,
    ancestry,
    (grant) => {
      const slot = root && ancestry && slots.find((candidate) => candidate.key === childKey(root.key, ancestry.id, grant))
      return { key: slot?.key, value: slot?.decided ? (slot.value as number) : null }
    },
    modifiers(slots),
    resultEffects(slots),
    granted,
  )
  const setAside = setAsideOf(character, slots, checked)
  return { level: 0, ancestry: ancestry?.id ?? null, steps, slots, openDecisions, summary, setAside }
}

const isOptional = (slot: SlotView) => 'optional' in slot && slot.optional === true

/**
 * A vaga conta como decisão aberta (FR-DEC-011): obrigatória, sem decisão e com alguma opção disponível (FEAT-032 D6). É a
 * regra única dos contadores, de `openDecisions`, do status da etapa e das pendências da tela; a validade nunca a lê.
 */
export const countsAsOpen = (slot: SlotView): boolean =>
  !slot.decided && !isOptional(slot) && !(slot.kind === 'choose-entity' && slot.unavailable === true)

/** Toda vaga de idioma diz o que dá em `abilities` (FEAT-032 §3.2). */
type LanguageSlot = Extract<SlotView, { kind: 'choose-entity' }> & { of: 'language'; abilities: Ability[] }
const isLanguageSlot = (slot: SlotView): slot is LanguageSlot => slot.kind === 'choose-entity' && slot.of === 'language'

/** A vaga `key` é a vaga `slot` ou descende dela. */
const within = (key: string, slot: string) => key === slot || key.startsWith(`${slot}=`)

/**
 * O que o personagem já tem, numa segunda passada depois da árvore (FEAT-032 §3.2; FR-DEC-013, 011). Em cada vaga conta o
 * que veio por outra origem, sem a própria vaga nem as descendentes dela: nas de idioma, `owned`, `ineligible` e
 * `unavailable`; nas tabelas de nomes, também nas ligadas em `grants`, `owned`; nas trocas, `unavailable`. Só exibição e
 * contagem: a validade não olha nenhuma das marcas (D6; FEAT-012 D9).
 */
function withPossessions(rules: Rules, slots: SlotView[], languages: HeldLanguage[]): SlotView[] {
  const professions = professionsHeld(slots)
  return slots.map((slot): SlotView => {
    if (isLanguageSlot(slot)) {
      const read = slot.named === undefined ? undefined : { language: String(slot.value), name: slot.named }
      const options = languageOptions(rules, languages, slot.abilities, slot.key, read)
      return { ...slot, options, ...(!slot.decided && options.every(isBlocked) && { unavailable: true as const }) }
    }
    if (slot.kind !== 'table') return slot
    const table = withOwnedEntries(slot.table, (id, entry) =>
      professions.some((held) => held.table === id && held.entry === entry && !within(held.slot, slot.key)),
    )
    // Trocar substitui o resultado da vaga, então o que ele dá não conta contra a troca.
    const trade = table.trade?.map((option) =>
      languageOptions(rules, languages, option.abilities, slot.key).every(isBlocked) ? { ...option, unavailable: true as const } : option,
    )
    return { ...slot, table: { ...table, ...(trade && { trade }) } }
  })
}

const isBlocked = (option: EntityOption) => option.owned === true || option.ineligible !== undefined

/** Um idioma que o personagem tem por uma origem; `joinLanguages` junta os iguais. */
type HeldLanguage = Gains['languages'][number]

/** Os idiomas da ancestralidade e depois os das vagas, cada um com o que dá e a origem (FR-STEP-020; FEAT-012 D8). */
function languagesHeld(rules: Rules, ancestry: AncestryItem | null, granted: Gains): HeldLanguage[] {
  if (!ancestry) return granted.languages
  const origin: GainOrigin = { kind: 'ancestry', id: ancestry.id, name: ancestry.name }
  const nameOf = nameIn(rules)
  return [...Object.entries(ancestry.languages ?? {}).map(([id, abilities]) => ({ id, name: nameOf(id), abilities, origin })), ...granted.languages]
}

/**
 * As opções de uma vaga de idioma (ou de uma troca da vaga `except`) que dá `abilities`, com as marcas. Contam os idiomas
 * tidos fora de `except`:
 * - `owned`, com todas as `abilities` da vaga já tidas no idioma; ao falar, nunca num `typed` (FEAT-012 D3);
 * - sem `speak` (a leitura), `ineligible` no que não se fala, e, depois dos idiomas com nome, um por `typed` falado e
 *   nomeado, pelo nome. O já lido (`read`) que não se fala mais vai para o fim, com o nome gravado (D5).
 */
function languageOptions(rules: Rules, languages: HeldLanguage[], abilities: Ability[], except: string, read?: NamedLanguage): EntityOption[] {
  const held = joinLanguages(languages.filter(({ origin }) => origin.kind === 'ancestry' || !within(origin.slot, except)))
  const speaks = abilities.includes('speak')
  const marked = (option: EntityOption, line: GainedLanguage | undefined): EntityOption => ({
    ...option,
    ...(line && !(speaks && option.typed) && abilities.every((ability) => line.abilities.includes(ability)) && { owned: true as const }),
    ...(!speaks && !line?.abilities.includes('speak') && { ineligible: 'not-spoken' as const }),
  })
  const items = languageItems(rules)
  const options = items
    .filter((item) => speaks || !item.typed)
    .map((item) => marked(languageOption(item), item.typed ? undefined : held.find((line) => line.id === item.id)))
  if (speaks) return options

  const readKey = read && languageKey({ id: read.language, name: read.name, typed: true })
  const isRead = (line: GainedLanguage) => languageKey(line) === readKey
  const typed = held.filter((line) => line.typed && line.abilities.includes('speak'))
  const byName = (language: string, name: string, line: GainedLanguage | undefined) =>
    items.filter((item) => item.id === language).map((item) => marked({ ...languageOption(item), name, named: { language, name } }, line))
  return [
    ...options,
    ...typed.flatMap((line) => byName(line.id, read && isRead(line) ? read.name : line.name, line)),
    ...(read && !typed.some(isRead) ? byName(read.language, read.name, held.find(isRead)) : []),
  ]
}

/** As profissões tidas, nomeadas ou não, e a vaga `table` que deu cada uma: a entrada de uma tabela de nomes, ou a concessão. */
function professionsHeld(slots: SlotView[]): { table: string; entry: EntryKey; slot: string }[] {
  return slots.flatMap((slot) => {
    const entry = slot.kind === 'table' ? currentEntry(slot) : undefined
    if (slot.kind !== 'table' || !entry) return []
    const granted = entry.grants.flatMap((grant) => (grant.kind === 'profession' ? [{ table: grant.table.id, entry: grant.entry, slot: slot.key }] : []))
    return slot.table.names ? [{ table: slot.table.id, entry: entry.key, slot: slot.key }, ...granted] : granted
  })
}

/** A tabela com `owned` nas entradas de nomes já tidas, salvo as que pedem uma especialidade (D4), também nas ligadas. */
function withOwnedEntries(table: TableView, isHeld: (table: string, entry: EntryKey) => boolean): TableView {
  const entries = table.entries.map((entry): EntryView => {
    const owned = table.names && !entry.repeatable && isHeld(table.id, entry.key)
    const links = entry.grants.some((grant) => grant.kind === 'table')
    if (!owned && !links) return entry
    const grants = entry.grants.map((grant) => (grant.kind === 'table' ? { ...grant, table: withOwnedEntries(grant.table, isHeld) } : grant))
    return { ...entry, ...(owned && { owned: true as const }), grants }
  })
  return { ...table, entries }
}

/** O que a avaliação dá ao resumo além da ancestralidade (FEAT-012 §3.2): idiomas e profissões de resultado. */
interface Gains {
  languages: { id: string; name: string; typed?: true; abilities: Ability[]; origin: GainOrigin }[]
  professions: GainedProfession[]
}

type TableSlot = Extract<SlotView, { kind: 'table' }>
type NameSlot = Extract<SlotView, { kind: 'name' }>

/** A entrada vigente de uma vaga `table` decidida; a escrita e a troca não têm entrada (FEAT-010 D6; FEAT-032 D12). */
function currentEntry({ result, table }: TableSlot): EntryView | undefined {
  return result && 'entry' in result ? table.entries.find((candidate) => candidate.key === result.entry) : undefined
}

/** A origem de um resultado: a vaga `table` e a entrada vigente (FEAT-009 §3.3). */
const resultOrigin = (slot: TableSlot, entry: EntryKey): ResultOrigin => ({
  kind: 'table',
  key: slot.key,
  stepId: slot.stepId,
  table: { id: slot.table.id, name: slot.table.name },
  entry,
})

/** A origem do idioma de uma vaga: o resultado que a concedeu, ou a troca da vaga mãe (FEAT-032 §3.2). */
function originOfLanguage(slot: LanguageSlot, parent: SlotView | undefined): GainOrigin | undefined {
  if (parent?.kind !== 'table') return undefined
  if (slot.from) return { ...resultOrigin(parent, slot.from.entry), slot: slot.key }
  return { kind: 'trade', key: parent.key, stepId: parent.stepId, label: parent.label ?? parent.table.name, slot: slot.key }
}

/**
 * Idiomas e profissões concedidos pelas vagas vivas, na ordem das vagas (D8, D10): um idioma por vaga de idioma ativa, com
 * as `abilities` dela (o `typed` só com nome: o da vaga `name` ou, na leitura, o gravado); uma profissão por entrada
 * vigente de uma tabela de nomes do campo `professions` e uma por concessão `profession`, só com nome, digitado ou do
 * pacote (FEAT-032 §3.2).
 */
function gains(slots: SlotView[]): Gains {
  const byKey = new Map(slots.map((slot) => [slot.key, slot]))
  const languages: Gains['languages'] = []
  const professions: GainedProfession[] = []
  const nameAt = (key: string): NameSlot | undefined => {
    const slot = byKey.get(key)
    return slot?.kind === 'name' ? slot : undefined
  }
  const addProfession = (table: NamedRef, entry: EntryKey, key: string, origin: ResultOrigin) => {
    const { value, printed, approved } = nameAt(key) ?? {}
    const name = value ?? printed
    // Sem nome nenhum, a vaga do nome é a pendência (FR-DEC-009).
    if (name === undefined) return
    const replaced = value !== undefined && printed !== undefined && { printed }
    professions.push({ table, entry, name, ...replaced, ...(approved && { approved }), origin })
  }
  for (const slot of slots) {
    if (slot.kind === 'table') {
      const entry = currentEntry(slot)
      if (!entry) continue
      const origin = resultOrigin(slot, entry.key)
      const child = (grant: string) => childKey(slot.key, entry.key, grant)
      if (slot.table.names && slot.table.field === 'professions') addProfession(origin.table, entry.key, child('name'), origin)
      for (const grant of entry.grants) {
        if (grant.kind === 'profession') addProfession(grant.table, grant.entry, child(grant.id), origin)
      }
      continue
    }
    if (!isLanguageSlot(slot) || !slot.decided) continue
    const id = String(slot.value)
    const option = slot.options.find((candidate) => candidate.id === id)
    const origin = originOfLanguage(slot, byKey.get(parentKey(slot.key) ?? ''))
    if (!origin) continue
    const typed = slot.named ?? (option?.typed && nameAt(childKey(slot.key, id, 'name'))?.value)
    if (typed) languages.push({ id, name: typed, typed: true, abilities: slot.abilities, origin })
    else if (option && !option.typed) languages.push({ id, name: option.name, abilities: slot.abilities, origin })
  }
  return { languages, professions }
}

/** O mesmo idioma (D14): pelo `id`, e, no `typed`, também pelo nome aparado sem diferença de maiúsculas. */
const languageKey = ({ id, name, typed }: { id: string; name: string; typed?: true }) => (typed ? `${id}\n${name.trim().toLowerCase()}` : id)

/**
 * Idiomas ganhos, juntos (D14): pelo `id`, e, no `typed`, pelo `id` e pelo nome aparado sem diferença de maiúsculas.
 * `abilities` é a união, na ordem fala, leitura, escrita; `origins` guarda cada origem com as suas.
 */
function joinLanguages(gained: HeldLanguage[]): GainedLanguage[] {
  const ORDER: Ability[] = ['speak', 'read', 'write']
  const lines = new Map<string, GainedLanguage>()
  for (const { id, name, typed, abilities, origin } of gained) {
    const key = languageKey({ id, name, typed })
    const line = lines.get(key) ?? { id, name, ...(typed && { typed }), abilities: [], origins: [] }
    line.origins.push({ abilities, origin })
    line.abilities = ORDER.filter((ability) => line.abilities.includes(ability) || abilities.includes(ability))
    lines.set(key, line)
  }
  return [...lines.values()]
}

/** Efeitos do estágio `modifier`, com a origem, coletados das vagas vivas decididas (ADR-004 §2; FEAT-008 D1). */
function modifiers(slots: SlotView[]): Map<string, ModifierStage[]> {
  const byAttribute = new Map<string, ModifierStage[]>()
  const add = (id: string, stage: ModifierStage) => byAttribute.set(id, [...(byAttribute.get(id) ?? []), stage])
  for (const slot of slots) {
    if (slot.kind !== 'attribute-shift' || !slot.value) continue
    const origin = { kind: 'slot' as const, key: slot.key, stepId: slot.stepId, slotKind: slot.kind }
    add(slot.value.decrease, { stage: 'modifier', value: -slot.amount, origin })
    add(slot.value.increase, { stage: 'modifier', value: slot.amount, origin })
  }
  return byAttribute
}

/** Valor de uma decisão `chosen`; os outros modos não têm `value` (FEAT-009 §4). */
const chosenValue = (decision: Decision): DecisionValue | undefined => (decision.mode === 'chosen' ? decision.value : undefined)

/** Os campos da vaga decidida pela ativa: `decided`, `value` e `candidate` (FEAT-011 §3.1). */
function decidedBy<T, R extends object>(
  active: { index: number; value: T } | undefined,
  fields: (picked: T) => R,
): ({ decided: true; candidate: number } & R) | { decided: false } {
  return active ? { decided: true, ...fields(active.value), candidate: active.index } : { decided: false }
}
const asValue = <T>(picked: T) => ({ value: picked })

/**
 * Efeitos das entradas vigentes das vagas `table` decididas, em ordem de vagas, por alvo (FR-CALC-010, 011). Um efeito
 * com dado vale o total gravado da vaga `roll-effect`, ou fica pendente nela.
 */
function resultEffects(slots: SlotView[]): Map<string, ResultEffect[]> {
  const byTarget = new Map<string, ResultEffect[]>()
  const add = (id: string, effect: ResultEffect) => byTarget.set(id, [...(byTarget.get(id) ?? []), effect])
  for (const slot of slots) {
    if (slot.kind !== 'table') continue
    // A escrita não aplica efeito de entrada (FEAT-010 D6), nem a troca (FEAT-032 D12).
    const entry = currentEntry(slot)
    if (!entry) continue
    const origin: ResultOrigin = {
      kind: 'table',
      key: slot.key,
      stepId: slot.stepId,
      table: { id: slot.table.id, name: slot.table.name },
      entry: entry.key,
    }
    for (const effect of entry.effects) {
      if (!('dice' in effect)) {
        add(effect.target.id, { op: effect.op, amount: effect.amount, origin })
        continue
      }
      const child = slots.find((candidate) => candidate.key === effect.slot)
      const total = child?.kind === 'roll-effect' && child.result ? child.result.total : null
      add(effect.target.id, { op: 'add', amount: total, ...(total === null && { pendingOn: effect.slot }), origin })
    }
  }
  return byTarget
}

/**
 * Estágios `define` e depois `sum` sobre um total (P11b; D8): cada `set` vira a diferença para o total anterior, e o
 * último vale; cada `add` é uma parcela. Um `add` pendente deixa o total pendente.
 */
function applyResults(start: number, effects: readonly ResultEffect[]): { stages: ResultStage[]; value: Value; pendingOn?: string } {
  let value: Value = start
  let pendingOn: string | undefined
  const stages: ResultStage[] = []
  for (const effect of effects) {
    if (effect.op !== 'set' || effect.amount === null) continue
    stages.push({ stage: 'define', value: effect.amount - value!, set: effect.amount, origin: effect.origin })
    value = effect.amount
  }
  for (const effect of effects) {
    if (effect.op !== 'add') continue
    stages.push({ stage: 'sum', value: effect.amount, origin: effect.origin })
    if (effect.amount === null) pendingOn ??= effect.pendingOn
    value = value === null || effect.amount === null ? null : value + effect.amount
  }
  return { stages, value, ...(pendingOn && { pendingOn }) }
}

/**
 * Raízes: as vagas de cada etapa. Uma escolha em `choose-entity` abre as concessões da entidade como filhas; a raiz `table`
 * (FEAT-032 §3.2), para toda ancestralidade, abre as do resultado dela. Cada vaga vale pela ativa, o primeiro candidato
 * válido (ADR-004 §3); sem ativa, fica aberta.
 */
function slotTree(rules: Rules, character: CharacterDocument, checked: Checked): SlotView[] {
  const slots: SlotView[] = []
  for (const step of rules.steps) {
    for (const [key, def] of Object.entries(step.slots ?? {})) {
      if (def.kind === 'attribute-shift') {
        slots.push(shiftSlot(rules, key, step.id, def, character, checked))
        continue
      }
      if (def.kind === 'table') {
        const table = rules.items.get(def.table)
        if (!table || !isKind(table, 'table')) continue
        const base = { key, stepId: step.id, source: null, grant: key, label: def.name }
        slots.push(...tableSlots(rules, base, tableView(rules, table, key, def.trade), character, checked))
        continue
      }
      const options = rules.ancestries.map((ancestry) => ({
        id: ancestry.id,
        name: ancestry.name,
        provenance: ancestry.provenance,
        mechanics: mechanics(rules, ancestry).map((line) => line.text),
      }))
      // Decisão sem opção viva (id que sumiu) não passa: a vaga fica em aberto.
      const active = activeOf(character, key, checked, (decision) => {
        const value = chosenValue(decision)
        return typeof value === 'string' && options.some((option) => option.id === value) ? value : undefined
      })
      slots.push({ key, stepId: step.id, source: null, ...decidedBy(active, asValue), ...def, options })
      if (!active) continue

      const entity = rules.items.get(active.value)
      if (!entity || !isKind(entity, 'ancestry')) continue
      slots.push(...grantedSlots(rules, key, entity, character, checked))
    }
  }
  return slots
}

/** Decisão válida: dois atributos vigentes e diferentes. Sem candidato válido, a vaga fica sem decisão. */
function shiftSlot(
  rules: Rules,
  key: string,
  stepId: string,
  def: Extract<SlotDef, { kind: 'attribute-shift' }>,
  character: CharacterDocument,
  checked: Checked,
): SlotView {
  const options = rules.attributes.map((attribute) => ({ id: attribute.id, name: attribute.name }))
  const isAttribute = (id: string) => options.some((option) => option.id === id)
  const active = activeOf(character, key, checked, (decision) => {
    const value = chosenValue(decision)
    return typeof value === 'object' &&
      'decrease' in value &&
      value.decrease !== value.increase &&
      isAttribute(value.decrease) &&
      isAttribute(value.increase)
      ? value
      : undefined
  })
  return { key, stepId, source: null, ...decidedBy(active, asValue), ...def, options }
}

function grantedSlots(rules: Rules, parent: string, entity: AncestryItem, character: CharacterDocument, checked: Checked): SlotView[] {
  return Object.entries(entity.grants ?? {}).flatMap(([grant, def]): SlotView[] => {
    const key = childKey(parent, entity.id, grant)
    if (def.kind === 'table') {
      const table = rules.items.get(def.table)
      if (!table || !isKind(table, 'table')) return []
      const source = { id: entity.id, name: entity.name }
      return tableSlots(rules, { key, stepId: def.step, source, grant }, tableView(rules, table, key), character, checked)
    }
    // `attribute-increase` e `language-or-profession` não têm resolvedor até a FEAT-016 (D9).
    const active = activeOf(character, key, checked, (decision) => {
      const value = chosenValue(decision)
      return def.kind === 'choose-value' && typeof value === 'number' && def.options.includes(value) ? value : undefined
    })
    return [{ key, stepId: def.step, source: { id: entity.id, name: entity.name }, ...decidedBy(active, asValue), grant, ...def }]
  })
}

type TradeDef = Extract<SlotDef, { kind: 'table' }>['trade']

const MODES: Record<TableRegime, TableMode[]> = {
  choice: ['roll', 'choose'],
  'roll-or-choose': ['roll', 'choose', 'write'],
  roll: ['roll', 'choose', 'enter'],
}

const span = (dice: Dice, modifier = 0): [number, number] => [dice.count + modifier, dice.count * dice.sides + modifier]

/**
 * A tabela como a vaga a mostra (FEAT-009 §3.3), com as chaves das vagas filhas sob a vaga `key`. Uma concessão `table`
 * traz a tabela ligada inteira, com as chaves sob a vaga dela (FEAT-032 §3.2); as ligações não têm ciclo (§3.1).
 */
function tableView(rules: Rules, table: Resolved<TableItem>, key: string, trade?: TradeDef): TableView {
  const nameOf = nameIn(rules)
  const named = (id: string) => ({ id, name: nameOf(id) })
  const entries = Object.entries(table.entries)
    .map(([entryKey, entry]): EntryView => {
      const [start, end = start] = entryKey.split('-').map(Number)
      const effects = Object.entries(entry.effects ?? {}).map(([id, effect]): EffectView => {
        const target = named(effect.target)
        if ('set' in effect) return { id, target, op: 'set', amount: effect.set }
        if (typeof effect.add === 'number') return { id, target, op: 'add', amount: effect.add }
        return { id, target, op: 'add', dice: effect.add.dice, slot: childKey(key, entryKey, id) }
      })
      const grants = Object.entries(entry.grants ?? {}).flatMap(([id, grant]): EntryGrantView[] => {
        const slot = childKey(key, entryKey, id)
        if (grant.kind === 'language') {
          return [{ id, kind: 'language', slot, abilities: grant.abilities ?? ['speak'], ...(grant.optional && { optional: true }) }]
        }
        const target = rules.items.get(grant.table)
        if (grant.kind === 'table') return target && isKind(target, 'table') ? [{ id, kind: 'table', slot, table: tableView(rules, target, slot) }] : []
        const pointed = target && isKind(target, 'table') ? target.entries[grant.entry] : undefined
        return [{ id, kind: 'profession', table: named(grant.table), entry: grant.entry, name: pointed?.name ?? grant.entry }]
      })
      return {
        key: entryKey,
        range: [start, end],
        provenance: { ...table.provenance, page: entry.page ?? table.page },
        ...(entry.entity !== undefined && { entity: named(entry.entity) }),
        ...(entry.name !== undefined && { name: entry.name }),
        ...(entry.repeatable && { repeatable: true as const }),
        effects,
        grants,
      }
    })
    .sort((a, b) => a.range[0] - b.range[0])
  return {
    id: table.id,
    name: table.name,
    provenance: table.provenance,
    dice: table.dice,
    range: span(table.dice, table.dice.modifier),
    enterRange: span(table.dice),
    regime: table.regime,
    ...(table.field !== undefined && { field: table.field }),
    ...(table.names && { names: true as const }),
    modes: trade ? [...MODES[table.regime], 'trade'] : MODES[table.regime],
    ...(trade && { trade: Object.entries(trade).map(([id, { abilities }]) => ({ id, abilities, slot: childKey(key, id, TRADE_GRANT) })) }),
    entries,
  }
}

/**
 * Validade na leitura (D3): a decisão vale se (a) `book` é o livro da versão vigente da tabela e (b) a entrada gravada
 * existe nela. Senão é ignorada, mas continua no documento (suspensa, D40), e volta a valer com (a) e (b). A escrita,
 * que não tem entrada, vale só por (a) (FEAT-010 D2; ADR-004 §1). A troca vale se o id existe em `trade` da vaga, sem
 * livro: a regra é da etapa, não da tabela (FEAT-032 §3.2).
 */
function tableResult(decision: Decision | undefined, table: TableView): TableResult | undefined {
  if (!decision) return undefined
  const value = chosenValue(decision)
  if (typeof value === 'object') {
    return 'trade' in value && table.trade?.some((option) => option.id === value.trade) ? { mode: 'traded', trade: value.trade } : undefined
  }
  if (decision.book !== table.provenance.book) return undefined
  if (decision.mode === 'written') return { mode: 'written', text: decision.text }
  const entry = decision.mode === 'chosen' ? decision.value : decision.entry
  if (typeof entry !== 'string' || !table.entries.some((candidate) => candidate.key === entry)) return undefined
  switch (decision.mode) {
    case 'chosen':
      return { mode: 'chosen', entry }
    case 'rolled':
      return { mode: 'rolled', entry, faces: decision.dice, modifier: decision.modifier, total: decision.total, rolls: decision.rolls ?? 1 }
    case 'entered':
      return { mode: 'entered', entry, sum: decision.sum, modifier: decision.modifier, total: decision.total }
  }
}

/** A vaga `roll-effect` vale com os valores gravados enquanto existir (D7). */
function diceResult(decision: Decision | undefined): DiceResult | undefined {
  if (decision?.mode === 'rolled') return { mode: 'rolled', faces: decision.dice, modifier: decision.modifier, total: decision.total }
  if (decision?.mode === 'entered') return { mode: 'entered', sum: decision.sum, modifier: decision.modifier, total: decision.total }
  return undefined
}

/** O nome da concessão na chave da vaga de idioma de uma troca: `profession-1=speak/language` (FEAT-032 §3.2). */
const TRADE_GRANT = 'language'

/**
 * A vaga `table` e, com uma ativa, as filhas dela, na mesma etapa e com a tabela por `source`. As da entrada vigente: uma
 * `roll-effect` por efeito com dado; numa tabela de nomes, a do nome da profissão; e uma por concessão, na ordem delas
 * (FEAT-012 D5; FEAT-032 §3.2): a de idioma, a do nome da profissão dada, ou a da tabela ligada, com as filhas dela. A
 * troca abre só a de idioma. A escrita não abre nenhuma (FEAT-010 D6).
 */
function tableSlots(
  rules: Rules,
  base: { key: string; stepId: string; source: SlotSource | null; grant: string; label?: string },
  view: TableView,
  character: CharacterDocument,
  checked: Checked,
): SlotView[] {
  const active = activeOf(character, base.key, checked, (decision) => tableResult(decision, view))
  const result = active?.value
  const slot: TableSlot = {
    ...base,
    kind: 'table',
    table: view,
    ...decidedBy(active, (picked) => ({ ...('entry' in picked && { value: picked.entry }), result: picked })),
  }
  const source = { id: view.id, name: view.name }
  const child = { stepId: base.stepId, source, ...(base.label !== undefined && { label: base.label }) }
  if (result?.mode === 'traded') {
    const trade = view.trade?.find((option) => option.id === result.trade)
    if (!trade) return [slot]
    return [slot, ...languageSlots(rules, { key: trade.slot, ...child, grant: TRADE_GRANT, abilities: trade.abilities }, character, checked)]
  }
  const entry = currentEntry(slot)
  if (!entry) return [slot]
  const from: ResultRef = { table: source, entry: entry.key }
  const effects = entry.effects.flatMap((effect): SlotView[] => {
    if (!('dice' in effect)) return []
    const decided = activeOf(character, effect.slot, checked, diceResult)
    return [
      {
        key: effect.slot,
        ...child,
        kind: 'roll-effect',
        dice: effect.dice,
        enterRange: span(effect.dice),
        target: effect.target,
        ...decidedBy(decided, (picked) => ({ result: picked })),
      },
    ]
  })
  // O nome de uma profissão (D2, D3): obrigatório sem nome no pacote; com ele, opcional, e sem decisão vale o do pacote.
  const professionName = (grant: string, entity: NamedRef, printed: string | undefined): NameSlot => {
    const key = childKey(base.key, entry.key, grant)
    const named = activeOf(character, key, checked, writtenName)
    const optional = printed !== undefined && { optional: true as const, printed }
    return { key, ...child, kind: 'name', of: 'profession', grant, entity, from, ...optional, ...decidedBy(named, (picked) => picked) }
  }
  const own = view.names ? [professionName('name', source, entry.name)] : []
  const granted = entry.grants.flatMap((grant): SlotView[] => {
    switch (grant.kind) {
      case 'language': {
        const given = { abilities: grant.abilities, ...(grant.optional && { optional: grant.optional }) }
        return languageSlots(rules, { key: grant.slot, ...child, grant: grant.id, from, ...given }, character, checked)
      }
      case 'profession':
        return [professionName(grant.id, grant.table, grant.name)]
      case 'table':
        return tableSlots(rules, { key: grant.slot, ...child, grant: grant.id }, grant.table, character, checked)
    }
  })
  return [slot, ...effects, ...own, ...granted]
}

/** O nome digitado de uma vaga `name`, com a marca do mestre (FEAT-012 D7; FEAT-032 D2). */
const writtenName = (decision: Decision): { value: string; approved?: true } | undefined =>
  decision.mode === 'written' ? { value: decision.text, ...(decision.approved && { approved: true }) } : undefined

/** Os itens `language:` vigentes, na ordem do pacote. */
const languageItems = (rules: Rules) => [...rules.items.values()].filter((item): item is Resolved<LanguageItem> => isKind(item, 'language'))

const languageOption = (item: Resolved<LanguageItem>): EntityOption => ({
  id: item.id,
  name: item.name,
  provenance: item.provenance,
  mechanics: [],
  ...(item.typed && { typed: true }),
})

const isNamedLanguage = (value: DecisionValue | undefined): value is NamedLanguage => typeof value === 'object' && 'language' in value

/**
 * A vaga de idioma (FEAT-012 D6; FEAT-032 §3.2): `choose-entity` com os itens `language:` vigentes, na ordem do pacote, e
 * o que ela dá em `abilities`. A decisão vale se o item existe nas regras; falar o idioma não entra na validade (D5).
 * - Com `speak`, todos os idiomas; com um `typed` ativo, a filha `name` (D7), válida com a decisão `written`.
 * - Sem `speak`, a leitura: os idiomas com nome. Um `typed` se lê pelo nome com que foi falado (`NamedLanguage`), e a vaga
 *   não abre a filha `name`.
 * As opções da leitura que dependem do que se fala, e as marcas, vêm da segunda passada (`withPossessions`).
 */
function languageSlots(
  rules: Rules,
  base: { key: string; stepId: string; source: SlotSource; label?: string; grant: string; from?: ResultRef; abilities: Ability[]; optional?: true },
  character: CharacterDocument,
  checked: Checked,
): SlotView[] {
  const items = languageItems(rules)
  const speaks = base.abilities.includes('speak')
  const options = items.filter((item) => speaks || !item.typed).map(languageOption)
  const active = activeOf(character, base.key, checked, (decision): { value: string; named?: string } | undefined => {
    const value = chosenValue(decision)
    if (typeof value === 'string') return options.some((option) => option.id === value) ? { value } : undefined
    if (speaks || !isNamedLanguage(value)) return undefined
    return items.some((item) => item.typed && item.id === value.language) ? { value: value.language, named: value.name } : undefined
  })
  const slot: SlotView = { ...base, kind: 'choose-entity', of: 'language', options, ...decidedBy(active, (picked) => picked) }
  const language = active && options.find((option) => option.id === active.value.value)
  if (!language?.typed) return [slot]
  const key = childKey(base.key, language.id, 'name')
  const named = activeOf(character, key, checked, writtenName)
  const entity = { id: language.id, name: language.name }
  const { stepId, label, from } = base
  const name: SlotView = {
    key,
    stepId,
    source: entity,
    ...(label !== undefined && { label }),
    kind: 'name',
    of: 'language',
    grant: 'name',
    entity,
    ...(from && { from }),
    ...decidedBy(named, ({ value }) => ({ value })),
  }
  return [slot, name]
}

/**
 * As vagas do "Roll all undecided" de uma etapa (FEAT-010 D7, D9; FR-DEC-023), na ordem das vagas: as `table` vivas sem
 * ativa, novas ou reabertas, de qualquer regime. A `roll-effect` não entra. A FEAT-024 acrescenta o filtro das tabelas
 * aguardando (FR-DEC-014).
 */
export function rollAllKeys(view: CharacterView, stepId: string): string[] {
  return view.slots.filter((slot) => slot.kind === 'table' && slot.stepId === stepId && !slot.decided).map((slot) => slot.key)
}

type GrantValue = (grant: string) => { key?: string; value: Value }

const nameIn = (rules: Rules) => (id: string) => {
  const item = rules.items.get(id)
  return item && 'name' in item ? item.name : id
}

/**
 * Atributos, características e ganhos de uma ancestralidade (ou de nenhuma), com as concessões decididas e os efeitos
 * do estágio `modifier`. Os atributos vêm primeiro, e toda referência lê o total (FR-CALC-009).
 */
function summarize(
  rules: Rules,
  ancestry: AncestryItem | null,
  grantValue: GrantValue,
  attributeModifiers: ReadonlyMap<string, ModifierStage[]> = new Map(),
  results: ReadonlyMap<string, ResultEffect[]> = new Map(),
  granted: Gains = { languages: [], professions: [] },
): Summary {
  const nameOf = nameIn(rules)
  const origin = ancestry && { kind: 'ancestry' as const, id: ancestry.id, name: ancestry.name }

  const attributes = rules.attributes.map((attribute): AttributeSummary => {
    const base = ancestry?.attributes[attribute.id] ?? null
    // Pendente propaga: sem base, nada se soma.
    if (!origin || base === null) return { id: attribute.id, name: attribute.name, score: null, modifier: null, composition: [] }
    // base → modifier → define → sum (P11b; FEAT-009 §3.3).
    const modifierStages = attributeModifiers.get(attribute.id) ?? []
    const modified = modifierStages.reduce((total, stage) => total + stage.value, base)
    const applied = applyResults(modified, results.get(attribute.id) ?? [])
    const composition: Stage[] = [{ stage: 'base', value: base, origin }, ...modifierStages, ...applied.stages]
    const score = applied.value
    // O modificador lê o score total, depois do ajuste e dos efeitos (FEAT-008 §3.3, AC-2).
    const modifier =
      score === null ? null : evaluateFormula(attribute.modifier, (ref) => (ref === 'self' ? score : null)).value
    return { id: attribute.id, name: attribute.name, score, modifier, ...(applied.pendingOn && { pendingOn: applied.pendingOn }), composition }
  })
  const scores = new Map(attributes.map((attribute) => [attribute.id, attribute.score]))
  const attributePending = new Map(attributes.flatMap((attribute) => (attribute.pendingOn ? [[attribute.id, attribute.pendingOn] as const] : [])))

  // A fórmula da ancestralidade substitui a padrão do item (D5).
  const formulas = new Map<string, Formula>()
  for (const characteristic of rules.characteristics) {
    const formula = ancestry?.characteristics?.[characteristic.id] ?? characteristic.formula
    if (formula !== undefined) formulas.set(characteristic.id, formula)
  }
  // Estágios depois da fórmula, na ordem fixa (P11b): `define` e `sum` (FEAT-009), depois `limit`. `manual`
  // (FEAT-019) entra aqui. Um limite pendente não corta.
  const limitsOf = new Map(rules.characteristics.flatMap((c) => (c.limits ? [[c.id, c.limits] as const] : [])))
  const bases = new Map<string, Value>()
  const applied = new Map<string, ResultStage[]>()
  const cuts = new Map<string, LimitStage[]>()
  const finish: Finish = (id, evaluated, evaluateLimit) => {
    bases.set(id, evaluated.value)
    if (evaluated.value === null) return evaluated
    const effects = applyResults(evaluated.value, results.get(id) ?? [])
    if (effects.stages.length) applied.set(id, effects.stages)
    if (effects.value === null) return { value: null, pendingOn: effects.pendingOn }
    const limits = limitsOf.get(id)
    if (!limits) return { value: effects.value }
    let value = effects.value
    const stages: LimitStage[] = []
    for (const bound of ['max', 'min'] as const) {
      const formula = limits[bound]
      const limit = formula === undefined ? null : evaluateLimit(formula).value
      if (formula === undefined || limit === null) continue
      const limited = bound === 'max' ? Math.min(value, limit) : Math.max(value, limit)
      if (limited === value) continue
      stages.push({ stage: 'limit', value: limited - value, bound, limit, formula: formatFormula(rules, formula), origin: { kind: 'default', id } })
      value = limited
    }
    if (stages.length) cuts.set(id, stages)
    return { value }
  }
  const leaf = (ref: string) => (ref.startsWith('grant:') ? grantValue(ref.slice('grant:'.length)).value : (scores.get(ref) ?? null))
  const values = evaluateFormulas(formulas, leaf, nameOf, finish)
  // Valor de um limite para a linha legível, com as mesmas referências (totais).
  const limitValue = (formula: Formula) =>
    evaluateFormula(formula, (ref) => (ref.startsWith('characteristic:') ? (values.get(ref)?.value ?? null) : leaf(ref))).value

  const characteristics = rules.characteristics.map((characteristic): CharacteristicSummary => {
    const formula = formulas.get(characteristic.id)
    const { value = null, pendingOn } = values.get(characteristic.id) ?? {}
    const text = formula === undefined ? '' : formatFormula(rules, formula, ancestry?.id)
    const fromAncestry = origin && ancestry?.characteristics?.[characteristic.id] !== undefined
    // A pendência é uma vaga: a concessão, a `roll-effect` de um efeito, ou a de um atributo referenciado.
    const pendingKey = pendingOn?.startsWith('grant:')
      ? grantValue(pendingOn.slice('grant:'.length)).key
      : pendingOn?.startsWith('attribute:')
        ? attributePending.get(pendingOn)
        : pendingOn?.includes('=')
          ? pendingOn
          : undefined
    const base: Stage = {
      stage: 'base',
      value: bases.get(characteristic.id) ?? null,
      formula: text,
      origin: fromAncestry ? origin : { kind: 'default', id: characteristic.id },
    }
    const composition: Stage[] =
      formula === undefined ? [] : [base, ...(applied.get(characteristic.id) ?? []), ...(cuts.get(characteristic.id) ?? [])]
    const limits = (['max', 'min'] as const).flatMap((bound) => {
      const limit = characteristic.limits?.[bound]
      return limit === undefined ? [] : [{ bound, formula: formatFormula(rules, limit), limit: limitValue(limit) }]
    })
    return {
      id: characteristic.id,
      name: characteristic.name,
      value,
      formula: text,
      ...(pendingKey && { pendingOn: pendingKey }),
      limits,
      composition,
    }
  })

  // Os da ancestralidade, depois os de resultado e de troca, cada um com o que a vaga dá (FR-STEP-020; D8; FEAT-032 §3.2).
  const languages = joinLanguages(languagesHeld(rules, ancestry, granted))
  const talents = (ancestry?.talents ?? []).map((id) => ({ id, name: nameOf(id), page: rules.items.get(id)?.provenance.page ?? 0 }))
  return { attributes, characteristics, gained: { languages, professions: granted.professions, talents } }
}

export interface ValueChange {
  id: string
  name: string
  from: Value
  to: Value
}

export interface StepChange {
  id: string
  name: string
  from: StepStatus
  to: StepStatus
}

export interface Changes {
  attributes: ValueChange[]
  characteristics: ValueChange[]
  steps: StepChange[]
}

/** O que muda com uma decisão, sem gravar nada (FR-FLOW-014, D7): o `evaluate` do documento hipotético. */
export function preview(
  rules: Rules,
  character: CharacterDocument,
  key: string,
  value: DecisionValue,
): { view: CharacterView; changes: Changes } {
  const before = evaluate(rules, character)
  // Numa vaga `table`, a escolha leva o livro da versão vigente, como a gravaria o comando (D3).
  const slot = before.slots.find((candidate) => candidate.key === key)
  const book = slot?.kind === 'table' ? { book: slot.table.provenance.book } : {}
  const view = evaluate(rules, { ...character, decisions: { ...character.decisions, [key]: { mode: 'chosen', value, ...book } } })
  const diff = <T extends { id: string; name: string }, V>(from: T[], to: T[], pick: (item: T) => V) =>
    to.flatMap((item, index) => {
      const old = pick(from[index])
      const now = pick(item)
      return old === now ? [] : [{ id: item.id, name: item.name, from: old, to: now }]
    })
  const changes: Changes = {
    attributes: diff(before.summary.attributes, view.summary.attributes, (attribute) => attribute.score),
    characteristics: diff(before.summary.characteristics, view.summary.characteristics, (c) => c.value),
    steps: diff(before.steps, view.steps, (step) => step.status),
  }
  return { view, changes }
}

export interface AncestryDetail {
  id: string
  name: string
  page: number
  provenance: Provenance
  attributes: { id: string; name: string; score: Value }[]
  /** Só as que diferem da regra padrão, como na linha de mecânica ("Health = Strength + 4", "Speed 8"). */
  characteristics: { id: string; name: string; text: string; value: Value }[]
  languages: Summary['gained']['languages']
  talents: { id: string; name: string; provenance: Provenance }[]
  /** "Health +6; one spell or Shake it Off". */
  level4: string | null
  /** Concessões pendentes ao escolher (Size, +1, idioma ou profissão), com a etapa em que se resolvem. */
  grants: ({ id: string; stepId: string; stepName: string } & GrantedSlot)[]
}

/** O que a ancestralidade dá, para o detalhe da etapa (FR-STEP-002); sem texto do livro. */
export function ancestryDetail(rules: Rules, ancestryId: string): AncestryDetail {
  const ancestry = rules.ancestries.find((candidate) => candidate.id === ancestryId)
  if (!ancestry) throw new Error(`${ancestryId} is not an active ancestry`)
  const nameOf = nameIn(rules)
  const summary = summarize(rules, ancestry, () => ({ value: null }))
  const lines = mechanics(rules, ancestry)

  const level4 = ancestry.level4
  const level4Parts = [
    Object.entries(level4?.characteristics ?? {})
      .map(([id, amount]) => `${nameOf(id)} ${amount < 0 ? '−' : '+'}${Math.abs(amount)}`)
      .join(', '),
    (level4?.oneOf ?? [])
      .map((option) =>
        'spells' in option ? (option.spells === 1 ? 'one spell' : `${option.spells} spells`) : nameOf(option.talent),
      )
      .join(' or '),
  ].filter(Boolean)

  return {
    id: ancestry.id,
    name: ancestry.name,
    page: ancestry.page,
    provenance: ancestry.provenance,
    attributes: summary.attributes.map(({ id, name, score }) => ({ id, name, score })),
    characteristics: summary.characteristics
      .filter((characteristic) => differsFromDefault(rules, ancestry, characteristic.id))
      .map(({ id, name, value }) => ({ id, name, text: lines.find((line) => line.id === id)!.text, value })),
    languages: summary.gained.languages,
    talents: (ancestry.talents ?? []).map((id) => ({ id, name: nameOf(id), provenance: rules.items.get(id)!.provenance })),
    level4: level4Parts.length ? level4Parts.join('; ') : null,
    grants: Object.entries(ancestry.grants ?? {}).map(([id, grant]) => ({ id, stepId: grant.step, stepName: nameOf(grant.step), ...grant })),
  }
}
