import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { CircleAlert } from 'lucide-react'
import { Button, FieldError, Input, Label, Text, TextField } from 'react-aria-components'
import { NAME_LIMIT, NAME_REFUSAL, NAME_TEXT } from './copy'
import type { NameRefusal } from './hooks'

/**
 * O formulário do nome (ui-design da FEAT-012, name-open e name-refused): campo de uma linha com o limite no campo e a
 * frase do limite ao chegar nele; Enter envia. Sem verificação local do vazio: a recusa do comando decide. A região viva
 * do erro já está no formulário desde que ele abre (`design.md` §4, "error"; D-ERR; DEF-013): a mensagem aparece nela sem
 * mover o foco, e some na próxima edição. No name-again, abre com o foco no campo e o cursor no fim.
 */
export function NameForm({ id, label, help = NAME_TEXT.help, value, onChange, onUse, onCancel, focusOnOpen, children }: {
  id: string
  label: string
  /** A ajuda abaixo do campo; a do nome de profissão diz de onde ele vem (ui-design da FEAT-032, profession-name-open). */
  help?: string
  value: string
  onChange: (value: string) => void
  onUse: (text: string) => Promise<NameRefusal | null>
  onCancel?: () => void
  focusOnOpen: boolean
  /** Entre o campo e as ações: a marca do mestre do nome de profissão (FEAT-032). */
  children?: ReactNode
}) {
  const [refused, setRefused] = useState<NameRefusal | null>(null)
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const element = field.current
    if (!focusOnOpen || !element) return
    element.focus()
    element.setSelectionRange(element.value.length, element.value.length)
  }, [focusOnOpen])

  async function submit(event: FormEvent) {
    event.preventDefault()
    const reason = await onUse(value)
    if (reason) setRefused(reason)
  }

  return (
    <form className="name-form" onSubmit={submit}>
      <TextField
        id={id}
        className="name-form__field"
        value={value}
        onChange={(next) => {
          onChange(next)
          setRefused(null)
        }}
        maxLength={NAME_LIMIT}
        isInvalid={refused !== null}
        validationBehavior="aria"
      >
        <Label className="typography-label">{label}</Label>
        <Input ref={field} className="text-input typography-body-lg" />
        <Text slot="description" className="typography-meta name-form__help">
          {value.length >= NAME_LIMIT ? `${help} ${NAME_TEXT.limit}` : help}
        </Text>
        <div aria-live="polite" className="name-form__error">
          <FieldError className="typography-meta field-error">
            <CircleAlert className="icon icon--sm" aria-hidden="true" />
            {refused && NAME_REFUSAL[refused]}
          </FieldError>
        </div>
      </TextField>
      {children}
      <div className="roll-card__actions name-form__actions">
        <Button type="submit" className="button-primary typography-label">
          {NAME_TEXT.use}
        </Button>
        {onCancel && (
          <Button className="button-secondary typography-label" onPress={onCancel}>
            {NAME_TEXT.cancel}
          </Button>
        )}
      </div>
    </form>
  )
}
