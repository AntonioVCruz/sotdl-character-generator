import { useEffect, useMemo, useRef, useState } from 'react'
import type { CharacterSession, DecideResult, Snapshot } from '../../app'
import type { SlotView } from '../../engine'
import { NAME_REFUSAL, slotElementId } from './copy'

// Comportamento compartilhado pelos corpos de etapa com vagas que gravam (a Story, FEAT-009 a 012; os cartões das vagas
// de profissão, FEAT-032): o contador de ações (DEF-006), a marca do clique (C2) e o rascunho do nome.

type Decisions = Extract<Snapshot, { status: 'ready' }>['document']['decisions']

/** As recusas do `write` que o campo do nome mostra (ui-design da FEAT-012, name-refused). */
export type NameRefusal = keyof typeof NAME_REFUSAL

/**
 * Ações da pessoa nesta etapa (DEF-006): cada clique ou edição ganha um número. A continuação depois do `await` de um
 * comando só mostra uma recusa se nenhuma ação veio depois daquele clique.
 */
export interface Actions {
  next: () => number
  isLatest: (action: number) => boolean
}

/** O contador de ações de uma etapa (DEF-006), um por corpo de etapa; os cartões o compartilham. */
export function useActions(): Actions {
  const count = useRef(0)
  return useMemo<Actions>(() => ({ next: () => ++count.current, isLatest: (action) => count.current === action }), [])
}

/** Id da coluna de resultado de uma vaga, destino do foco depois de Roll e "Use this result" (ui-design, rolled). */
export const resultId = (key: string) => `${slotElementId(key)}-result`

/**
 * A marca do clique (ui-design da FEAT-011, mode-switch; D11 da FEAT-007; DEF-008; C2): posta no clique, com o `logged` da
 * vaga naquele momento, e consumida quando o snapshot mostra outro `logged` em `decisions[key]`, antes da gravação; o foco
 * vai, no quadro seguinte, à coluna de resultado da vaga, ou ao `focus` dado. Não pela vaga decidida: um Reroll pode
 * repetir as faces, e o Keep da rerrolagem só muda o contador. O fim da gravação não move o foco.
 */
export function useClickMark(decisions: Decisions) {
  const mark = useRef<{ key: string; action: number; logged: number | undefined; focus?: string } | null>(null)
  useEffect(() => {
    const target = mark.current
    if (!target || decisions[target.key]?.logged === target.logged) return
    mark.current = null
    const frame = requestAnimationFrame(() => document.getElementById(target.focus ?? resultId(target.key))?.focus())
    return () => cancelAnimationFrame(frame)
  }, [decisions])
  return {
    marked: (key: string, action: number, focus?: string) =>
      (mark.current = { key, action, logged: decisions[key]?.logged, ...(focus !== undefined && { focus }) }),
    /**
     * A recusa de um comando (nunca `save-failed`: o resultado já está na tela); desfaz a marca deste clique. A
     * `needs-confirmation` conta como recusa: nada foi aplicado, e o diálogo da moldura cuida do foco (ui-design da FEAT-011).
     */
    refusal: (outcome: DecideResult, action: number) => {
      if (outcome.ok || outcome.reason === 'save-failed') return null
      if (mark.current?.action === action) mark.current = null
      return outcome
    },
  }
}

/**
 * Os comandos das vagas que uma entrada dá, os mesmos na Story e nos cartões das vagas de profissão: "Use this name" e "Undo
 * name", no nome de um idioma (ui-design da FEAT-012, name-open e name-undone) e no de uma profissão, com a marca do mestre em
 * `options` (FEAT-032); e "Undo choice", na leitura opcional.
 */
export function useGrantCommands(session: CharacterSession, actions: Actions, { marked, refusal }: ReturnType<typeof useClickMark>) {
  return {
    /**
     * O texto como está; o comando apara. Põe a marca do clique; o foco vai ao bloco do nome quando o snapshot mostra outro
     * `logged`. Devolve a recusa a mostrar no campo só se nenhuma ação veio depois do clique (name-refused; DEF-006); a
     * continuação nunca move o foco.
     */
    writeName: async (key: string, text: string, options?: { approved: boolean }): Promise<NameRefusal | null> => {
      const action = actions.next()
      marked(key, action)
      const refused = refusal(await (options ? session.write(key, text, options) : session.write(key, text)), action)
      return refused && (refused.reason === 'empty-text' || refused.reason === 'invalid-value') && actions.isLatest(action) ? refused.reason : null
    },
    /** A vaga fica sem decisão: o foco vai ao campo vazio ou, com nome no pacote (printed-name), ao bloco com ele. */
    undoName: async ({ key, printed }: Extract<SlotView, { kind: 'name' }>) => {
      const action = actions.next()
      marked(key, action, printed === undefined ? nameFieldId(key) : resultId(key))
      refusal(await session.clear(key), action)
    },
    /** A leitura opcional fica sem decisão (ui-design da FEAT-032, read-write-optional): o foco vai à caixa da vaga. */
    undoChoice: async (key: string) => {
      const action = actions.next()
      marked(key, action, slotElementId(key))
      refusal(await session.clear(key), action)
    },
  }
}

/**
 * O rascunho e a edição de um nome (ui-design da FEAT-012, name-open e name-again): o rascunho e a edição esvaziam quando o
 * snapshot mostra um nome gravado (outro `logged`); "Cancel" e o mesmo nome fecham a edição sem comando, com o foco em
 * "Change name". O valor do rascunho é do formulário: o texto, ou o texto com a marca do mestre (FEAT-032).
 */
export function useNameEditing<T>(namedLogged: number | undefined, empty: T, actions: Actions) {
  const [draft, setDraft] = useState<T>(empty)
  const [editing, setEditing] = useState<T | null>(null)
  const [namedFor, setNamedFor] = useState(namedLogged)
  if (namedFor !== namedLogged) {
    setNamedFor(namedLogged)
    if (namedLogged !== undefined) {
      setDraft(empty)
      setEditing(null)
    }
  }
  const changeButton = useRef<HTMLButtonElement>(null)
  const toChange = useRef(false)
  useEffect(() => {
    if (editing !== null || !toChange.current) return
    toChange.current = false
    changeButton.current?.focus()
  }, [editing])
  function closeEditing() {
    actions.next()
    toChange.current = true
    setEditing(null)
  }
  return { draft, setDraft, editing, setEditing, closeEditing, changeButton }
}

/** O campo do nome de um idioma, destino do foco depois do "Undo name" (ui-design da FEAT-012, name-undone). */
export const nameFieldId = (key: string) => `${slotElementId(key)}-field`
