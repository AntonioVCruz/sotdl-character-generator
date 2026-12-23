import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { Dices } from 'lucide-react'
import { Button } from 'react-aria-components'
import type { CharacterSession, Snapshot } from '../../app'
import { rollAllKeys, toOpenDecision, type CharacterView, type SlotView, type StepView } from '../../engine'
import {
  announcedTitle,
  entryOf,
  hasRootTable,
  linkOf,
  pendingIn,
  professionValue,
  resultParts,
  ROLL_ALL_IDS,
  ROLL_ALL_TEXT,
  rollAllAnnouncement,
  rollAllLabel,
} from './copy'
import type { Actions } from './hooks'

type Ready = Extract<Snapshot, { status: 'ready' }>
type TableSlot = Extract<SlotView, { kind: 'table' }>

const tableAt = (view: CharacterView, key: string) =>
  view.slots.find((candidate): candidate is TableSlot => candidate.key === key && candidate.kind === 'table')

/**
 * A linha do "Roll all undecided" (ui-design da FEAT-010, roll-all a roll-all-applied), primeiro elemento do corpo da Story e
 * da etapa das vagas de profissão (ui-design da FEAT-032, step-roll-all): o botão, o motivo e a região do anúncio. Nas vagas
 * de profissão mudam só o motivo e o anúncio, que conta profissões.
 */
export function RollAllLine({ session, snapshot, step, actions, nameOf }: {
  session: CharacterSession
  snapshot: Ready
  step: StepView
  actions: Actions
  nameOf: (id: string) => string
}) {
  const { view } = snapshot
  const decisions = snapshot.document.decisions
  const professions = hasRootTable(step, view.slots)

  // Roll all undecided (ui-design da FEAT-010, roll-all): presença e quantidade pela regra do comando (D9).
  const undecided = rollAllKeys(view, step.id)
  const [announcement, setAnnouncement] = useState('')
  // A marca do Roll all, posta no clique com as chaves e o `logged` de cada uma, é consumida quando o snapshot mostra outro
  // `logged` em todas, antes da gravação (roll-all-applied; C2): o anúncio e, no quadro seguinte, o foco no motivo (P1 = A),
  // se o botão ficou desabilitado. A continuação só a desfaz numa recusa (`needs-confirmation` conta como recusa: o
  // Apply do diálogo é da moldura, sem anúncio). Nenhum cartão move o foco por ela.
  const rollAllMark = useRef<{ action: number; logged: { key: string; logged: number | undefined }[] } | null>(null)
  // roll-all-grant (ui-design da FEAT-012): as pendências da etapa na visão depois do comando, pelos rótulos, na ordem das vagas.
  const stillOpen = useEffectEvent(() => pendingIn(step, view.slots).map((slot) => announcedTitle(toOpenDecision(slot), nameOf)))
  useEffect(() => {
    const mark = rollAllMark.current
    if (!mark || mark.logged.some(({ key, logged }) => decisions[key]?.logged === logged)) return
    rollAllMark.current = null
    const lines = mark.logged.flatMap(({ key }) => {
      const slot = tableAt(view, key)
      if (!slot) return []
      const { title, value } = resultParts(slot)
      // A vaga de profissão numa linha só, com a tabela do tipo e a faixa ("Profession 1: Religious Professions 9–10").
      const link = professions ? linkOf(entryOf(slot)) : undefined
      return [{ title, value: (link && professionValue({ root: slot, entry: tableAt(view, link.slot) })) ?? value }]
    })
    setAnnouncement(rollAllAnnouncement(lines, stillOpen(), professions ? 'profession' : 'table'))
    const frame = requestAnimationFrame(() => document.getElementById(ROLL_ALL_IDS.reason)?.focus())
    return () => cancelAnimationFrame(frame)
  }, [decisions, view, professions])

  async function rollAll() {
    const action = actions.next()
    setAnnouncement('')
    rollAllMark.current = { action, logged: undecided.map((key) => ({ key, logged: decisions[key]?.logged })) }
    const outcome = await session.rollAll(step.id)
    if (!outcome.ok && outcome.reason !== 'save-failed' && rollAllMark.current?.action === action) rollAllMark.current = null
  }

  return (
    <div className="roll-all">
      <Button
        id={ROLL_ALL_IDS.button}
        className="button-secondary typography-label"
        isDisabled={undecided.length === 0}
        aria-describedby={undecided.length === 0 ? ROLL_ALL_IDS.reason : undefined}
        onPress={rollAll}
      >
        <Dices className="icon icon--sm" aria-hidden="true" />
        {rollAllLabel(undecided.length)}
      </Button>
      {undecided.length === 0 && (
        <p id={ROLL_ALL_IDS.reason} tabIndex={-1} className="typography-meta roll-all__reason">
          {professions ? ROLL_ALL_TEXT.noneOfProfessions : ROLL_ALL_TEXT.none}
        </p>
      )}
      <p role="status" className="visually-hidden">
        {announcement}
      </p>
    </div>
  )
}
