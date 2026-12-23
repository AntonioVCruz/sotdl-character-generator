import { useState } from 'react'
import { Check } from 'lucide-react'
import { Button, Radio, RadioGroup } from 'react-aria-components'
import type { CharacterSession, ChooseLink, Snapshot } from '../../app'
import { parentKey, toOpenDecision, type SlotView, type TableResult, type TableView } from '../../engine'
import {
  ALREADY_YOURS,
  chooseFrom,
  decisionTitle,
  entryChips,
  entryOf,
  keepsText,
  linkOf,
  MODE_LABEL,
  NO_TEXT,
  NOT_DECIDED,
  PROFESSION_TEXT,
  rangeText,
  resultCalc,
  slotElementId,
  sourceBadge,
  tableDice,
  tradeIn,
  tradeText,
} from './copy'
import { resultId, useClickMark, useGrantCommands, type Actions } from './hooks'
import { SourceBadge } from './parts'
import { ProfessionNameBox } from './ProfessionNameBox'
import { DiceActions, EffectChips, LanguageBox, ValueBox, type LanguageValue } from './TablesStep'

type Ready = Extract<Snapshot, { status: 'ready' }>
type Decisions = Ready['document']['decisions']
type TableSlot = Extract<SlotView, { kind: 'table' }>
type NameSlot = Extract<SlotView, { kind: 'name' }>
type LanguageSlot = Extract<SlotView, { kind: 'choose-entity' }>
/** Os segmentos da vaga raiz (`table.modes`): Roll, Choose e a troca. */
type Mode = 'roll' | 'choose' | 'trade'
const SEGMENT_LABEL: Record<Mode, string> = { roll: MODE_LABEL.roll, choose: MODE_LABEL.choose, trade: PROFESSION_TEXT.trade }
const ids = (key: string) => key.replace(/[^a-z0-9-]/g, '_')

/** O modo de um resultado decidido, como segmento: a escolha é Choose; a rolagem, Roll. */
const modeOf = (result: TableResult): Mode => (result.mode === 'chosen' ? 'choose' : result.mode === 'traded' ? 'trade' : 'roll')

/**
 * O cartão de uma vaga raiz `table` (SCR-WEB-010; ui-design da FEAT-032, Cartão da vaga): a raiz e a tabela da entrada
 * dela, encadeadas pela concessão `table` (D7, D10), ou a troca por um idioma, com o nome de profissão e as caixas de idioma
 * abaixo. Tudo sai do `kind`, do `source` e das concessões das vagas, nunca do id nem do nome da etapa (ADR-003 §6).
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
  const typeEntry = entryOf(slot)
  const link = linkOf(typeEntry)
  const child = link ? slots.find((candidate): candidate is TableSlot => candidate.key === link.slot && candidate.kind === 'table') : undefined
  const nameUnder = (key: string) => slots.find((candidate): candidate is NameSlot => candidate.kind === 'name' && parentKey(candidate.key) === key)
  const name = child && nameUnder(child.key)
  // As vagas de idioma da troca, do tipo ou da entrada, na ordem das vagas (trade-language, read-write-open).
  const languages = slots.filter((candidate): candidate is LanguageSlot => {
    if (candidate.kind !== 'choose-entity' || candidate.of !== 'language') return false
    const parent = parentKey(candidate.key)
    return parent === slot.key || (child !== undefined && parent === child.key)
  })
  const traded = result?.mode === 'traded' ? result.trade : undefined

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
  const mark = useClickMark(decisions)
  const { marked, refusal } = mark
  const { writeName, undoName, undoChoice } = useGrantCommands(session, actions, mark)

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

  /** Escolher a troca ou um idioma decide no clique, sem marca nem foco programático (slot-trade, trade-language). */
  async function decide(key: string, value: LanguageValue | { trade: string }) {
    const action = actions.next()
    refusal(await session.decide(key, value), action)
  }

  const childDice = link ? tableDice(link.table.dice) : ''
  const childEntry = child && entryOf(child)
  const typeChips = typeEntry ? entryChips(typeEntry, slots, nameOf) : []
  const childChips = childEntry ? entryChips(childEntry, slots, nameOf) : []
  const trade = traded === undefined ? undefined : tradeIn(table, traded)
  const rolled = (candidate: TableResult | undefined): candidate is Extract<TableResult, { mode: 'rolled' }> => candidate?.mode === 'rolled'

  /** O resultado vigente (Resultado da vaga): a troca, ou a linha do tipo e a da entrada; a caixa de valor só no segmento Roll. */
  const resultBlock = traded !== undefined ? (
    <div id={resultId(slot.key)} tabIndex={-1} className="roll-card__result">
      <div className="roll-result__column">
        <p className="typography-title-sm">{PROFESSION_TEXT.traded}</p>
        <p className="typography-meta roll-result__note">
          {trade && `${tradeText(trade.abilities).option} · `}
          <SourceBadge provenance={table.provenance} />
        </p>
      </div>
    </div>
  ) : typeEntry && link && (
    <div id={resultId(slot.key)} tabIndex={-1} className="roll-card__result">
      <div className="roll-result">
        {mode === 'roll' && rolled(result) && <ValueBox result={result} />}
        <div className="roll-result__column">
          {rolled(result) && <p className="typography-meta roll-result__calc">{resultCalc(rootDice, result)}</p>}
          <p className="roll-result__entry">
            <span className="typography-badge">{rangeText(typeEntry.key)}</span>{' '}
            <span className="typography-title-sm">{link.table.name}</span> <SourceBadge provenance={typeEntry.provenance} />
          </p>
          {typeChips.length > 0 && <EffectChips texts={typeChips} />}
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
                {childChips.length > 0 && <EffectChips texts={childChips} />}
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
        {mode === 'trade' && <TradeBody base={base} titleId={titleId} table={table} chosen={traded ?? null} onTrade={(id) => decide(slot.key, { trade: id })} />}
        {resultBlock || (mode !== 'roll' && <p className="typography-meta roll-result__note">{NOT_DECIDED}</p>)}
        {rollActions}
        {name && (
          <ProfessionNameBox
            key={name.key}
            slot={name}
            logged={decisions[name.key]?.logged}
            actions={actions}
            onName={(text, approved) => writeName(name.key, text, { approved })}
            onUndo={() => undoName(name)}
          />
        )}
        {languages.map((language) => {
          const typed = nameUnder(language.key)
          return (
            <LanguageBox
              key={language.key}
              slot={language}
              nameSlot={typed}
              nameLogged={typed && decisions[typed.key]?.logged}
              provenance={(parentKey(language.key) === slot.key ? typeEntry : childEntry)?.provenance}
              nameOf={nameOf}
              actions={actions}
              onChoose={(value) => decide(language.key, value)}
              onUndo={() => undoChoice(language.key)}
              onName={(text) => writeName(typed!.key, text)}
              onUndoName={() => undoName(typed!)}
            />
          )
        })}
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
 * O corpo do segmento "Trade for a language" (slot-trade; FR-STEP-017): as trocas de `table.trade`, que decidem no clique,
 * como o Size; a sem opção, desabilitada com o motivo (P31). O grupo não tem `key` da decisão: o `opener` da moldura
 * sobrevive à mudança, e o Keep o deixa como a decisão vigente (applied-profession).
 */
function TradeBody({ base, titleId, table, chosen, onTrade }: {
  base: string
  titleId: string
  table: TableView
  chosen: string | null
  onTrade: (id: string) => void
}) {
  const labelId = `${base}-trade`
  const options = table.trade ?? []
  const reasonId = (id: string) => `${labelId}-${ids(id)}-reason`
  return (
    <div className="trade">
      <p id={labelId} className="typography-label">
        {PROFESSION_TEXT.tradeFor}
      </p>
      <RadioGroup
        className="segmented-control segmented-control--wrap trade__options"
        orientation="horizontal"
        aria-labelledby={`${titleId} ${labelId}`}
        value={chosen}
        onChange={(id) => {
          if (id !== chosen) onTrade(id)
        }}
      >
        {options.map((option) => (
          <Radio
            key={option.id}
            value={option.id}
            className="segmented-control__segment typography-label"
            data-focus-ring
            isDisabled={option.unavailable === true}
            aria-describedby={option.unavailable ? reasonId(option.id) : undefined}
          >
            {tradeText(option.abilities).option}
          </Radio>
        ))}
      </RadioGroup>
      {options.map(
        (option) =>
          option.unavailable && (
            <p key={option.id} id={reasonId(option.id)} className="typography-meta">
              {tradeText(option.abilities).unavailable}
            </p>
          ),
      )}
      <p className="typography-meta">{PROFESSION_TEXT.tradeNote}</p>
    </div>
  )
}
