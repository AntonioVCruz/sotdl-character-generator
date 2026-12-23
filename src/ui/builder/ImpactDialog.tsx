import { useEffect, useRef, type ReactNode } from 'react'
import { Archive, ArchiveRestore, ChevronDown, ChevronUp } from 'lucide-react'
import { Button, Dialog, Disclosure, DisclosurePanel, Heading, Modal, ModalOverlay } from 'react-aria-components'
import type { PendingChange } from '../../app'
import { toOpenDecision, type CharacterView, type ImpactItem, type SlotView, type TableResult, type ValueChange } from '../../engine'
import { DecisionLine } from './DecisionLine'
import { EffectChips } from './TablesStep'
import {
  decisionTitle,
  effectDice,
  entryChips,
  entryOf,
  formatModifier,
  formatValue,
  IMPACT_TEXT,
  impactWording,
  linkOf,
  partsOf,
  PROFESSION_TEXT,
  professionRerollNote,
  professionSides,
  professionWording,
  rangeText,
  resultCalc,
  resultParts,
  rollAllWording,
  staysLabel,
  tableDice,
  tradeIn,
  tradeText,
  type ProfessionSide,
} from './copy'
import { SourceBadge } from './parts'

/**
 * Diálogo de impacto (SCR-WEB-007; ui-design da FEAT-011): renderizado pela moldura, abre quando o snapshot ganha
 * `pending` e fecha quando o perde (C2). Esc é Keep; o clique fora não fecha. Foco ao abrir no título.
 */
export function ImpactDialog({ pending, nameOf, onKeep, onApply }: {
  pending: PendingChange | undefined
  nameOf: (id: string) => string
  onKeep: () => void
  onApply: () => void
}) {
  return (
    <ModalOverlay
      className="dialog-overlay"
      isOpen={pending !== undefined}
      isDismissable={false}
      onOpenChange={(open) => {
        if (!open) onKeep()
      }}
    >
      <Modal className="dialog impact-dialog">
        {pending && <ImpactContent pending={pending} nameOf={nameOf} onKeep={onKeep} onApply={onApply} />}
      </Modal>
    </ModalOverlay>
  )
}

function ImpactContent({ pending, nameOf, onKeep, onApply }: {
  pending: PendingChange
  nameOf: (id: string) => string
  onKeep: () => void
  onApply: () => void
}) {
  const { impact } = pending
  const title = useRef<HTMLHeadingElement>(null)
  // Foco ao abrir no título, nunca em Apply (ui-design, dialog-open): o diálogo é para ler antes de decidir.
  useEffect(() => title.current?.focus(), [])

  // Roll all undecided (ui-design da FEAT-010, by-roll-all): sem `change` (D8). Com uma tabela, Current e New da vaga
  // `keys[0]`; com várias, uma linha por chave nas duas colunas.
  const rollAll = pending.kind === 'roll-all' ? pending.keys : null
  const slotIn = (view: CharacterView, key: string | undefined) => view.slots.find((candidate) => candidate.key === key)
  const { from, to } =
    rollAll?.length === 1 ? { from: slotIn(impact.before, rollAll[0]), to: slotIn(impact.after, rollAll[0]) } : (impact.change ?? {})
  const slot = from ?? to
  // As vagas de profissão (ui-design da FEAT-032): o título e as ações falam da vaga raiz, e as colunas mostram as duas
  // tabelas, também quando a mudança é da filha.
  const sides = professionSides(impact, slot?.key)
  const wording =
    pending.kind === 'roll-all'
      ? rollAllWording(pending.keys.length, slot ? decisionTitle(toOpenDecision(slot), nameOf) : '')
      : sides && (pending.kind === 'decide' || pending.kind === 'roll')
        ? professionWording(pending.kind, !from?.decided, sides)
        : impactWording(pending.kind, slot, from, to, nameOf)
  const column = (which: 'from' | 'to') => {
    const view = which === 'from' ? impact.before : impact.after
    return sides ? <ProfessionValue side={sides[which]} view={view} nameOf={nameOf} /> : <ColumnValue slot={which === 'from' ? from : to} view={view} nameOf={nameOf} />
  }
  const tableTitle = (key: string) => {
    const found = slotIn(impact.after, key)
    return found ? decisionTitle(toOpenDecision(found), nameOf) : ''
  }
  const recalculated = [...impact.recalculated.attributes, ...impact.recalculated.characteristics]
  // Sem `change` (Roll all), todo item com `parent` leva a linha (ui-design da FEAT-010, by-roll-all).
  const parentTitle = (item: ImpactItem, view: CharacterView) => {
    if (item.parent === null || item.parent === impact.change?.key) return undefined
    const parent = view.slots.find((candidate) => candidate.key === item.parent)
    return parent && decisionTitle(toOpenDecision(parent), nameOf)
  }

  return (
    <Dialog className="dialog__content impact-dialog__content">
      <Heading slot="title" ref={title} tabIndex={-1} className="typography-heading">
        {wording.title}
      </Heading>
      <div className="impact-dialog__columns">
        <div className="impact-dialog__column">
          <h3 className="typography-eyebrow eyebrow--secondary">{IMPACT_TEXT.current}</h3>
          {rollAll && rollAll.length > 1 ? (
            <div className="impact-dialog__rows">
              {rollAll.map((key) => (
                <p key={key}>
                  <span className="typography-body">{`${tableTitle(key)}: `}</span>
                  <span className="typography-meta">{IMPACT_TEXT.notDecided}</span>
                </p>
              ))}
            </div>
          ) : (
            column('from')
          )}
        </div>
        <div className="impact-dialog__column">
          <h3 className="typography-eyebrow eyebrow--secondary">{IMPACT_TEXT.new}</h3>
          {rollAll && rollAll.length > 1 ? (
            <div className="impact-dialog__rows">
              {rollAll.map((key) => {
                const after = slotIn(impact.after, key)
                return <p key={key}>{after?.kind === 'table' && <DecisionLine parts={resultParts(after)} />}</p>
              })}
            </div>
          ) : (
            column('to')
          )}
        </div>
      </div>
      {pending.kind === 'roll' && impact.undone && (
        <p className="typography-meta impact-dialog__note">{sides ? professionRerollNote(impact, sides) : IMPACT_TEXT.rerollNote}</p>
      )}
      <div className="impact-dialog__lists">
        {impact.setAside.length > 0 && (
          <ImpactList id="impact-set-aside" heading={IMPACT_TEXT.setAside} note={IMPACT_TEXT.d40}>
            {impact.setAside.map((item) => (
              <li key={`${item.key}/${item.index}`} className="impact-dialog__item">
                <Archive className="icon icon--sm" aria-hidden="true" />
                <DecisionLine parts={partsOf(item.slot, item.decision, nameOf)} dependsOn={parentTitle(item, impact.before)} />
              </li>
            ))}
          </ImpactList>
        )}
        {impact.restored.length > 0 && (
          <ImpactList id="impact-restored" heading={IMPACT_TEXT.restored}>
            {impact.restored.map((item) => (
              <li key={`${item.key}/${item.index}`} className="impact-dialog__item">
                <ArchiveRestore className="icon icon--sm" aria-hidden="true" />
                <DecisionLine parts={partsOf(item.slot, item.decision, nameOf)} dependsOn={parentTitle(item, impact.after)} />
              </li>
            ))}
          </ImpactList>
        )}
        {recalculated.length > 0 && (
          <ImpactList id="impact-recalculated" heading={IMPACT_TEXT.recalculated}>
            {recalculated.map((change) => (
              <Recalculated key={change.id} change={change} />
            ))}
          </ImpactList>
        )}
        {impact.stays.length > 0 && (
          <Disclosure className="impact-dialog__stays">
            {({ isExpanded }) => (
              <>
                <h3 className="impact-dialog__stays-heading">
                  <Button slot="trigger" className="composition-trigger typography-label">
                    {staysLabel(impact.stays.length)}
                    {isExpanded ? (
                      <ChevronUp className="icon icon--sm" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="icon icon--sm" aria-hidden="true" />
                    )}
                  </Button>
                </h3>
                <DisclosurePanel>
                  <ul className="impact-dialog__list">
                    {impact.stays.map((item) => (
                      <li key={`${item.key}/${item.index}`} className="impact-dialog__item impact-dialog__item--plain">
                        <DecisionLine parts={partsOf(item.slot, item.decision, nameOf)} dependsOn={parentTitle(item, impact.after)} />
                      </li>
                    ))}
                  </ul>
                </DisclosurePanel>
              </>
            )}
          </Disclosure>
        )}
      </div>
      <div className="dialog__actions">
        <Button className="button-secondary typography-label" onPress={onKeep}>
          {wording.keep}
        </Button>
        <Button className="button-primary typography-label" onPress={onApply}>
          {wording.apply}
        </Button>
      </div>
    </Dialog>
  )
}

/** Uma lista do diálogo: `h3` visível e `ul` nomeada por ele (C9). */
function ImpactList({ id, heading, note, children }: { id: string; heading: string; note?: string; children: ReactNode }) {
  return (
    <section className="impact-dialog__group">
      <h3 id={id} className="typography-label">
        {heading}
      </h3>
      <ul className="impact-dialog__list" aria-labelledby={id}>
        {children}
      </ul>
      {note && <p className="typography-meta impact-dialog__note">{note}</p>}
    </section>
  )
}

function Recalculated({ change }: { change: ValueChange }) {
  return (
    <li className="impact-dialog__recalculated">
      <span className="typography-meta">{change.name}</span>
      <span className="typography-badge">{`${formatValue(change.from)} → ${formatValue(change.to)}`}</span>
    </li>
  )
}

/**
 * Valor de Current ou New pelo `kind` da vaga (ui-design, Estrutura, item 2); sem resultado, "Not decided yet.". A visão é
 * a da coluna (`impact.before` em Current, `impact.after` em New): os chips de concessão saem das vagas filhas dela
 * (ui-design da FEAT-012, grant-chips).
 */
function ColumnValue({ slot, view, nameOf }: { slot: SlotView | undefined; view: CharacterView; nameOf: (id: string) => string }) {
  if (!slot || !slot.decided) return <p className="typography-meta">{IMPACT_TEXT.notDecided}</p>
  switch (slot.kind) {
    case 'choose-entity': {
      const option = slot.options.find((candidate) => candidate.id === slot.value)
      return (
        <p className="impact-dialog__value">
          <span className="typography-title-sm">{option?.name ?? nameOf(String(slot.value))}</span>
          {option && <SourceBadge provenance={option.provenance} />}
        </p>
      )
    }
    case 'table': {
      const result = slot.result!
      // A coluna escrita (ui-design da FEAT-010, written-line): o texto inteiro e "Written", sem faixa, cálculo nem efeitos.
      if (result.mode === 'written') {
        return (
          <>
            <p className="typography-body written-text">{result.text}</p>
            <p className="typography-meta impact-dialog__mode">{IMPACT_TEXT.written}</p>
          </>
        )
      }
      // A troca só existe na vaga raiz de profissão, que tem a coluna dela (`ProfessionValue`).
      if (result.mode === 'traded') return null
      return <EntryValue slot={slot} result={result} view={view} nameOf={nameOf} />
    }
    case 'roll-effect': {
      const result = slot.result!
      const dice = effectDice(slot.dice)
      return (
        <>
          <p className="typography-title-sm">{result.total}</p>
          <p className="typography-meta impact-dialog__calc">{resultCalc(dice, result)}</p>
          <EffectChips texts={[`${slot.target.name} ${formatModifier(result.total)}`]} />
        </>
      )
    }
    case 'attribute-shift': {
      const { increase, decrease } = slot.value as { increase: string; decrease: string }
      return <p className="typography-body">{`${nameOf(increase)} +1, ${nameOf(decrease)} −1`}</p>
    }
    // O nome digitado de um idioma (ui-design da FEAT-012, by-language): o texto, com a quebra da written-line, sem "Written".
    case 'name':
      return <p className="typography-body written-text">{slot.value}</p>
    default:
      return <p className="typography-body">{typeof slot.value === 'number' ? formatValue(slot.value) : String(slot.value)}</p>
  }
}

type TableSlot = Extract<SlotView, { kind: 'table' }>

/** A entrada de uma tabela numa coluna: a faixa e o nome, o cálculo ou "Chosen", e os chips. */
function EntryValue({ slot, result, view, nameOf }: {
  slot: TableSlot
  result: Extract<TableResult, { entry: string }>
  view: CharacterView
  nameOf: (id: string) => string
}) {
  const entry = entryOf(slot)
  const name = entry?.entity?.name ?? linkOf(entry)?.table.name ?? entry?.name
  const chips = entry ? entryChips(entry, view.slots, nameOf) : []
  return (
    <>
      <p className="impact-dialog__value">
        <span className="typography-badge">{rangeText(result.entry)}</span>
        {name !== undefined && <span className="typography-title-sm">{name}</span>}
      </p>
      <p className="typography-meta impact-dialog__calc">{result.mode === 'chosen' ? IMPACT_TEXT.chosen : resultCalc(tableDice(slot.table.dice), result)}</p>
      {chips.length > 0 && <EffectChips texts={chips} />}
    </>
  )
}

/**
 * Current ou New de uma vaga de profissão (ui-design da FEAT-032, "Current × New"): a raiz e, abaixo, a tabela do tipo; ou a
 * troca. O nome digitado nunca vem aqui: fica na linha dele, nas listas.
 */
function ProfessionValue({ side: { root, entry }, view, nameOf }: { side: ProfessionSide; view: CharacterView; nameOf: (id: string) => string }) {
  const notDecided = <p className="typography-meta">{IMPACT_TEXT.notDecided}</p>
  if (!root?.result) return notDecided
  if (root.result.mode === 'traded') {
    const trade = tradeIn(root.table, root.result.trade)
    return (
      <>
        <p className="impact-dialog__value">
          <span className="typography-title-sm">{PROFESSION_TEXT.traded}</span>
          <SourceBadge provenance={root.table.provenance} />
        </p>
        {trade && <p className="typography-meta impact-dialog__mode">{tradeText(trade.abilities).option}</p>}
      </>
    )
  }
  return (
    <div className="impact-dialog__tables">
      {(linkOf(entryOf(root)) ? [root, entry] : [root]).map((slot, index) => (
        <div key={index} className="impact-dialog__column">
          {slot?.result && 'entry' in slot.result ? <EntryValue slot={slot} result={slot.result} view={view} nameOf={nameOf} /> : notDecided}
        </div>
      ))}
    </div>
  )
}
