import type { ReactNode } from 'react'
import type { CharacterSession, Snapshot } from '../../app'
import type { CharacterView, GainedLanguage, OpenDecision, SlotView, StepView } from '../../engine'
import { href } from '../router'
import { ChainedTableCard } from './ChainedTableCard'
import {
  abilitiesText,
  decisionTitle,
  FIELD_TEXT,
  languageOrigin,
  languagesElsewhere,
  pendingIn,
  pendingLanguageText,
  PROFESSION_TEXT,
  resultOrigin,
} from './copy'
import { PendingList } from './FallbackStep'
import { useActions } from './hooks'
import { RollAllLine } from './RollAllLine'

type Ready = Extract<Snapshot, { status: 'ready' }>
type TableSlot = Extract<SlotView, { kind: 'table' }>

/**
 * Corpo de uma etapa pela `step.fields` (SCR-WEB-010; ui-design da FEAT-012; D12): um `sheet-field` por campo, na ordem
 * do pacote, e as pendências da própria etapa como no `FallbackStep` (o `language-or-profession` do Human, FEAT-016).
 * Antes dos campos, a linha do Roll all e um cartão por vaga raiz `table` da etapa, na ordem das vagas (ui-design da
 * FEAT-032, SCR-WEB-010).
 * O motor não sabe que é a Professions & languages: a tela sai dos campos e do `kind` e do `source` das vagas, nunca do
 * id nem do nome da etapa.
 */
export function FieldsStep({ session, snapshot, step, nameOf }: {
  session: CharacterSession
  snapshot: Ready
  step: StepView
  nameOf: (id: string) => string
}) {
  const { view, id } = snapshot
  const actions = useActions()
  const roots = view.slots.filter((slot): slot is TableSlot => slot.stepId === step.id && slot.kind === 'table' && slot.source === null)
  // As pendências fora dos cartões: nem as raízes nem o que descende delas (`{chave da raiz}=…`), que os cartões mostram.
  const own = pendingIn(step, view.slots).filter((slot) => !roots.some((root) => slot.key === root.key || slot.key.startsWith(`${root.key}=`)))
  // step-lists: a lista diz que a profissão aparece ao ser nomeada só com um nome obrigatório em aberto nesta etapa.
  const unnamed = pendingIn(step, view.slots).some((slot) => slot.kind === 'name' && slot.of === 'profession')
  return (
    <>
      {roots.length > 0 && <RollAllLine session={session} snapshot={snapshot} step={step} actions={actions} nameOf={nameOf} />}
      {roots.length > 0 && (
        <div className="roll-cards">
          {roots.map((root) => (
            <ChainedTableCard
              key={root.key}
              session={session}
              slot={root}
              slots={view.slots}
              decisions={snapshot.document.decisions}
              actions={actions}
              nameOf={nameOf}
            />
          ))}
        </div>
      )}
      <div className="sheet-fields">
        {(step.fields ?? []).map((field) =>
          field === 'professions' ? (
            <ProfessionsField key={field} view={view} note={unnamed ? FIELD_TEXT.nameFirst : roots.length === 0 ? FIELD_TEXT.professionsLater : undefined} />
          ) : field === 'languages' ? (
            <LanguagesField key={field} id={id} view={view} step={step} nameOf={nameOf} />
          ) : null,
        )}
      </div>
      {own.length > 0 && <PendingList pending={own} nameOf={nameOf} />}
    </>
  )
}

function SheetField({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section className="card sheet-field" aria-labelledby={id}>
      <h2 id={id} className="typography-title-sm">
        {title}
      </h2>
      {children}
    </section>
  )
}

/** As profissões que o personagem tem (step-lists; FR-STEP-015): o nome, com o do pacote ao lado; a marca do mestre; a origem. */
function ProfessionsField({ view, note }: { view: CharacterView; note: string | undefined }) {
  const { professions } = view.summary.gained
  return (
    <SheetField id="field-professions" title={FIELD_TEXT.professions}>
      {professions.length === 0 ? (
        <p className="typography-meta sheet-field__empty">{FIELD_TEXT.none}</p>
      ) : (
        <ul className="sheet-field__list" aria-labelledby="field-professions">
          {professions.map((profession) => (
            <li key={`${profession.origin.key}/${profession.entry}`} className="sheet-field__entry">
              <span className="typography-body sheet-field__name">
                {profession.name}
                {profession.printed !== undefined && <span className="typography-meta">{` · ${profession.printed}`}</span>}
              </span>
              {profession.approved && <span className="typography-meta">{PROFESSION_TEXT.approval}</span>}
              <span className="typography-caption sheet-field__origin">{resultOrigin(profession.origin)}</span>
            </li>
          ))}
        </ul>
      )}
      {note !== undefined && <p className="typography-meta sheet-field__later">{note}</p>}
    </SheetField>
  )
}

function LanguagesField({ id, view, step, nameOf }: { id: string; view: CharacterView; step: StepView; nameOf: (id: string) => string }) {
  const { languages } = view.summary.gained
  const pending = languagesElsewhere(view, step)
  return (
    <SheetField id="field-languages" title={FIELD_TEXT.languages}>
      {languages.length === 0 && <p className="typography-meta sheet-field__empty">{FIELD_TEXT.noLanguages}</p>}
      {languages.length + pending.length > 0 && (
        <ul className="sheet-field__list" aria-labelledby="field-languages">
          {languages.map((language) => (
            <LanguageLine key={`${language.id}/${language.name}`} language={language} nameOf={nameOf} />
          ))}
          {pending.map((decision) => (
            <PendingLanguage key={decision.key} id={id} view={view} decision={decision} nameOf={nameOf} />
          ))}
        </ul>
      )}
    </SheetField>
  )
}

/** Linha de idioma (FR-STEP-020): o nome (no `typed`, o digitado e o idioma), o que faz e a origem, lida na ordem visual. */
function LanguageLine({ language, nameOf }: { language: GainedLanguage; nameOf: (id: string) => string }) {
  return (
    <li className="sheet-field__entry">
      <span className="typography-body sheet-field__name">
        {language.name}
        {language.typed && <span className="typography-meta">{` · ${nameOf(language.id)}`}</span>}
      </span>
      <span className="typography-meta">{abilitiesText(language.abilities)}</span>
      <span className="typography-caption sheet-field__origin">{languageOrigin(language)}</span>
    </li>
  )
}

/** A pendência de idioma de outra etapa, com o atalho `?slot=` (language-pending; FR-FLOW-011). */
function PendingLanguage({ id, view, decision, nameOf }: {
  id: string
  view: CharacterView
  decision: OpenDecision
  nameOf: (id: string) => string
}) {
  const step = view.steps.find((candidate) => candidate.id === decision.stepId)!
  const { state, link } = pendingLanguageText(decision, step.name)
  return (
    <li className="sheet-field__pending">
      <p className="typography-label">{decisionTitle(decision, nameOf)}</p>
      <p className="typography-meta">
        {`${state} `}
        <a className="link" href={href.builder(id, step.slug, decision.key)}>
          {link}
        </a>
      </p>
    </li>
  )
}
