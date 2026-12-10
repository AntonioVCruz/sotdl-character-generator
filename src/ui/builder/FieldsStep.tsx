import type { ReactNode } from 'react'
import type { CharacterView, GainedLanguage, OpenDecision, StepView } from '../../engine'
import { href } from '../router'
import {
  abilitiesText,
  decisionTitle,
  FIELD_TEXT,
  languageOrigin,
  languagesElsewhere,
  pendingIn,
  pendingLanguageText,
  resultOrigin,
} from './copy'
import { PendingList } from './FallbackStep'

/**
 * Corpo de uma etapa pela `step.fields` (SCR-WEB-010; ui-design da FEAT-012; D12): um `sheet-field` por campo, na ordem
 * do pacote, e as pendências da própria etapa como no `FallbackStep` (o `language-or-profession` do Human, FEAT-016).
 * O motor não sabe que é a Professions & languages: a tela sai dos campos, nunca do id nem do nome da etapa.
 */
export function FieldsStep({ id, view, step, nameOf }: {
  id: string
  view: CharacterView
  step: StepView
  nameOf: (id: string) => string
}) {
  const own = pendingIn(step, view.slots)
  return (
    <>
      <div className="sheet-fields">
        {(step.fields ?? []).map((field) =>
          field === 'professions' ? (
            <ProfessionsField key={field} view={view} />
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

function ProfessionsField({ view }: { view: CharacterView }) {
  const { professions } = view.summary.gained
  return (
    <SheetField id="field-professions" title={FIELD_TEXT.professions}>
      {professions.length === 0 ? (
        <p className="typography-meta sheet-field__empty">{FIELD_TEXT.none}</p>
      ) : (
        <ul className="sheet-field__list" aria-labelledby="field-professions">
          {professions.map((profession) => (
            <li key={`${profession.origin.key}/${profession.entry}`} className="sheet-field__entry">
              <span className="typography-body">{profession.name}</span>
              <span className="typography-caption sheet-field__origin">{resultOrigin(profession.origin)}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="typography-meta sheet-field__later">{FIELD_TEXT.professionsLater}</p>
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
