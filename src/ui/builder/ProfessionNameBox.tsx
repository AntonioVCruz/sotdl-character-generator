import { Check } from 'lucide-react'
import { Button, Checkbox } from 'react-aria-components'
import { toOpenDecision, type SlotView } from '../../engine'
import { DECIDED, decisionTitle, LATER, NAME_TEXT, PROFESSION_TEXT, professionNameHelp, slotElementId } from './copy'
import { nameFieldId, resultId, useNameEditing, type Actions, type NameRefusal } from './hooks'
import { NameForm } from './NameForm'

type NameSlot = Extract<SlotView, { kind: 'name' }>
/** O formulário do nome de profissão: o texto e a marca do mestre (FEAT-032 D2). */
interface NameDraft {
  text: string
  approved: boolean
}

const EMPTY_NAME: NameDraft = { text: '', approved: false }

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
