import { useState } from 'react'
import { Check } from 'lucide-react'
import { Button, Checkbox, Radio, RadioGroup } from 'react-aria-components'
import type { CharacterSession, ChooseLink, Snapshot } from '../../app'
import { parentKey, toOpenDecision, type EntryView, type SlotView, type TableResult, type TableView } from '../../engine'
import {
  ALREADY_YOURS,
  chooseFrom,
  DECIDED,
  decisionTitle,
  keepsText,
  LATER,
  MODE_LABEL,
  NAME_TEXT,
  NO_TEXT,
  NOT_DECIDED,
  PROFESSION_TEXT,
  professionNameHelp,
  rangeText,
  resultCalc,
  slotElementId,
  sourceBadge,
  tableDice,
} from './copy'
import { SourceBadge } from './parts'
import { nameFieldId, resultId, useClickMark, useNameEditing, type Actions, type NameRefusal } from './hooks'
import { DiceActions, NameForm, ValueBox } from './TablesStep'

type Ready = Extract<Snapshot, { status: 'ready' }>
type Decisions = Ready['document']['decisions']
type TableSlot = Extract<SlotView, { kind: 'table' }>
type NameSlot = Extract<SlotView, { kind: 'name' }>
/** Os segmentos da vaga raiz (`table.modes`): Roll, Choose e a troca. */
type Mode = 'roll' | 'choose' | 'trade'
/** O formulário do nome de profissão: o texto e a marca do mestre (FEAT-032 D2). */
interface NameDraft {
  text: string
  approved: boolean
}

const SEGMENT_LABEL: Record<Mode, string> = { roll: MODE_LABEL.roll, choose: MODE_LABEL.choose, trade: PROFESSION_TEXT.trade }
const EMPTY_NAME: NameDraft = { text: '', approved: false }
const ids = (key: string) => key.replace(/[^a-z0-9-]/g, '_')

/** A tabela ligada a uma entrada pela concessão `table` (FEAT-032 §3.2), com a chave da vaga que ela abre. */
const linkOf = (entry: EntryView | undefined) => {
  const grant = entry?.grants.find((candidate) => candidate.kind === 'table')
  return grant?.kind === 'table' ? grant : undefined
}

/** O modo de um resultado decidido, como segmento: a escolha é Choose; a rolagem, Roll. */
const modeOf = (result: TableResult): Mode => (result.mode === 'chosen' ? 'choose' : result.mode === 'traded' ? 'trade' : 'roll')

/**
 * O cartão de uma vaga raiz `table` (SCR-WEB-010; ui-design da FEAT-032, Cartão da vaga): a raiz e a tabela da entrada
 * dela, encadeadas pela concessão `table` (D7, D10), com o nome de profissão abaixo. Tudo sai do `kind`, do `source` e das
 * concessões das vagas, nunca do id nem do nome da etapa (ADR-003 §6). A troca (o corpo do segmento e o resultado), as
 * caixas de idioma e o Roll all ficam com a T8.
 */
export function ChainedTableCard({ session, slot, slots, decisions, actions, nameOf }: {
  session: CharacterSession
  slot: TableSlot
  /** As vagas da visão: a filha da entrada vigente e o nome dela. */
  slots: SlotView[]
  /** `decisions` do documento: o `logged` de cada vaga diz quando o snapshot mostra uma decisão nova (FEAT-011). */
  decisions: Decisions
  actions: Actions
  nameOf: (id: string) => string
}) {
  const { table, result } = slot
  const base = slotElementId(slot.key)
  const titleId = `${base}-title`
  const label = decisionTitle(toOpenDecision(slot), nameOf)
  const typeEntry = result && 'entry' in result ? table.entries.find((entry) => entry.key === result.entry) : undefined
  const link = linkOf(typeEntry)
  const child = link ? slots.find((candidate): candidate is TableSlot => candidate.key === link.slot && candidate.kind === 'table') : undefined
  const name = child && slots.find((candidate): candidate is NameSlot => candidate.kind === 'name' && parentKey(candidate.key) === child.key)

  // O dado do título: o da raiz mais o das tabelas ligadas ("d6 + d20"); com ligadas de dados diferentes, só o da raiz.
  const rootDice = tableDice(table.dice)
  const linkedDice = [...new Set(table.entries.flatMap((entry) => (linkOf(entry) ? [tableDice(linkOf(entry)!.table.dice)] : [])))]
  const dice = linkedDice.length === 1 ? `${rootDice} + ${linkedDice[0]}` : rootDice

  // Segmento mostrado, estado local (Cartão da vaga, item 4): Choose sem decisão (o regime `choice`); com decisão, Trade na
  // trocada, senão o modo da entrada (o da filha, ou o da raiz com a filha aberta). Volta ao da decisão quando o snapshot
  // muda esse modo; o Keep não o muda.
  const decisionMode = !result ? undefined : child?.result && result.mode !== 'traded' ? modeOf(child.result) : modeOf(result)
  const [mode, setMode] = useState<Mode>(decisionMode ?? (table.regime === 'choice' ? 'choose' : 'roll'))
  const [shownFor, setShownFor] = useState(decisionMode)
  if (shownFor !== decisionMode) {
    setShownFor(decisionMode)
    if (decisionMode) setMode(decisionMode)
  }

  // O tipo aberto na grade, estado local sem comando (slot-choose, D10): o da decisão, se há; volta a ele quando o snapshot
  // muda o tipo.
  const decidedType = typeEntry?.key
  const [open, setOpen] = useState<string | null>(decidedType ?? null)
  const [typeFor, setTypeFor] = useState(decidedType)
  if (typeFor !== decidedType) {
    setTypeFor(decidedType)
    setOpen(decidedType ?? null)
  }

  // Foco depois de Roll, Reroll, "Use this name" e "Undo name", pela marca do clique (Destinos de foco; C2).
  const { marked, refusal } = useClickMark(decisions)

  async function roll(key: string) {
    const action = actions.next()
    marked(key, action)
    refusal(await session.roll(key), action)
  }

  /** Escolher a entrada: o tipo aberto e ela, numa mudança só, sem marca nem foco programático (slot-choose). */
  async function choose(links: ChooseLink[]) {
    const action = actions.next()
    refusal(await session.choose(links), action)
  }

  /** "Use this name" com a marca (profession-name-open): devolve a recusa a mostrar só sem ação depois do clique (DEF-006). */
  async function writeName(key: string, text: string, approved: boolean): Promise<NameRefusal | null> {
    const action = actions.next()
    marked(key, action)
    const refused = refusal(await session.write(key, text, { approved }), action)
    return refused && (refused.reason === 'empty-text' || refused.reason === 'invalid-value') && actions.isLatest(action) ? refused.reason : null
  }

  /** "Undo name": o foco vai ao campo vazio do nome obrigatório, ou ao bloco do nome do pacote (profession-name-undone, printed-name). */
  async function undoName(nameSlot: NameSlot) {
    const action = actions.next()
    marked(nameSlot.key, action, nameSlot.printed === undefined ? nameFieldId(nameSlot.key) : resultId(nameSlot.key))
    refusal(await session.clear(nameSlot.key), action)
  }

  const childDice = link ? tableDice(link.table.dice) : ''
  const childKey = child?.result && 'entry' in child.result ? child.result.entry : undefined
  const childEntry = child?.table.entries.find((entry) => entry.key === childKey)
  const rolled = (candidate: TableResult | undefined): candidate is Extract<TableResult, { mode: 'rolled' }> => candidate?.mode === 'rolled'

  /** O resultado vigente (Resultado da vaga): a linha do tipo e a da entrada; a caixa de valor só no segmento Roll. */
  const resultBlock = result && typeEntry && link && (
    <div id={resultId(slot.key)} tabIndex={-1} className="roll-card__result">
      <div className="roll-result">
        {mode === 'roll' && rolled(result) && <ValueBox result={result} />}
        <div className="roll-result__column">
          {rolled(result) && <p className="typography-meta roll-result__calc">{resultCalc(rootDice, result)}</p>}
          <p className="roll-result__entry">
            <span className="typography-badge">{rangeText(typeEntry.key)}</span>{' '}
            <span className="typography-title-sm">{link.table.name}</span> <SourceBadge provenance={typeEntry.provenance} />
          </p>
        </div>
      </div>
      {child && (
        <div id={slotElementId(child.key)} tabIndex={-1} className="roll-result">
          {child.result && childEntry ? (
            <>
              {mode === 'roll' && rolled(child.result) && <ValueBox result={child.result} />}
              <div id={resultId(child.key)} tabIndex={-1} className="roll-result__column">
                {rolled(child.result) && <p className="typography-meta roll-result__calc">{resultCalc(childDice, child.result)}</p>}
                <p className="roll-result__entry">
                  <span className="typography-badge">{rangeText(childEntry.key)}</span>
                  {childEntry.name !== undefined && (
                    <>
                      {' '}
                      <span className="typography-title-sm">{childEntry.name}</span>
                    </>
                  )}
                </p>
                <p className="typography-meta roll-result__note">
                  {NO_TEXT}
                  <SourceBadge provenance={childEntry.provenance} />
                </p>
                {/* rolled-already-yours: a entrada que o personagem já tem por outra origem vale (P7), e a tela diz. */}
                {childEntry.owned && <p className="typography-meta roll-result__note">{PROFESSION_TEXT.rolledOwned}</p>}
              </div>
            </>
          ) : (
            // type-entry-open: a tabela do tipo sem decisão, com "Roll {dado}" no segmento Roll.
            <div className="roll-result__column">
              <p className="typography-meta roll-result__note">{NOT_DECIDED}</p>
              {mode === 'roll' && <DiceActions label={`Roll ${childDice}`} dice={childDice} canEnter={false} onRoll={() => roll(child.key)} actions={actions} />}
            </div>
          )}
        </div>
      )}
    </div>
  )

  // A linha de ações do segmento Roll (slot-rolled): "Reroll" só sobre a tabela rolada (FEAT-011).
  const childAction = child?.result && `${rolled(child.result) ? 'Reroll' : 'Roll'} ${childDice}`
  const rollActions = mode === 'roll' && resultBlock && (
    <div className="roll-card__keeps">
      <div className="roll-card__actions">
        <Button className="button-secondary typography-label" onPress={() => roll(slot.key)}>
          {`${rolled(result) ? 'Reroll' : 'Roll'} ${dice}`}
        </Button>
        {child && childAction && (
          <Button className="button-secondary typography-label" onPress={() => roll(child.key)}>
            {childAction}
          </Button>
        )}
      </div>
      {childAction && link && <p className="typography-meta roll-card__keeps-note">{keepsText(childAction, link.table.name)}</p>}
    </div>
  )

  return (
    <section id={base} tabIndex={-1} className="card roll-card" aria-labelledby={titleId}>
      <div className="roll-card__head">
        <div className="roll-card__title">
          <h2 id={titleId} className="typography-title">
            {label}
          </h2>
          <span className="typography-badge roll-card__dice">{dice}</span>
        </div>
        <RadioGroup
          className="segmented-control segmented-control--wrap"
          orientation="horizontal"
          aria-labelledby={titleId}
          value={mode}
          onChange={(value) => {
            actions.next()
            setMode(value as Mode)
          }}
        >
          {table.modes
            .filter((candidate): candidate is Mode => candidate === 'roll' || candidate === 'choose' || candidate === 'trade')
            .map((candidate) => (
              <Radio key={candidate} value={candidate} className="segmented-control__segment typography-label" data-focus-ring>
                {SEGMENT_LABEL[candidate]}
              </Radio>
            ))}
        </RadioGroup>
      </div>
      <p className="typography-meta roll-card__regime">
        {PROFESSION_TEXT.regime} <SourceBadge provenance={table.provenance} />
      </p>
      <div className="roll-card__body">
        {mode === 'choose' && (
          <TypeGrids
            base={base}
            titleId={titleId}
            table={table}
            open={open}
            chosen={decidedType !== undefined && open === decidedType && childEntry ? childEntry.key : null}
            onOpen={(type) => {
              actions.next()
              setOpen(type)
            }}
            onChoose={(type, slotKey, entry) =>
              choose([
                { key: slot.key, value: type },
                { key: slotKey, value: entry },
              ])
            }
          />
        )}
        {mode === 'roll' && !result && (
          <DiceActions label={`Roll ${dice}`} dice={dice} canEnter={false} onRoll={() => roll(slot.key)} actions={actions}>
            <span className="typography-meta roll-result__note">{NOT_DECIDED}</span>
          </DiceActions>
        )}
        {resultBlock || (mode === 'choose' && <p className="typography-meta roll-result__note">{NOT_DECIDED}</p>)}
        {rollActions}
        {name && (
          <ProfessionNameBox
            key={name.key}
            slot={name}
            logged={decisions[name.key]?.logged}
            actions={actions}
            onName={(text, approved) => writeName(name.key, text, approved)}
            onUndo={() => undoName(name)}
          />
        )}
      </div>
    </section>
  )
}

/**
 * As duas grades do segmento Choose (slot-choose): os tipos, que só abrem a tabela ligada (estado da tela), e as entradas
 * do tipo aberto, que decidem os dois níveis numa mudança só. A grade das entradas tem a `key` do tipo aberto, não a da
 * decisão: o `opener` da moldura sobrevive à mudança (applied-profession).
 */
function TypeGrids({ base, titleId, table, open, chosen, onOpen, onChoose }: {
  base: string
  titleId: string
  table: TableView
  open: string | null
  /** A entrada marcada: a da decisão, só quando o tipo aberto é o dela. */
  chosen: string | null
  onOpen: (type: string) => void
  onChoose: (type: string, slot: string, entry: string) => void
}) {
  const typeLabel = `${base}-type`
  const entriesLabel = `${base}-entries`
  const opened = table.entries.find((entry) => entry.key === open)
  const link = linkOf(opened)
  return (
    <>
      <p id={typeLabel} className="typography-meta">
        {PROFESSION_TEXT.chooseType}
      </p>
      <RadioGroup className="range-grid" aria-labelledby={`${titleId} ${typeLabel}`} value={open} onChange={onOpen}>
        {table.entries.map((entry) => (
          <Radio key={entry.key} value={entry.key} className="range-grid__entry" data-focus-ring>
            {entry.key === open && <Check className="icon icon--sm" aria-hidden="true" />}
            <span className="typography-badge">{rangeText(entry.key)}</span> <span className="typography-body">{linkOf(entry)?.table.name}</span>
          </Radio>
        ))}
      </RadioGroup>
      {opened && link && (
        <>
          <p id={entriesLabel} className="typography-meta">
            {chooseFrom(link.table.name)}
          </p>
          <RadioGroup
            key={opened.key}
            className="range-grid"
            aria-labelledby={`${titleId} ${entriesLabel}`}
            value={chosen}
            onChange={(entry) => {
              if (entry !== chosen) onChoose(opened.key, link.slot, entry)
            }}
          >
            {link.table.entries.map((entry) => {
              const id = `${base}-${ids(opened.key)}-${ids(entry.key)}`
              return (
                <Radio
                  key={entry.key}
                  value={entry.key}
                  className="range-grid__entry"
                  data-focus-ring
                  isDisabled={entry.owned}
                  aria-labelledby={`${id}-range ${id}-name`}
                  aria-describedby={entry.owned ? `${id}-owned` : undefined}
                >
                  {entry.key === chosen && <Check className="icon icon--sm" aria-hidden="true" />}
                  <span id={`${id}-range`} className="typography-badge">
                    {rangeText(entry.key)}
                  </span>
                  {entry.name !== undefined ? (
                    <span id={`${id}-name`} className="typography-body">
                      {entry.name}
                    </span>
                  ) : (
                    <span id={`${id}-name`} className="source-badge typography-badge">
                      {sourceBadge(entry.provenance)}
                    </span>
                  )}
                  {entry.owned && (
                    <span className="typography-meta">
                      {' · '}
                      <span id={`${id}-owned`}>{ALREADY_YOURS}</span>
                    </span>
                  )}
                </Radio>
              )
            })}
          </RadioGroup>
        </>
      )}
    </>
  )
}

/**
 * O nome de profissão (profession-name-open a printed-name): o formulário do nome da FEAT-012 (`NameForm`, com o
 * comportamento do `NameBox`) com a marca do mestre. Sem nome no pacote, a vaga é obrigatória: caixa tracejada com o
 * formulário aberto até haver nome. Com nome no pacote (`printed`), opcional: caixa sólida, formulário fechado. Alvo do
 * `?slot=` (FR-FLOW-011).
 */
export function ProfessionNameBox({ slot, logged, actions, onName, onUndo }: {
  slot: NameSlot
  /** O `logged` da decisão da vaga: o formulário do profession-name-again fecha quando ele muda. */
  logged: number | undefined
  actions: Actions
  onName: (text: string, approved: boolean) => Promise<NameRefusal | null>
  onUndo: () => void
}) {
  const base = slotElementId(slot.key)
  const title = decisionTitle(toOpenDecision(slot), (id) => id)
  const { printed } = slot
  const { draft, setDraft, editing, setEditing, closeEditing, changeButton } = useNameEditing<NameDraft>(slot.decided ? logged : undefined, EMPTY_NAME, actions)
  const form = editing ?? (printed === undefined && !slot.decided ? draft : null)
  const update = (next: NameDraft) => (editing !== null ? setEditing(next) : setDraft(next))
  const solid = slot.decided || printed !== undefined

  return (
    <div id={base} tabIndex={-1} className={`subdecision profession-name${solid ? ' subdecision--decided' : ''}`}>
      {form ? (
        <NameForm
          id={nameFieldId(slot.key)}
          label={title}
          help={professionNameHelp(slot.from, printed)}
          value={form.text}
          onChange={(text) => {
            actions.next()
            update({ ...form, text })
          }}
          onUse={(text) => {
            // profession-name-again: o mesmo texto aparado com a mesma marca fecha sem comando, como "Cancel".
            if (editing !== null && slot.decided && text.trim() === slot.value && form.approved === (slot.approved === true)) {
              closeEditing()
              return Promise.resolve(null)
            }
            return onName(text, form.approved)
          }}
          onCancel={editing !== null ? closeEditing : undefined}
          focusOnOpen={editing !== null}
        >
          <ApprovalCheckbox
            id={`${base}-approval`}
            isSelected={form.approved}
            onChange={(approved) => {
              actions.next()
              update({ ...form, approved })
            }}
          />
        </NameForm>
      ) : (
        <>
          <div id={resultId(slot.key)} tabIndex={-1} className="name-box__result">
            <p className="typography-label">{title}</p>
            <p className="typography-body name-box__text">
              {slot.decided ? slot.value : printed}
              {slot.decided && printed !== undefined && <span className="typography-meta">{` · ${printed}`}</span>}
            </p>
            {!slot.decided && <p className="typography-meta profession-name__note">{PROFESSION_TEXT.printed}</p>}
            {slot.decided && slot.approved && <p className="typography-meta profession-name__note">{PROFESSION_TEXT.approval}</p>}
          </div>
          <div className="name-box__actions">
            <Button
              ref={changeButton}
              className="button-secondary typography-label"
              onPress={() => {
                actions.next()
                setEditing(slot.decided ? { text: slot.value ?? '', approved: slot.approved === true } : EMPTY_NAME)
              }}
            >
              {NAME_TEXT.change}
            </Button>
            {slot.decided && (
              <Button className="button-secondary typography-label" onPress={onUndo}>
                {NAME_TEXT.undo}
              </Button>
            )}
          </div>
        </>
      )}
      {printed === undefined && <p className="typography-meta profession-name__note">{slot.decided ? DECIDED : LATER}</p>}
    </div>
  )
}

/**
 * A marca do mestre (`checkbox` do `design.md` §4; E13): o `input` oculto do React Aria tem o nome pelo rótulo (C9) e a
 * frase por `aria-describedby`; o `label` desenha a caixa e o anel (`data-focus-ring`, C18). Marcar não grava.
 */
function ApprovalCheckbox({ id, isSelected, onChange }: { id: string; isSelected: boolean; onChange: (selected: boolean) => void }) {
  return (
    <div className="approval">
      <Checkbox className="checkbox typography-body" isSelected={isSelected} onChange={onChange} aria-describedby={`${id}-help`} data-focus-ring>
        <span className="checkbox__box" aria-hidden="true">
          {isSelected && <Check className="icon icon--sm" aria-hidden="true" />}
        </span>
        {PROFESSION_TEXT.approval}
      </Checkbox>
      <p id={`${id}-help`} className="typography-meta approval__help">
        {PROFESSION_TEXT.approvalHelp}
      </p>
    </div>
  )
}
