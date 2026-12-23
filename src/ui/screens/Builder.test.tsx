// @vitest-environment jsdom
import { act, cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createCharacterSession, createRulesLoader, type CharacterSession, type Repository } from '../../app'
import { impact } from '../../engine'
import corePack from '../../../packs/sotdl.core.json'
import { withProfessionSlots } from '../../../test-support/profession-slots'
import { slotElementId } from '../builder/copy'
import { ImpactDialog } from '../builder/ImpactDialog'
import { useRoute } from '../router'
import Builder from './Builder'

// O jsdom não tem `CSS.escape`, que o React Aria usa ao abrir o `Modal` do diálogo de impacto (como no Home.test.tsx).
const css = ((globalThis as { CSS?: Partial<typeof CSS> }).CSS ??= {})
css.escape ??= (value: string) => value.replace(/[^\w-]/g, (char) => `\\${char}`)

// Pacote fictício servido por um fetch falso; sessão real do `app` sobre um repositório em memória.
const files: Record<string, unknown> = {
  '/packs/test.core.json': {
    format: 1,
    id: 'test.core',
    name: 'Test Core',
    abbr: 'TC',
    layer: 'core',
    published: '2001',
    components: [
      {
        id: 'base',
        type: 'adds',
        default: 'on',
        items: [
          { id: 'procedure:test', steps: ['step:ancestry', 'step:traits'] },
          { id: 'step:ancestry', name: 'Ancestry', page: 1, regime: 'choice', slots: { ancestry: { kind: 'choose-entity', of: 'ancestry' } } },
          { id: 'step:traits', name: 'Traits', page: 2, requires: ['step:ancestry'] },
          { id: 'attribute:might', name: 'Might', page: 3, modifier: { add: [{ ref: 'self' }, -10] } },
          { id: 'characteristic:stature', name: 'Stature', page: 3 },
          {
            id: 'ancestry:gnome',
            name: 'Gnome',
            page: 5,
            attributes: { 'attribute:might': 8 },
            characteristics: { 'characteristic:stature': { ref: 'grant:stature' } },
            grants: { stature: { kind: 'choose-value', step: 'step:ancestry', target: 'characteristic:stature', options: [0.5, 1] } },
          },
          { id: 'ancestry:troll', name: 'Troll', page: 6, attributes: { 'attribute:might': 12 }, characteristics: { 'characteristic:stature': 2 } },
        ],
      },
    ],
  },
}
// Define de novo uma ancestralidade do core: o motor recusa (EngineError), e a tela mostra pack-load-failed.
files['/packs/test.clash.json'] = {
  ...(files['/packs/test.core.json'] as object),
  id: 'test.clash',
  components: [{ id: 'base', type: 'adds', default: 'on', items: [{ id: 'ancestry:troll', name: 'Troll', page: 1, attributes: {} }] }],
}
// O mesmo core com a vaga opcional do ajuste em Traits (FEAT-008).
const core = files['/packs/test.core.json'] as { components: { items: Record<string, unknown>[] }[] }
files['/packs/test.adjust.json'] = {
  ...core,
  id: 'test.adjust',
  components: [
    {
      ...core.components[0],
      items: core.components[0].items.map((item) =>
        item.id === 'step:traits' ? { ...item, slots: { adjust: { kind: 'attribute-shift', amount: 1, optional: true } } } : item,
      ),
    },
  ],
}
// Etapa com o ajuste e dois atributos, e uma característica com máximo (FEAT-008, T6).
files['/packs/test.scores.json'] = {
  ...core,
  id: 'test.scores',
  components: [
    {
      id: 'base',
      type: 'adds',
      default: 'on',
      items: [
        { id: 'procedure:test', steps: ['step:ancestry', 'step:scores'] },
        { id: 'step:ancestry', name: 'Ancestry', page: 1, regime: 'choice', slots: { ancestry: { kind: 'choose-entity', of: 'ancestry' } } },
        { id: 'step:scores', name: 'Scores', page: 2, requires: ['step:ancestry'], slots: { adjust: { kind: 'attribute-shift', amount: 1, optional: true } } },
        { id: 'attribute:might', name: 'Might', page: 3, modifier: { add: [{ ref: 'self' }, -10] } },
        { id: 'attribute:wits', name: 'Wits', page: 3, modifier: { add: [{ ref: 'self' }, -10] } },
        { id: 'characteristic:power', name: 'Power', page: 3, formula: { add: [{ ref: 'attribute:might' }, { ref: 'attribute:might' }] }, limits: { max: 25 } },
        { id: 'ancestry:troll', name: 'Troll', page: 6, attributes: { 'attribute:might': 12, 'attribute:wits': 10 } },
      ],
    },
  ],
}
const withAdjustment = () => {
  const document = stored({ ancestry: 'ancestry:troll' }, ['test.scores'])
  return { ...document, decisions: { ...document.decisions, adjust: { mode: 'chosen', value: { decrease: 'attribute:wits', increase: 'attribute:might' } } } }
}
const fetch = async (url: string) => ({ ok: url in files, status: url in files ? 200 : 404, json: async () => files[url] })

function stored(decisions: Record<string, string | number> = {}, order = ['test.core']) {
  return {
    schema: 1,
    id: 'c1',
    contentVersion: '0.0.0',
    revision: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    sources: { order },
    decisions: Object.fromEntries(Object.entries(decisions).map(([key, value]) => [key, { mode: 'chosen', value }])),
    text: {},
    log: [],
  }
}

const sessions: { current?: CharacterSession } = {}
function setup(
  options: { document?: unknown; failGet?: boolean; failSave?: boolean; holdSave?: boolean; lastStep?: string; random?: () => number } = {},
) {
  const document = 'document' in options ? options.document : stored()
  const control = { failSave: options.failSave ?? false, release: () => {}, hold: () => {} }
  // `holdSave`: a gravação fica pendente até `control.release()`, como um IndexedDB lento (DEF-003). `control.hold()`
  // retém de novo as gravações seguintes, para reter só a que interessa (C15), como a nova tentativa (DEF-011, DEF-012).
  let held = Promise.resolve()
  control.hold = () => void (held = new Promise<void>((resolve) => (control.release = resolve)))
  if (options.holdSave) control.hold()
  // Cada gravação bem-sucedida fica registrada, para conferir o que foi gravado (e o que não foi).
  const saved: { decisions: Record<string, { value: unknown }> }[] = []
  const repository: Repository = {
    list: async () => [],
    get: async () => {
      if (options.failGet) throw new DOMException('blocked', 'UnknownError')
      return document as never
    },
    save: vi.fn(async (doc) => {
      await held
      if (control.failSave) throw new Error('quota exceeded')
      saved.push(structuredClone(doc))
    }),
    delete: async () => undefined,
  }
  const steps = new Map(options.lastStep ? [['c1', options.lastStep]] : [])
  const lastStep = {
    get: (id: string) => steps.get(id),
    set: (id: string, slug: string) => void steps.set(id, slug),
    forget: () => undefined,
  }
  const session = createCharacterSession({
    repository,
    loadRules: createRulesLoader({ baseUrl: '/', fetch }),
    lastStep,
    ...(options.random && { random: options.random }),
  })
  sessions.current = session
  return { session, control, repository, saved }
}

vi.mock('../../app', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../app')>()),
  app: { createSession: () => sessions.current! },
}))

const renderBuilder = (step = 'ancestry') => render(<Builder route={{ id: 'c1', step }} />)
/** Os textos dos itens de uma lista, na ordem. */
const items = (list: HTMLElement) => within(list).getAllByRole('listitem').map((item) => item.textContent)

describe('Builder states', () => {
  afterEach(cleanup)

  // AC-11: cada razão de falha do `open` mostra a mensagem dela (ui-design §Textos), nunca "Loading…", e nada é gravado.
  const openFailures: [string, Parameters<typeof setup>[0], RegExp][] = [
    ['FR-HELP-005: a repository that rejects shows the storage-unavailable message', { failGet: true }, /^This browser didn't let the generator read your saved characters\. Nothing was changed\./],
    ['FR-HELP-005: a character that is not saved shows the not-found message', { document: undefined }, /^This character isn't saved in this browser\./],
    [
      'FR-HELP-005: a document saved by the skeleton shows the unreadable message',
      { document: { ...stored(), name: '', level: 0, text: undefined } },
      /^This character was saved by an earlier version of the generator and can't be opened\./,
    ],
    ['FR-HELP-004: a pack that does not load shows the pack-load-failed message', { document: stored({}, ['test.missing']) }, /^The rules this character uses couldn't be loaded\. Nothing was changed\./],
    [
      'FR-HELP-004: rules the engine refuses (an id in two books) show the pack-load-failed message',
      { document: stored({}, ['test.core', 'test.clash']) },
      /^The rules this character uses couldn't be loaded\. Nothing was changed\./,
    ],
  ]
  it.each(openFailures)('%s, never "Loading…", and saves nothing', async (_, options, message) => {
    const { repository } = setup(options)
    renderBuilder()
    expect((await screen.findByRole('alert')).textContent).toMatch(message)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe("Can't open this character")
    expect(screen.getByRole('link', { name: 'Back to My characters' })).toBeTruthy()
    expect(screen.queryByText(/Loading/)).toBeNull()
    expect(screen.queryByRole('navigation', { name: 'Creation steps' })).toBeNull()
    expect(repository.save).not.toHaveBeenCalled()
  })

  it('FR-CHAR-010: a failed save shows the warning, keeps the choice on screen, and "Try again" calls retrySave', async () => {
    const { session, control, saved } = setup({ failSave: true })
    const retrySave = vi.spyOn(session, 'retrySave')
    renderBuilder()
    await userEvent.click(await screen.findByRole('radio', { name: 'Troll' }))
    await userEvent.click(screen.getByRole('button', { name: 'Choose Troll' }))

    expect((await screen.findByRole('alert')).textContent).toMatch(/Your last choice wasn't saved/)
    expect(screen.getByRole('radio', { name: 'Troll, your choice' })).toBeTruthy()
    expect(saved).toEqual([])

    control.failSave = false
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(retrySave).toHaveBeenCalledOnce()
    await vi.waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
    // "Try again" grava o estado que está na tela: a escolha do Troll.
    expect(saved).toHaveLength(1)
    expect(saved[0].decisions).toEqual({ ancestry: { mode: 'chosen', value: 'ancestry:troll', logged: 1 } })
    expect(screen.getByRole('radio', { name: 'Troll, your choice' })).toBeTruthy()
  })

  it('DEF-018 FR-CHAR-010: the save-failed alert says the choice is lost on leaving the screen or closing the page', async () => {
    setup({ failSave: true })
    renderBuilder()
    await userEvent.click(await screen.findByRole('radio', { name: 'Troll' }))
    await userEvent.click(screen.getByRole('button', { name: 'Choose Troll' }))
    const alert = await screen.findByRole('alert')
    // ui-design da FEAT-007, Textos (emenda de 2026-11-26): sair do construtor dentro do app também perde a escolha.
    expect(within(alert).getByText(/^Your last choice wasn't saved/).textContent).toBe(
      "Your last choice wasn't saved. It's still on screen, but it will be lost if you leave this screen or close the page.",
    )
  })

  /** Escolhe o Troll com a gravação falhando e prepara a nova tentativa: a próxima gravação dá certo, mas retida. */
  async function failThenHoldRetry() {
    const result = setup({ failSave: true })
    renderBuilder()
    await userEvent.click(await screen.findByRole('radio', { name: 'Troll' }))
    await userEvent.click(screen.getByRole('button', { name: 'Choose Troll' }))
    const alert = await screen.findByRole('alert')
    result.control.failSave = false
    result.control.hold()
    return { ...result, alert, tryAgain: within(alert).getByRole('button', { name: 'Try again' }) }
  }

  it('FR-CHAR-010 (DEF-011): during the retry, "Try again" shows the decorative spinner before its label', async () => {
    const { control, saved, tryAgain } = await failThenHoldRetry()
    expect(tryAgain.querySelector('svg')).toBeNull()

    await userEvent.click(tryAgain)
    // design.md §4, loading (E7); ui-design da FEAT-007, save-failed: o botão fica em loading durante a nova tentativa.
    const spinner = tryAgain.querySelector('svg')
    expect(spinner).not.toBeNull()
    expect(spinner?.getAttribute('aria-hidden')).toBe('true')
    expect(spinner?.classList.contains('icon--sm')).toBe(true)
    expect(tryAgain.firstElementChild).toBe(spinner)
    expect(tryAgain.textContent).toBe('Try again')
    expect(saved).toEqual([])

    // Uma nova tentativa que falha deixa o alerta e o botão sem o spinner.
    control.failSave = true
    control.release()
    await vi.waitFor(() => expect(tryAgain.querySelector('svg')).toBeNull())
    expect(screen.getByRole('alert')).toBeTruthy()
    expect(tryAgain.isConnected).toBe(true)
  })

  it('NFR-ACC-001 (DEF-012): when the retry succeeds with the focus on "Try again", the focus goes to the step h1', async () => {
    const { control, saved, tryAgain } = await failThenHoldRetry()
    await userEvent.click(tryAgain)
    expect(document.activeElement).toBe(tryAgain)

    control.release()
    await vi.waitFor(() => expect(saved).toHaveLength(1))
    await vi.waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }))
  })

  it('NFR-ACC-001 (DEF-012): when the person tabs out of the alert during the retry, its success leaves the focus where they put it', async () => {
    const { control, saved, alert, tryAgain } = await failThenHoldRetry()
    await userEvent.click(tryAgain)
    await userEvent.tab()
    const outside = document.activeElement
    expect(outside).not.toBe(document.body)
    expect(alert.contains(outside)).toBe(false)

    control.release()
    await vi.waitFor(() => expect(saved).toHaveLength(1))
    await vi.waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
    await act(async () => {}) // a continuação da nova tentativa roda e a tela é atualizada
    expect(document.activeElement).toBe(outside)
  })

  it('NFR-ACC-001 (DEF-003): after "Choose", the focus goes to the detail title as soon as the choice is on screen, without waiting for the save', async () => {
    const { control, saved } = setup({ holdSave: true })
    renderBuilder()
    await userEvent.click(await screen.findByRole('radio', { name: 'Troll' }))
    await userEvent.click(screen.getByRole('button', { name: 'Choose Troll' }))

    // A escolha já está na tela, e a gravação continua pendente (technical-design da FEAT-007, D11).
    expect(screen.getByRole('radio', { name: 'Troll, your choice' })).toBeTruthy()
    const title = screen.getByRole('heading', { level: 2, name: 'Troll' })
    await vi.waitFor(() => expect(document.activeElement).toBe(title))
    expect(saved).toEqual([])

    control.release()
    await vi.waitFor(() => expect(saved).toHaveLength(1))
    expect(document.activeElement).toBe(title)
  })

  it('FR-FLOW-014 (DEF-005): a slow save of "Choose" does not clear the preview of another card opened meanwhile', async () => {
    const { session, control, saved } = setup({ holdSave: true })
    renderBuilder()
    await userEvent.click(await screen.findByRole('radio', { name: 'Troll' }))
    await userEvent.click(screen.getByRole('button', { name: 'Choose Troll' }))
    expect(screen.getByRole('radio', { name: 'Troll, your choice' })).toBeTruthy()

    // Com a gravação ainda pendente, a pessoa abre a prévia de outro cartão.
    await userEvent.click(screen.getByRole('radio', { name: 'Gnome' }))
    expect(screen.getByRole('button', { name: 'Choose Gnome' })).toBeTruthy()

    control.release()
    await vi.waitFor(() => expect(saved).toHaveLength(1))
    await vi.waitFor(() => expect(session.getSnapshot()).toMatchObject({ save: 'saved' }))
    await act(async () => {}) // a continuação do "Choose" roda e a tela é atualizada
    expect(screen.getByRole('button', { name: 'Choose Gnome' })).toBeTruthy()
  })

  it('FR-FLOW-014 (DEF-006): a slow save of "Choose" does not clear a new preview of the same card, opened after another choice', async () => {
    const { session, control, saved } = setup({ holdSave: true })
    renderBuilder()
    await userEvent.click(await screen.findByRole('radio', { name: 'Troll' }))
    await userEvent.click(screen.getByRole('button', { name: 'Choose Troll' }))
    expect(screen.getByRole('radio', { name: 'Troll, your choice' })).toBeTruthy()

    // Com a gravação do Troll pendente, a pessoa escolhe o Gnome e abre de novo a prévia do Troll.
    await userEvent.click(screen.getByRole('radio', { name: 'Gnome' }))
    await userEvent.click(screen.getByRole('button', { name: 'Choose Gnome' }))
    expect(screen.getByRole('radio', { name: 'Gnome, your choice' })).toBeTruthy()
    await userEvent.click(screen.getByRole('radio', { name: 'Troll' }))
    expect(screen.getByRole('button', { name: 'Choose Troll' })).toBeTruthy()

    control.release()
    await vi.waitFor(() => expect(saved).toHaveLength(2))
    await vi.waitFor(() => expect(session.getSnapshot()).toMatchObject({ save: 'saved' }))
    await act(async () => {}) // as continuações dos dois "Choose" rodam e a tela é atualizada
    expect(screen.getByRole('button', { name: 'Choose Troll' })).toBeTruthy()
  })

  it('FR-STEP-005, FR-CHG-001, FR-CHG-009: a switch with a decided dependent opens the impact dialog with it set aside; Keep current keeps the character, with the preview open (switch-kept)', async () => {
    const { session, repository } = setup({ document: stored({ ancestry: 'ancestry:gnome', 'ancestry=gnome/stature': 1 }) })
    renderBuilder()
    await userEvent.click(await screen.findByRole('radio', { name: 'Troll' }))
    await userEvent.click(screen.getByRole('button', { name: 'Choose Troll' }))

    // No lugar do aviso, o diálogo de impacto, com a Stature em "set aside".
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('heading', { level: 2 }).textContent).toBe('Switch from Gnome to Troll?')
    expect(items(within(dialog).getByRole('list', { name: 'Will be set aside' }))).toEqual(['Stature: 1'])
    expect(screen.queryByRole('status')).toBeNull()

    await userEvent.click(within(dialog).getByRole('button', { name: 'Keep current ancestry' }))
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    // switch-kept: a prévia continua aberta, com o Troll marcado em prévia; o Gnome continua a escolha, sem estar marcado.
    expect((screen.getByRole('radio', { name: 'Troll' }) as HTMLInputElement).checked).toBe(true)
    expect((screen.getByRole('radio', { name: 'Gnome, your choice' }) as HTMLInputElement).checked).toBe(false)
    // "Choose Troll" continua na tela e recebe o foco de volta.
    await vi.waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Choose Troll' })))
    // A Stature continua decidida, e nada foi gravado.
    const ready = session.getSnapshot() as Extract<ReturnType<typeof session.getSnapshot>, { status: 'ready' }>
    expect(ready.view.slots.find((slot) => slot.key === 'ancestry=gnome/stature')).toMatchObject({ decided: true, value: 1 })
    expect(repository.save).not.toHaveBeenCalled()
  })

  it('FR-STEP-009: the optional adjustment slot is not shown as pending in the step', async () => {
    setup({ document: stored({ ancestry: 'ancestry:troll' }, ['test.adjust']) })
    renderBuilder('traits')
    // A etapa tem tela própria (T6): o ajuste aparece como opcional, não como pendência.
    const card = (await screen.findByRole('heading', { name: 'Score adjustment' })).closest('section')!
    expect(within(card).getByText('Optional. You can make it once.')).toBeTruthy()
    // Nem o contador do cabeçalho a trata como pendência (ui-design, Contadores).
    expect(screen.getByText('Nothing required')).toBeTruthy()
    expect(screen.queryByText(/^\d+ open$/)).toBeNull()
    expect(screen.queryByText(/It stays in Open decisions/)).toBeNull()
    expect(screen.getByRole('heading', { name: 'Open decisions · 0' })).toBeTruthy()
  })
})

describe('Attributes step', () => {
  afterEach(cleanup)

  it('FR-STEP-010: a second adjustment is refused and the step offers to undo the current one', async () => {
    const { session, repository } = setup({ document: withAdjustment() })
    const decide = vi.spyOn(session, 'decide')
    renderBuilder('scores')
    const raise = await screen.findByRole('radiogroup', { name: 'Raise one attribute by 1' })
    const lower = screen.getByRole('radiogroup', { name: 'Lower another attribute by 1' })
    const radio = (group: HTMLElement, name: string) => within(group).getByRole('radio', { name }) as HTMLInputElement

    await userEvent.click(radio(raise, 'Wits'))
    await userEvent.click(radio(lower, 'Might'))
    expect(decide).not.toHaveBeenCalled()
    expect(radio(raise, 'Might').checked).toBe(true)
    expect(radio(lower, 'Wits').checked).toBe(true)
    expect(screen.getByText('Applied: Might +1, Wits −1.')).toBeTruthy()
    const reason = screen.getByText('To change it, undo the current adjustment first.')
    expect(raise.getAttribute('aria-describedby')).toBe(reason.id)
    expect(lower.getAttribute('aria-describedby')).toBe(reason.id)
    expect(screen.getByRole('button', { name: 'Undo adjustment' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Apply adjustment' })).toBeNull()
    expect(repository.save).not.toHaveBeenCalled()
  })

  const card = () => screen.getByRole('heading', { level: 2, name: 'Score adjustment' }).closest('section')!
  const groupRadio = (group: string, name: string) =>
    within(screen.getByRole('radiogroup', { name: group })).getByRole('radio', { name }) as HTMLInputElement
  async function applyMightOverWits() {
    await userEvent.click(groupRadio('Raise one attribute by 1', 'Might'))
    await userEvent.click(groupRadio('Lower another attribute by 1', 'Wits'))
    await userEvent.click(screen.getByRole('button', { name: 'Apply adjustment' }))
  }
  async function settled(session: CharacterSession, saved: unknown[], count: number) {
    await vi.waitFor(() => expect(saved).toHaveLength(count))
    await vi.waitFor(() => expect(session.getSnapshot()).toMatchObject({ save: 'saved' }))
    await act(async () => {}) // as continuações dos comandos rodam e a tela é atualizada
    await nextFrame()
  }

  it('NFR-ACC-001 (DEF-008): after Apply, the focus goes to the status line as soon as the adjustment is on screen, and a slow save does not pull it back', async () => {
    const { session, control, saved } = setup({ document: stored({ ancestry: 'ancestry:troll' }, ['test.scores']), holdSave: true })
    renderBuilder('scores')
    await screen.findByRole('heading', { name: 'Score adjustment' })
    await applyMightOverWits()

    // O ajuste já está na tela e a gravação continua pendente: o foco vai à linha de estado (ui-design, applied).
    const status = screen.getByText('Applied: Might +1, Wits −1.')
    await vi.waitFor(() => expect(document.activeElement).toBe(status))
    expect(saved).toEqual([])

    // Antes de a gravação terminar, a pessoa abre a composição de Might.
    const might = within(screen.getByRole('main')).getByRole('button', { name: 'Might 13 Modifier +3' })
    await userEvent.click(might)
    expect(document.activeElement).toBe(might)

    control.release()
    await settled(session, saved, 1)
    expect(document.activeElement).toBe(might)
  })

  it('FR-STEP-011 (DEF-008): undoing during a slow save of Apply shows the empty card, and a new choice survives that save', async () => {
    const { session, control, saved } = setup({ document: stored({ ancestry: 'ancestry:troll' }, ['test.scores']), holdSave: true })
    renderBuilder('scores')
    await screen.findByRole('heading', { name: 'Score adjustment' })
    await applyMightOverWits()
    await userEvent.click(screen.getByRole('button', { name: 'Undo adjustment' }))

    // Desfeito, o card volta ao default (ui-design, undone): nada marcado e sem prévia.
    expect(groupRadio('Raise one attribute by 1', 'Might').checked).toBe(false)
    expect(groupRadio('Lower another attribute by 1', 'Wits').checked).toBe(false)
    expect(within(card()).queryByText(/If you apply this adjustment/i)).toBeNull()

    await userEvent.click(groupRadio('Raise one attribute by 1', 'Wits'))
    control.release()
    await settled(session, saved, 2)
    expect(groupRadio('Raise one attribute by 1', 'Wits').checked).toBe(true)
  })

  it('NFR-ACC-001 (DEF-009): after Undo, the focus and the announcement come as soon as the card is back, and a slow save does not pull the focus back', async () => {
    const { session, control, saved } = setup({ document: withAdjustment(), holdSave: true })
    renderBuilder('scores')
    await screen.findByRole('heading', { name: 'Score adjustment' })
    await userEvent.click(screen.getByRole('button', { name: 'Undo adjustment' }))

    // O card já voltou ao default e a gravação continua pendente (ui-design, undone).
    const title = screen.getByRole('heading', { level: 2, name: 'Score adjustment' })
    await vi.waitFor(() => expect(document.activeElement).toBe(title))
    expect(within(card()).getByRole('status').textContent).toBe('Adjustment undone.')
    expect(saved).toEqual([])

    // Antes de a gravação terminar, a pessoa escolhe o atributo que sobe.
    const wits = groupRadio('Raise one attribute by 1', 'Wits')
    await userEvent.click(wits)
    expect(document.activeElement).toBe(wits)

    control.release()
    await settled(session, saved, 1)
    expect(document.activeElement).toBe(wits)
  })

  it('FR-STEP-011 (DEF-009): a new adjustment applied during a slow save of Undo is not announced as undone', async () => {
    const { session, control, saved } = setup({ document: withAdjustment(), holdSave: true })
    renderBuilder('scores')
    await screen.findByRole('heading', { name: 'Score adjustment' })
    await userEvent.click(screen.getByRole('button', { name: 'Undo adjustment' }))
    await applyMightOverWits()
    expect(screen.getByText('Applied: Might +1, Wits −1.')).toBeTruthy()

    control.release()
    await settled(session, saved, 2)
    expect(within(card()).getByRole('status').textContent).toBe('')
  })

  /** A gravação retida falha ao ser liberada: o alerta do save-failed aparece e as continuações rodam. */
  async function failed(session: CharacterSession, control: { release: () => void }) {
    control.release()
    expect((await screen.findByRole('alert')).textContent).toMatch(/Your last choice wasn't saved/)
    await vi.waitFor(() => expect(session.getSnapshot()).toMatchObject({ save: 'failed' }))
    await act(async () => {}) // as continuações dos comandos rodam e a tela é atualizada
    await nextFrame()
  }

  it('FR-CHAR-010, NFR-ACC-001 (FEAT-008): when the save of Apply fails, the alert shows, the adjustment stays, and the focus stays where the person put it', async () => {
    const { session, control, saved } = setup({ document: stored({ ancestry: 'ancestry:troll' }, ['test.scores']), holdSave: true, failSave: true })
    renderBuilder('scores')
    await screen.findByRole('heading', { name: 'Score adjustment' })
    await applyMightOverWits()

    // Na entrada de applied, o foco vai à linha de estado (ui-design, applied), com a gravação pendente.
    const status = screen.getByText('Applied: Might +1, Wits −1.')
    await vi.waitFor(() => expect(document.activeElement).toBe(status))
    expect(saved).toEqual([])

    // A pessoa move o foco antes de a gravação falhar.
    const might = within(screen.getByRole('main')).getByRole('button', { name: 'Might 13 Modifier +3' })
    await userEvent.click(might)
    expect(document.activeElement).toBe(might)

    // Na falha, só aparece o alerta: o ajuste continua na tela e o foco não se move (ui-design, applied e save-failed).
    await failed(session, control)
    expect(saved).toEqual([])
    expect(screen.getByText('Applied: Might +1, Wits −1.')).toBeTruthy()
    expect(groupRadio('Raise one attribute by 1', 'Might').checked).toBe(true)
    expect(groupRadio('Lower another attribute by 1', 'Wits').checked).toBe(true)
    expect(screen.getByRole('button', { name: 'Undo adjustment' })).toBeTruthy()
    expect(document.activeElement).toBe(might)
  })

  it('FR-CHAR-010, NFR-ACC-001 (FEAT-008): when the save of Undo fails, the alert shows, the card stays undone, the focus stays on the segment, and nothing is announced again', async () => {
    const { session, control, saved } = setup({ document: withAdjustment(), holdSave: true, failSave: true })
    renderBuilder('scores')
    await screen.findByRole('heading', { name: 'Score adjustment' })
    await userEvent.click(screen.getByRole('button', { name: 'Undo adjustment' }))

    // Na entrada de undone, o h2 focado e o anúncio (ui-design, undone), com a gravação pendente.
    const title = screen.getByRole('heading', { level: 2, name: 'Score adjustment' })
    await vi.waitFor(() => expect(document.activeElement).toBe(title))
    const region = within(card()).getByRole('status')
    expect(region.textContent).toBe('Adjustment undone.')
    expect(saved).toEqual([])

    // A pessoa clica num segmento de "Raise" antes de a gravação falhar.
    const wits = groupRadio('Raise one attribute by 1', 'Wits')
    await userEvent.click(wits)
    expect(document.activeElement).toBe(wits)
    const before = region.textContent

    // Na falha, só aparece o alerta: o card continua sem o ajuste, o foco fica no segmento e a região não muda.
    await failed(session, control)
    expect(saved).toEqual([])
    expect(screen.queryByText(/^Applied:/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Undo adjustment' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Apply adjustment' })).toBeTruthy()
    expect(groupRadio('Raise one attribute by 1', 'Might').checked).toBe(false)
    expect(groupRadio('Raise one attribute by 1', 'Wits').checked).toBe(true)
    expect(document.activeElement).toBe(wits)
    expect(region.textContent).toBe(before)
  })

  it('FR-CALC-002, FR-CALC-007: the composition lists the adjustment and the limit, and the total is their sum', async () => {
    setup({ document: withAdjustment() })
    renderBuilder('scores')
    await screen.findByRole('heading', { name: 'Score adjustment' })
    const main = screen.getByRole('main')
    // As linhas do value-composition aberto da linha do gatilho.
    const lines = (trigger: HTMLElement) =>
      within(trigger.closest('li')!.querySelector<HTMLElement>('.value-composition:not([hidden])')!)
        .getAllByRole('listitem')
        .map((item) => item.textContent)

    const might = within(main).getByRole('button', { name: 'Might 13 Modifier +3' })
    await userEvent.click(might)
    expect(lines(might)).toEqual(['Troll starting score12', 'Score adjustment+1', 'Might13'])

    // O nome vem do conteúdo: nome, valor e linha de fórmula com o limite (WCAG 2.5.3; ui-design, emenda da T8).
    const power = within(main).getByRole('button', { name: 'Power 25 Might + Might, maximum 25' })
    await userEvent.click(power)
    expect(lines(power)).toEqual([
      'Standard rule: Might + Might26',
      'Capped at 25−1',
      'Power25',
    ])
  })
})

// O construtor pela rota do hash, como no `App`: a navegação dentro do app passa por `hashchange`.
function Routed() {
  const route = useRoute()
  return route.name === 'builder' ? <Builder route={route} /> : null
}
async function goTo(hash: string) {
  if (window.location.hash === hash) return
  const changed = new Promise((resolve) => window.addEventListener('hashchange', resolve, { once: true }))
  window.location.hash = hash
  await changed
}
const nextFrame = () => act(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())))
const stepTitle = (name: string) => screen.findByRole('heading', { level: 1, name })

describe('Builder: last step, name and focus', () => {
  afterEach(cleanup)

  it('FR-CHAR-007: opening without a step, with a last step saved, goes to that step', async () => {
    setup({ document: stored({ ancestry: 'ancestry:troll' }), lastStep: 'traits' })
    await goTo('#/')
    await goTo('#/characters/c1')
    render(<Routed />)
    await stepTitle('Traits')
    expect(window.location.hash).toBe('#/characters/c1/traits')
  })

  it('FR-CHAR-007: each step shown is recorded with visit', async () => {
    const { session } = setup({ document: stored({ ancestry: 'ancestry:troll' }) })
    const visit = vi.spyOn(session, 'visit')
    await goTo('#/characters/c1/ancestry')
    render(<Routed />)
    await stepTitle("What is your character's ancestry?")
    await userEvent.click(screen.getByRole('button', { name: 'Next: Traits' }))
    await stepTitle('Traits')
    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
    await stepTitle("What is your character's ancestry?")
    expect(visit.mock.calls.map(([slug]) => slug)).toEqual(['ancestry', 'traits', 'ancestry'])
  })

  it('FR-CHAR-011: a name of only spaces shows "Unnamed character" in the header', async () => {
    setup({ document: { ...stored(), text: { name: '   ' } } })
    renderBuilder()
    await stepTitle("What is your character's ancestry?")
    const banner = screen.getByRole('banner')
    expect(within(banner).getAllByText(/^Unnamed character/).length).toBeGreaterThan(0)
    expect(banner.textContent).not.toMatch(/ {3}/)
  })

  it('FR-CHAR-011: a defined name shows in the header', async () => {
    setup({ document: { ...stored(), text: { name: 'Liliana' } } })
    renderBuilder()
    await stepTitle("What is your character's ancestry?")
    const banner = screen.getByRole('banner')
    expect(within(banner).getAllByText(/^Liliana/).length).toBeGreaterThan(0)
    expect(within(banner).queryByText(/Unnamed character/)).toBeNull()
  })

  it('FR-FLOW-007: after Next, the focus is on the h1 of the new step', async () => {
    setup({ document: stored({ ancestry: 'ancestry:troll' }) })
    await goTo('#/characters/c1/ancestry')
    render(<Routed />)
    await stepTitle("What is your character's ancestry?")
    await userEvent.click(screen.getByRole('button', { name: 'Next: Traits' }))
    const title = await stepTitle('Traits')
    await nextFrame()
    expect(document.activeElement).toBe(title)
    expect(title.getAttribute('tabindex')).toBe('-1')
  })

  it('FR-CHAR-007: arriving through "Continue" (a route without a step) goes to the resolved step with the focus on its h1', async () => {
    setup({ document: stored({ ancestry: 'ancestry:troll' }), lastStep: 'traits' })
    await goTo('#/')
    await goTo('#/characters/c1')
    render(<Routed />)
    const title = await stepTitle('Traits')
    await nextFrame()
    expect(window.location.hash).toBe('#/characters/c1/traits')
    expect(document.activeElement).toBe(title)
  })

  it('FR-FLOW-011: with ?slot=, the focus stays on the slot, not on the h1', async () => {
    setup({ document: stored({ ancestry: 'ancestry:gnome' }) })
    await goTo('#/')
    await goTo('#/characters/c1/ancestry?slot=ancestry%3Dgnome%2Fstature')
    render(<Routed />)
    await stepTitle("What is your character's ancestry?")
    await nextFrame()
    const slot = document.getElementById(slotElementId('ancestry=gnome/stature'))
    expect(slot).not.toBeNull()
    expect(document.activeElement).toBe(slot)
  })
})

// FEAT-009 (SCR-WEB-009): pacote fictício com tabelas. O Gnome concede a Stature na Ancestry e cinco tabelas na Story.
// Age: 3d6 com uma entrada de página própria; Fate: 3d6 de regime `roll`; Omen: 3d6+1 de regime `roll`; Past: d6 com
// um efeito fixo na 5-6 e um efeito de dado na 4; Foe: d20 de regime `choice`, com entidades. O Troll não concede nada.
files['/packs/test.tables.json'] = {
  format: 1,
  id: 'test.tables',
  name: 'Test Tables',
  abbr: 'TT',
  layer: 'core',
  published: '2001',
  components: [
    {
      id: 'base',
      type: 'adds',
      default: 'on',
      items: [
        { id: 'procedure:test', steps: ['step:ancestry', 'step:story'] },
        { id: 'step:ancestry', name: 'Ancestry', page: 1, regime: 'choice', slots: { ancestry: { kind: 'choose-entity', of: 'ancestry' } } },
        { id: 'step:story', name: 'Story', page: 11, regime: 'roll-or-choose', requires: ['step:ancestry'] },
        { id: 'attribute:might', name: 'Might', page: 3, modifier: { add: [{ ref: 'self' }, -10] } },
        { id: 'characteristic:stature', name: 'Stature', page: 3 },
        { id: 'characteristic:madness', name: 'Madness', page: 3, formula: 0 },
        { id: 'creature-type:wolf', name: 'Wolves', page: 7 },
        { id: 'creature-type:bear', name: 'Bears', page: 7 },
        { id: 'table:gnome-age', name: 'Gnome Age', page: 7, dice: { count: 3, sides: 6 }, regime: 'roll-or-choose', entries: { '3-7': {}, '8-12': { page: 8 }, '13-18': {} } },
        { id: 'table:gnome-fate', name: 'Gnome Fate', page: 7, dice: { count: 3, sides: 6 }, regime: 'roll', entries: { '3-10': {}, '11-18': {} } },
        { id: 'table:gnome-omen', name: 'Gnome Omen', page: 7, dice: { count: 3, sides: 6, modifier: 1 }, regime: 'roll', entries: { '4-11': {}, '12-19': {} } },
        {
          id: 'table:gnome-past',
          name: 'Gnome Past',
          page: 7,
          dice: { count: 1, sides: 6 },
          regime: 'roll-or-choose',
          entries: {
            '1-3': {},
            '4': { effects: { madness: { target: 'characteristic:madness', add: { dice: { count: 1, sides: 6 } } } } },
            '5-6': { effects: { madness: { target: 'characteristic:madness', add: 1 } } },
          },
        },
        {
          id: 'table:gnome-foe',
          name: 'Gnome Foe',
          page: 7,
          dice: { count: 1, sides: 20 },
          regime: 'choice',
          entries: { '1-10': { entity: 'creature-type:wolf' }, '11-20': { entity: 'creature-type:bear' } },
        },
        {
          id: 'ancestry:gnome',
          name: 'Gnome',
          page: 5,
          attributes: { 'attribute:might': 8 },
          characteristics: { 'characteristic:stature': { ref: 'grant:stature' } },
          grants: {
            stature: { kind: 'choose-value', step: 'step:ancestry', target: 'characteristic:stature', options: [0.5, 1] },
            age: { kind: 'table', step: 'step:story', table: 'table:gnome-age' },
            fate: { kind: 'table', step: 'step:story', table: 'table:gnome-fate' },
            omen: { kind: 'table', step: 'step:story', table: 'table:gnome-omen' },
            past: { kind: 'table', step: 'step:story', table: 'table:gnome-past' },
            foe: { kind: 'table', step: 'step:story', table: 'table:gnome-foe' },
          },
        },
        { id: 'ancestry:troll', name: 'Troll', page: 6, attributes: { 'attribute:might': 12 } },
      ],
    },
  ],
}
const AGE = 'ancestry=gnome/age'
const MADNESS = 'ancestry=gnome/past=4/madness'
const TABLES = 'test.tables'
const CARDS = ['Gnome Age', 'Gnome Fate', 'Gnome Omen', 'Gnome Past', 'Gnome Foe']

/** O Gnome escolhido, com as decisões dadas (no formato gravado). */
function gnome(decisions: Record<string, unknown> = {}) {
  const document = stored({ ancestry: 'ancestry:gnome' }, [TABLES])
  return { ...document, decisions: { ...document.decisions, ...decisions } }
}
const chosenEntry = (value: string) => ({ mode: 'chosen', value, book: TABLES })

/** Sorteio fixo (ADR-009): devolve os valores na ordem; face de um dN = valor % N + 1. Falha se pedirem mais. */
const sequence = (values: number[]) =>
  vi.fn(() => {
    if (!values.length) throw new Error('the random source was called')
    return values.shift()!
  })

const card = (name: string) => screen.getByRole('region', { name })
const modes = (name: string) => within(card(name)).getByRole('radiogroup', { name })
const grid = (name: string) => within(card(name)).getByRole('radiogroup', { name: `${name} Choose a result.` })
const entryRadio = (name: string, entry: string) => within(grid(name)).getByRole('radio', { name: entry }) as HTMLInputElement
const resultColumn = (key: string) => document.getElementById(`${slotElementId(key)}-result`)
/** Os nomes visíveis das entradas da grade, na ordem do DOM. */
const entryNames = (name: string) => within(grid(name)).getAllByRole('radio').map((radio) => radio.closest('label')!.textContent)
/** Os textos ligados a um campo por `aria-describedby`. */
const describedBy = (element: Element) =>
  (element.getAttribute('aria-describedby') ?? '').split(' ').map((id) => document.getElementById(id)?.textContent)

async function storySettled(session: CharacterSession, saved: unknown[], count: number) {
  await vi.waitFor(() => expect(saved).toHaveLength(count))
  await vi.waitFor(() => expect(session.getSnapshot()).toMatchObject({ save: 'saved' }))
  await act(async () => {}) // as continuações dos comandos rodam e a tela é atualizada
  await nextFrame()
}

describe('Story step (tables)', () => {
  afterEach(cleanup)

  it('FR-STEP-012, FR-DEC-001, FR-DEC-002, FR-DEC-003, FR-DEC-004: one card per table, each with Roll and Choose and its regime, Write on the roll-or-choose ones; Enter result only on roll-regime tables (AC-1, AC-2)', async () => {
    setup({ document: gnome() })
    renderBuilder('story')
    await stepTitle("What is your character's story?")
    const main = screen.getByRole('main')
    expect(within(main).getByText('Step 2 of 2 · Roll, choose or write your own')).toBeTruthy()
    expect(main.querySelector('.step-header__rule')!.textContent).toBe(
      "Roll on each of your ancestry's tables, or choose the result you want. Some results change your scores: you'll see them under the result. TT p.11",
    )
    expect(within(main).getByText('0 of 5 decided')).toBeTruthy()
    expect(within(main).getByText('5 open')).toBeTruthy()
    expect(within(main).queryByText(/^Chosen /)).toBeNull()

    // Um cartão por tabela, na ordem das vagas, com o nome no h2, o dado ao lado e o selo da tabela.
    expect(within(main).getAllByRole('region').map((region) => within(region).getByRole('heading', { level: 2 }).textContent)).toEqual(CARDS)
    expect(card('Gnome Age').querySelector('.roll-card__dice')!.textContent).toBe('3d6')
    expect(card('Gnome Omen').querySelector('.roll-card__dice')!.textContent).toBe('3d6+1')
    expect(card('Gnome Foe').querySelector('.roll-card__dice')!.textContent).toBe('d20')

    const regime = (name: string) => card(name).querySelector('.roll-card__regime')!.textContent
    expect(regime('Gnome Age')).toBe('The book says to roll or choose. TT p.7')
    expect(regime('Gnome Fate')).toBe('The book says to roll. TT p.7')
    expect(regime('Gnome Foe')).toBe('The book says to choose. TT p.7')

    for (const name of CARDS) {
      const segments = within(modes(name)).getAllByRole('radio') as HTMLInputElement[]
      expect(segments.map((segment) => segment.closest('label')!.textContent)).toEqual(
        name === 'Gnome Age' || name === 'Gnome Past' ? ['Roll', 'Choose', 'Write'] : ['Roll', 'Choose'],
      )
      // O regime `choice` abre em Choose; os demais, em Roll. Em Roll, Enter result só nas tabelas de regime `roll`.
      expect(within(modes(name)).getByRole('radio', { name: name === 'Gnome Foe' ? 'Choose' : 'Roll' })).toHaveProperty('checked', true)
      await userEvent.click(within(modes(name)).getByRole('radio', { name: 'Roll' }))
      const dice = card(name).querySelector('.roll-card__dice')!.textContent
      expect(within(card(name)).getByRole('button', { name: `Roll ${dice}` })).toBeTruthy()
      const enter = within(card(name)).queryByRole('button', { name: 'Enter result' })
      expect(enter !== null, `${name}: Enter result`).toBe(name === 'Gnome Fate' || name === 'Gnome Omen')
      expect(within(card(name)).getByText('Not decided yet. Nothing else waits for it.')).toBeTruthy()
    }
  })

  it('FR-DEC-007, FR-DEC-008: Roll shows the faces, the modifier, the total, the range, the page, no effects and the no-text line, with free segments and Reroll (AC-4, AC-5)', async () => {
    const { session, saved } = setup({ document: gnome(), random: sequence([2, 4, 1]) })
    renderBuilder('story')
    await screen.findByRole('region', { name: 'Gnome Age' })
    await userEvent.click(within(card('Gnome Age')).getByRole('button', { name: 'Roll 3d6' }))

    const column = resultColumn(AGE)!
    expect(within(column).getByText('Rolled 3d6: 3 + 5 + 2 · Modifier +0 · Total 10')).toBeTruthy()
    expect(column.querySelector('.roll-result__entry')!.textContent).toBe('8–12')
    expect(within(column).getByText(/^No text added for this entry/).textContent).toBe('No text added for this entry · TT p.8')
    expect(within(column).queryByRole('list')).toBeNull()
    // Caixa de valor: o total e "rolled", fora da árvore de acessibilidade (o total já está no cálculo).
    const box = card('Gnome Age').querySelector('.roll-value')!
    expect(box.getAttribute('aria-hidden')).toBe('true')
    expect(box.textContent).toBe('10rolled')
    expect(box.querySelector('.typography-stat-lg')!.textContent).toBe('10')

    // decided-roll (ui-design da FEAT-011): segmento da decisão marcado, segmentos livres e sem motivo; no fim da coluna,
    // "Reroll 3d6" secundário no lugar do Roll; sem "Enter result", porque a Age não tem `enter` em `table.modes`.
    expect(within(modes('Gnome Age')).getByRole('radio', { name: 'Roll' })).toHaveProperty('checked', true)
    expect(modes('Gnome Age').getAttribute('aria-readonly')).toBeNull()
    expect(modes('Gnome Age').getAttribute('aria-describedby')).toBeNull()
    expect(within(column).getByRole('button', { name: 'Reroll 3d6' }).className).toContain('button-secondary')
    expect(within(card('Gnome Age')).queryByRole('button', { name: 'Roll 3d6' })).toBeNull()
    expect(within(card('Gnome Age')).queryByRole('button', { name: 'Enter result' })).toBeNull()

    await vi.waitFor(() => expect(document.activeElement).toBe(column))
    await storySettled(session, saved, 1)
    expect(saved[0].decisions[AGE]).toEqual({ mode: 'rolled', dice: [3, 5, 2], modifier: 0, total: 10, entry: '8-12', rolls: 1, book: TABLES, logged: 1 })
    expect(within(screen.getByRole('main')).getByText('1 of 5 decided')).toBeTruthy()
  })

  it('FR-DEC-012, FR-STEP-013, FR-DEC-024: Choose lists every entry by range (with the creature names), decides on click and replaces Choose with Choose (AC-1, AC-6)', async () => {
    const { session, saved } = setup({ document: gnome() })
    renderBuilder('story')
    await screen.findByRole('region', { name: 'Gnome Foe' })
    // A tabela de entidades mostra faixa e nome; as demais, faixa e página, na ordem do início da faixa.
    expect(entryNames('Gnome Foe')).toEqual(['1–10 Wolves', '11–20 Bears'])
    await userEvent.click(within(modes('Gnome Age')).getByRole('radio', { name: 'Choose' }))
    expect(entryNames('Gnome Age')).toEqual(['3–7 TT p.7', '8–12 TT p.8', '13–18 TT p.7'])
    expect(within(card('Gnome Age')).getByText('Choose a result.')).toBeTruthy()

    const middle = entryRadio('Gnome Age', '8–12 TT p.8')
    await userEvent.click(middle)
    expect(middle.checked).toBe(true)
    expect(middle.closest('label')!.querySelector('svg[aria-hidden="true"]')).not.toBeNull()
    // Sem prévia e sem foco programático: o foco fica no radio acionado.
    expect(document.activeElement).toBe(middle)
    const column = resultColumn(AGE)!
    expect(within(column).queryByText(/^Rolled/)).toBeNull()
    expect(column.querySelector('.roll-result__entry')!.textContent).toBe('8–12')
    expect(within(column).getByText(/^No text added for this entry/).textContent).toBe('No text added for this entry · TT p.8')
    expect(card('Gnome Age').querySelector('.roll-value')).toBeNull()
    // decided-choose (ui-design da FEAT-011): segmentos livres, sem a linha do motivo.
    expect(within(modes('Gnome Age')).getByRole('radio', { name: 'Choose' })).toHaveProperty('checked', true)
    expect(modes('Gnome Age').getAttribute('aria-readonly')).toBeNull()
    expect(modes('Gnome Age').getAttribute('aria-describedby')).toBeNull()
    expect(within(card('Gnome Age')).queryByText(/Rolling instead/)).toBeNull()
    await storySettled(session, saved, 1)
    expect(saved[0].decisions[AGE]).toEqual({ ...chosenEntry('8-12'), logged: 1 })
    expect(document.activeElement).toBe(middle)

    // Choose → Choose substitui (D5).
    await userEvent.click(entryRadio('Gnome Age', '13–18 TT p.7'))
    expect(entryRadio('Gnome Age', '13–18 TT p.7').checked).toBe(true)
    expect(entryRadio('Gnome Age', '8–12 TT p.8').checked).toBe(false)
    await storySettled(session, saved, 2)
    expect(saved[1].decisions[AGE]).toEqual({ ...chosenEntry('13-18'), logged: 2 })
    expect(document.activeElement).toBe(entryRadio('Gnome Age', '13–18 TT p.7'))

    // decided-choose, segmento Roll: a coluna sem caixa nem cálculo e, no fim, "Roll 3d6" (não "Reroll": o resultado na
    // tela não foi rolado).
    await userEvent.click(within(modes('Gnome Age')).getByRole('radio', { name: 'Roll' }))
    const rollColumn = resultColumn(AGE)!
    expect(rollColumn.querySelector('.roll-result__entry')!.textContent).toBe('13–18')
    expect(within(rollColumn).getByRole('button', { name: 'Roll 3d6' }).className).toContain('button-secondary')
    expect(within(card('Gnome Age')).queryByRole('button', { name: 'Reroll 3d6' })).toBeNull()
    expect(within(rollColumn).queryByText(/^Rolled/)).toBeNull()
    expect(card('Gnome Age').querySelector('.roll-value')).toBeNull()
  })

  it('FR-DEC-019, FR-DEC-020: Enter result has one field with the valid range; out of range shows it and saves nothing; entered shows the sum, the modifier and the total (AC-7)', async () => {
    const { session, saved, repository } = setup({ document: gnome() })
    const enter = vi.spyOn(session, 'enter')
    renderBuilder('story')
    await screen.findByRole('region', { name: 'Gnome Fate' })
    await userEvent.click(within(card('Gnome Fate')).getByRole('button', { name: 'Enter result' }))

    // Um campo por expressão de dado, focado ao abrir, com a faixa [count, count × sides] na ajuda (E9).
    const field = within(card('Gnome Fate')).getByLabelText('Your 3d6 roll') as HTMLInputElement
    await vi.waitFor(() => expect(document.activeElement).toBe(field))
    expect(field.getAttribute('inputmode')).toBe('numeric')
    expect(describedBy(field)).toEqual(['Add up what the dice show, without any modifier. From 3 to 18.'])
    expect(within(card('Gnome Fate')).queryByRole('button', { name: 'Roll 3d6' })).toBeNull()

    // Vazio: erro local, sem comando.
    await userEvent.click(within(card('Gnome Fate')).getByRole('button', { name: 'Use this result' }))
    expect(enter).not.toHaveBeenCalled()
    expect(describedBy(field)).toContain('Enter a value from 3 to 18.')

    // A mensagem some na próxima edição; fora da faixa, a recusa mostra a faixa válida, o campo fica com o valor e o
    // foco, e nada é gravado.
    await userEvent.type(field, '19')
    expect(describedBy(field)).not.toContain('Enter a value from 3 to 18.')
    await userEvent.keyboard('{Enter}')
    expect(enter).toHaveBeenCalledWith('ancestry=gnome/fate', 19)
    await vi.waitFor(() => expect(describedBy(field)).toContain('Enter a value from 3 to 18.'))
    expect(field.getAttribute('aria-invalid')).toBe('true')
    expect(field.value).toBe('19')
    expect(document.activeElement).toBe(field)
    expect(repository.save).not.toHaveBeenCalled()

    await userEvent.clear(field)
    await userEvent.type(field, '11')
    expect(field.getAttribute('aria-invalid')).toBeNull()
    await userEvent.click(within(card('Gnome Fate')).getByRole('button', { name: 'Use this result' }))
    const column = resultColumn('ancestry=gnome/fate')!
    expect(within(column).getByText('Entered for 3d6: 11 · Modifier +0 · Total 11')).toBeTruthy()
    expect(column.querySelector('.roll-result__entry')!.textContent).toBe('11–18')
    expect(card('Gnome Fate').querySelector('.roll-value')!.textContent).toBe('11entered')
    await vi.waitFor(() => expect(document.activeElement).toBe(column))
    await storySettled(session, saved, 1)
    expect(saved[0].decisions['ancestry=gnome/fate']).toEqual({ mode: 'entered', sum: 11, modifier: 0, total: 11, entry: '11-18', book: TABLES, logged: 1 })

    // Com modificador (3d6+1): a faixa continua [3, 18], e o total soma o modificador (D4).
    await userEvent.click(within(card('Gnome Omen')).getByRole('button', { name: 'Enter result' }))
    const omen = within(card('Gnome Omen')).getByLabelText('Your 3d6+1 roll')
    expect(describedBy(omen)).toEqual(['Add up what the dice show, without any modifier. From 3 to 18.'])
    await userEvent.type(omen, '11{Enter}')
    const omenColumn = resultColumn('ancestry=gnome/omen')!
    expect(within(omenColumn).getByText('Entered for 3d6+1: 11 · Modifier +1 · Total 12')).toBeTruthy()
    expect(omenColumn.querySelector('.roll-result__entry')!.textContent).toBe('12–19')
  })

  it('FR-DEC-019: "Cancel" closes Enter result without saving and puts the focus back on "Enter result"', async () => {
    const { session, repository } = setup({ document: gnome() })
    const enter = vi.spyOn(session, 'enter')
    renderBuilder('story')
    await screen.findByRole('region', { name: 'Gnome Fate' })
    await userEvent.click(within(card('Gnome Fate')).getByRole('button', { name: 'Enter result' }))
    await userEvent.type(within(card('Gnome Fate')).getByLabelText('Your 3d6 roll'), '12')
    await userEvent.click(within(card('Gnome Fate')).getByRole('button', { name: 'Cancel' }))

    expect(within(card('Gnome Fate')).queryByLabelText('Your 3d6 roll')).toBeNull()
    expect(within(card('Gnome Fate')).getByRole('button', { name: 'Roll 3d6' })).toBeTruthy()
    expect(document.activeElement).toBe(within(card('Gnome Fate')).getByRole('button', { name: 'Enter result' }))
    expect(enter).not.toHaveBeenCalled()
    expect(repository.save).not.toHaveBeenCalled()
  })

  it('FR-STEP-014, FR-DEC-011: an entry with a dice effect opens its roll-effect in the same card, with Roll and Enter result; Choose → Choose with it decided opens the impact dialog, and Keep leaves the grid on the current entry (AC-8)', async () => {
    const { session, saved } = setup({ document: gnome(), random: sequence([3]) })
    renderBuilder('story')
    await screen.findByRole('region', { name: 'Gnome Past' })
    await userEvent.click(within(modes('Gnome Past')).getByRole('radio', { name: 'Choose' }))

    // Efeito fixo: só o chip.
    await userEvent.click(entryRadio('Gnome Past', '5–6 TT p.7'))
    expect(within(resultColumn('ancestry=gnome/past')!).getByRole('listitem').textContent).toBe('Madness +1')
    expect(document.getElementById(slotElementId(MADNESS))).toBeNull()

    // Efeito com dado: a vaga roll-effect no cartão, aberta, com Roll e Enter result.
    await userEvent.click(entryRadio('Gnome Past', '4 TT p.7'))
    const effect = document.getElementById(slotElementId(MADNESS))!
    expect(card('Gnome Past').contains(effect)).toBe(true)
    expect(within(resultColumn('ancestry=gnome/past')!).getAllByRole('listitem')[0].textContent).toBe('Madness +1d6')
    expect(within(effect).getByText('Madness 1d6')).toBeTruthy()
    expect(within(effect).getByText('Or decide later: it stays in Open decisions.')).toBeTruthy()
    // A roll-effect aberta conta como decisão aberta da etapa (FR-DEC-011): as outras 4 tabelas e ela.
    expect(within(screen.getByRole('main')).getByText('1 of 6 decided')).toBeTruthy()
    expect(within(screen.getByRole('main')).getByText('5 open')).toBeTruthy()
    await userEvent.click(within(effect).getByRole('button', { name: 'Enter result' }))
    expect(describedBy(within(effect).getByLabelText('Your 1d6 roll'))).toEqual([
      'Add up what the dice show, without any modifier. From 1 to 6.',
    ])
    await userEvent.click(within(effect).getByRole('button', { name: 'Cancel' }))

    await userEvent.click(within(effect).getByRole('button', { name: 'Roll 1d6' }))
    const effectColumn = resultColumn(MADNESS)!
    expect(within(effectColumn).getByText('Rolled 1d6: 4 · Modifier +0 · Total 4')).toBeTruthy()
    expect(within(effectColumn).getByRole('listitem').textContent).toBe('Madness +4')
    // effect-reroll (ui-design da FEAT-011): "Reroll 1d6" e "Enter result" no lugar do motivo.
    expect(within(effectColumn).getByRole('button', { name: 'Reroll 1d6' }).className).toContain('button-secondary')
    expect(within(effectColumn).getByRole('button', { name: 'Enter result' })).toBeTruthy()
    expect(effect.querySelector('.roll-value')!.textContent).toBe('4rolled')
    expect(effect.classList.contains('subdecision--decided')).toBe(true)
    await vi.waitFor(() => expect(document.activeElement).toBe(effectColumn))
    await storySettled(session, saved, 3)
    expect(saved[2].decisions[MADNESS]).toEqual({ mode: 'rolled', dice: [4], modifier: 0, total: 4, logged: 4 })

    // replace-with-dependents: o diálogo da moldura, com a Madness em "set aside".
    const other = entryRadio('Gnome Past', '1–3 TT p.7')
    await userEvent.click(other)
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('heading', { level: 2 }).textContent).toBe('Change Gnome Past from 4 to 1–3?')
    expect(items(within(dialog).getByRole('list', { name: 'Will be set aside' }))).toEqual(['Madness 1d6: 4 · rolled'])
    await userEvent.click(within(dialog).getByRole('button', { name: 'Keep current result' }))
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    // replace-kept: a grade fica na entrada 4, a entrada acionada sem marca e com o foco, e nada é gravado.
    expect(entryRadio('Gnome Past', '4 TT p.7').checked).toBe(true)
    expect(other.checked).toBe(false)
    await vi.waitFor(() => expect(document.activeElement).toBe(other))
    expect(saved).toHaveLength(3)
  })

  it('AC-14 (FR-DEC-005): Roll shows the result before the save ends, and focus taken to another card during the save stays there', async () => {
    const { session, control, saved } = setup({ document: gnome(), random: sequence([2, 4, 1]), holdSave: true })
    renderBuilder('story')
    await screen.findByRole('region', { name: 'Gnome Age' })
    await userEvent.click(within(card('Gnome Age')).getByRole('button', { name: 'Roll 3d6' }))

    const column = resultColumn(AGE)!
    expect(within(column).getByText('Rolled 3d6: 3 + 5 + 2 · Modifier +0 · Total 10')).toBeTruthy()
    await vi.waitFor(() => expect(document.activeElement).toBe(column))
    expect(saved).toEqual([])

    const segment = within(modes('Gnome Fate')).getByRole('radio', { name: 'Choose' })
    await userEvent.click(segment)
    expect(document.activeElement).toBe(segment)

    control.release()
    await storySettled(session, saved, 1)
    expect(document.activeElement).toBe(segment)
    expect(entryNames('Gnome Fate')).toEqual(['3–10 TT p.7', '11–18 TT p.7'])
  })

  it('AC-14 (FR-DEC-024, FR-DEC-019): Choose and Enter result show the result before the save ends, without pulling the focus back when it ends', async () => {
    const { session, control, saved } = setup({ document: gnome(), holdSave: true })
    renderBuilder('story')
    await screen.findByRole('region', { name: 'Gnome Foe' })

    const wolves = entryRadio('Gnome Foe', '1–10 Wolves')
    await userEvent.click(wolves)
    expect(wolves.checked).toBe(true)
    expect(resultColumn('ancestry=gnome/foe')!.querySelector('.roll-result__entry')!.textContent).toBe('1–10 Wolves')
    expect(saved).toEqual([])

    await userEvent.click(within(card('Gnome Fate')).getByRole('button', { name: 'Enter result' }))
    await userEvent.type(within(card('Gnome Fate')).getByLabelText('Your 3d6 roll'), '7{Enter}')
    const column = resultColumn('ancestry=gnome/fate')!
    expect(within(column).getByText('Entered for 3d6: 7 · Modifier +0 · Total 7')).toBeTruthy()
    await vi.waitFor(() => expect(document.activeElement).toBe(column))
    expect(saved).toEqual([])

    // Durante a gravação, a pessoa leva o foco ao cartão da Age.
    const roll = within(card('Gnome Age')).getByRole('button', { name: 'Roll 3d6' })
    act(() => roll.focus())
    control.release()
    await storySettled(session, saved, 2)
    expect(document.activeElement).toBe(roll)
  })

  it('AC-14: a refused Enter result does not move the focus nor clear the field, also while the save of another card is pending', async () => {
    const { session, control, saved } = setup({ document: gnome(), random: sequence([2, 4, 1]), holdSave: true })
    renderBuilder('story')
    await screen.findByRole('region', { name: 'Gnome Age' })
    await userEvent.click(within(card('Gnome Age')).getByRole('button', { name: 'Roll 3d6' }))
    await vi.waitFor(() => expect(document.activeElement).toBe(resultColumn(AGE)))

    await userEvent.click(within(card('Gnome Fate')).getByRole('button', { name: 'Enter result' }))
    const field = within(card('Gnome Fate')).getByLabelText('Your 3d6 roll') as HTMLInputElement
    await vi.waitFor(() => expect(document.activeElement).toBe(field))
    await userEvent.type(field, '2{Enter}')
    await vi.waitFor(() => expect(field.getAttribute('aria-invalid')).toBe('true'))
    control.release()
    await storySettled(session, saved, 1)
    expect(document.activeElement).toBe(field)
    expect(field.value).toBe('2')
    expect(saved[0].decisions['ancestry=gnome/fate']).toBeUndefined()
  })

  // DEF-013 (design.md §4, "error", emenda D-ERR; ui-design, entering): a região `aria-live="polite"` do erro já está no
  // formulário, vazia, antes do envio; a mensagem aparece dentro dela, ligada ao campo, e o foco fica onde estava. A
  // região é capturada antes do envio e conferida por identidade depois: uma região criada junto com a mensagem não passa.
  const enterRegion = (scope: HTMLElement) => scope.querySelector<HTMLElement>('.enter-form [aria-live="polite"]')
  /** A região do formulário aberto em `scope`, já no DOM e vazia antes do envio. */
  function regionBeforeSubmit(scope: HTMLElement) {
    const region = enterRegion(scope)
    expect(region, 'aria-live="polite" region in the Enter result form').not.toBeNull()
    expect(region!.textContent).toBe('')
    return region!
  }
  async function expectAnnounced(scope: HTMLElement, region: HTMLElement, field: HTMLElement, message: string, focused: Element) {
    await vi.waitFor(() => expect(region.textContent).toBe(message))
    expect(enterRegion(scope)).toBe(region)
    // A mensagem do `aria-describedby` está dentro da região, e a região é o ancestral `aria-live` mais próximo dela.
    const error = (field.getAttribute('aria-describedby') ?? '')
      .split(' ')
      .map((id) => document.getElementById(id))
      .find((element) => element?.textContent === message)
    expect(error, 'message in aria-describedby').toBeTruthy()
    expect(error!.closest('[aria-live]')).toBe(region)
    expect(field.getAttribute('aria-invalid')).toBe('true')
    expect(document.activeElement).toBe(focused)
    await nextFrame()
    expect(document.activeElement).toBe(focused)
  }

  it('DEF-013, FR-DEC-004, FR-DEC-019, NFR-ACC-001: "Use this result" with the field empty shows the local error in the live region already in the form, with the focus kept on the button', async () => {
    const { session, repository } = setup({ document: gnome() })
    const enter = vi.spyOn(session, 'enter')
    renderBuilder('story')
    await screen.findByRole('region', { name: 'Gnome Fate' })
    await userEvent.click(within(card('Gnome Fate')).getByRole('button', { name: 'Enter result' }))
    const field = within(card('Gnome Fate')).getByLabelText('Your 3d6 roll')
    await vi.waitFor(() => expect(document.activeElement).toBe(field))
    const region = regionBeforeSubmit(card('Gnome Fate'))

    const use = within(card('Gnome Fate')).getByRole('button', { name: 'Use this result' })
    await userEvent.click(use)
    expect(enter).not.toHaveBeenCalled()
    await expectAnnounced(card('Gnome Fate'), region, field, 'Enter a value from 3 to 18.', use)
    expect(repository.save).not.toHaveBeenCalled()

    // A mensagem some na próxima edição; a região continua no formulário, vazia.
    await userEvent.type(field, '1')
    expect(enterRegion(card('Gnome Fate'))).toBe(region)
    expect(region.textContent).toBe('')
  })

  it('DEF-013, FR-STEP-014, FR-DEC-020, NFR-ACC-001: on the roll-effect, the out-of-range refusal shows in the live region already in the form, with the focus kept on "Use this result"', async () => {
    const { session, saved } = setup({ document: gnome() })
    const enter = vi.spyOn(session, 'enter')
    renderBuilder('story')
    await screen.findByRole('region', { name: 'Gnome Past' })
    await userEvent.click(within(modes('Gnome Past')).getByRole('radio', { name: 'Choose' }))
    await userEvent.click(entryRadio('Gnome Past', '4 TT p.7'))
    await storySettled(session, saved, 1)
    const effect = document.getElementById(slotElementId(MADNESS))!
    await userEvent.click(within(effect).getByRole('button', { name: 'Enter result' }))
    const field = within(effect).getByLabelText('Your 1d6 roll')
    const region = regionBeforeSubmit(effect)

    await userEvent.type(field, '7')
    const use = within(effect).getByRole('button', { name: 'Use this result' })
    await userEvent.click(use)
    expect(enter).toHaveBeenCalledWith(MADNESS, 7)
    await expectAnnounced(effect, region, field, 'Enter a value from 1 to 6.', use)
    expect((field as HTMLInputElement).value).toBe('7')
    expect(saved).toHaveLength(1)
  })

  it('DEF-013, FR-DEC-004, FR-DEC-019, NFR-ACC-001: Enter in the empty field shows the local error in the live region already in the form, with the focus kept on the field', async () => {
    const { session, repository } = setup({ document: gnome() })
    const enter = vi.spyOn(session, 'enter')
    renderBuilder('story')
    await screen.findByRole('region', { name: 'Gnome Fate' })
    await userEvent.click(within(card('Gnome Fate')).getByRole('button', { name: 'Enter result' }))
    const field = within(card('Gnome Fate')).getByLabelText('Your 3d6 roll')
    await vi.waitFor(() => expect(document.activeElement).toBe(field))
    const region = regionBeforeSubmit(card('Gnome Fate'))

    await userEvent.keyboard('{Enter}')
    expect(enter).not.toHaveBeenCalled()
    await expectAnnounced(card('Gnome Fate'), region, field, 'Enter a value from 3 to 18.', field)
    expect(repository.save).not.toHaveBeenCalled()
  })

  it('AC-14 (FR-CHAR-010): when the save of a Roll fails, the result stays and the frame alert shows', async () => {
    const { session, control, saved } = setup({ document: gnome(), random: sequence([2, 4, 1]), holdSave: true, failSave: true })
    renderBuilder('story')
    await screen.findByRole('region', { name: 'Gnome Age' })
    await userEvent.click(within(card('Gnome Age')).getByRole('button', { name: 'Roll 3d6' }))
    await vi.waitFor(() => expect(document.activeElement).toBe(resultColumn(AGE)))

    control.release()
    expect((await screen.findByRole('alert')).textContent).toMatch(/Your last choice wasn't saved/)
    await vi.waitFor(() => expect(session.getSnapshot()).toMatchObject({ save: 'failed' }))
    await act(async () => {})
    await nextFrame()
    expect(saved).toEqual([])
    expect(within(resultColumn(AGE)!).getByText('Rolled 3d6: 3 + 5 + 2 · Modifier +0 · Total 10')).toBeTruthy()
    expect(document.activeElement).toBe(resultColumn(AGE))
  })

  it('FR-FLOW-011: the ?slot= shortcut of a table focuses its card (AC-12)', async () => {
    setup({ document: gnome() })
    await goTo('#/')
    await goTo(`#/characters/c1/story?slot=${encodeURIComponent('ancestry=gnome/omen')}`)
    render(<Routed />)
    await stepTitle("What is your character's story?")
    await nextFrame()
    expect(card('Gnome Omen').id).toBe(slotElementId('ancestry=gnome/omen'))
    expect(document.activeElement).toBe(card('Gnome Omen'))
  })

  it('FR-STEP-012: a step without tables stays in the fallback', async () => {
    setup({ document: stored({ ancestry: 'ancestry:troll' }, [TABLES]) })
    renderBuilder('story')
    await stepTitle('Story')
    expect(screen.getByText("There's nothing to decide in this step yet.")).toBeTruthy()
    expect(within(screen.getByRole('main')).queryByRole('region')).toBeNull()
  })

  it('FR-STEP-012: "Decide now" groups the tables of a step in one line, with the shortcut to the first one not decided', async () => {
    setup({ document: gnome({ [AGE]: chosenEntry('3-7') }) })
    renderBuilder('ancestry')
    const row = (await screen.findByText('5 tables in Story')).closest('div')!
    expect(within(row).getByText('Gnome Age, Gnome Fate, Gnome Omen, Gnome Past, Gnome Foe')).toBeTruthy()
    expect(row.lastElementChild!.textContent).toBe('1 of 5 decided. Go to Story')
    expect(within(row).getByRole('link', { name: 'Go to Story' }).getAttribute('href')).toBe(
      `#/characters/c1/story?slot=${encodeURIComponent('ancestry=gnome/fate')}`,
    )
    // A Stature continua uma linha própria, nesta etapa.
    expect(screen.getByRole('radiogroup', { name: 'Stature' })).toBeTruthy()
  })

  it('FR-STEP-005, FR-CHG-004 (AC-11): the impact dialog of a switch sets aside the Stature and the Gnome Age result, and Keep saves nothing', async () => {
    const { repository } = setup({ document: gnome({ 'ancestry=gnome/stature': { mode: 'chosen', value: 1 }, [AGE]: chosenEntry('3-7') }) })
    renderBuilder('ancestry')
    await userEvent.click(await screen.findByRole('radio', { name: 'Troll' }))
    await userEvent.click(screen.getByRole('button', { name: 'Choose Troll' }))
    const dialog = await screen.findByRole('dialog')
    expect(items(within(dialog).getByRole('list', { name: 'Will be set aside' }))).toEqual(['Stature: 1', 'Gnome Age: 3–7 · chosen'])
    await userEvent.click(within(dialog).getByRole('button', { name: 'Keep current ancestry' }))
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(repository.save).not.toHaveBeenCalled()
  })
})


// FEAT-011 T9: diálogo de impacto (SCR-WEB-007), troca de ancestralidade (SCR-WEB-003) e aviso ao abrir (moldura).
describe('Impact dialog and open notice (FEAT-011)', () => {
  afterEach(cleanup)

  const PAST = 'ancestry=gnome/past'
  const summaryCard = () => screen.getByRole('complementary', { name: 'Summary' })
  const withStature = () => stored({ ancestry: 'ancestry:gnome', 'ancestry=gnome/stature': 1 })
  async function askForTroll() {
    await userEvent.click(await screen.findByRole('radio', { name: 'Troll' }))
    const opener = screen.getByRole('button', { name: 'Choose Troll' })
    await userEvent.click(opener)
    return { opener, dialog: await screen.findByRole('dialog') }
  }

  it('FR-CHG-003, NFR-ACC-001: the dialog is named by its title and opens with the focus on it; Tab stays inside, a click outside does not close it, and Esc is Keep (dialog-open)', async () => {
    const { session, repository } = setup({ document: withStature() })
    const keep = vi.spyOn(session, 'keep')
    renderBuilder()
    const { opener, dialog } = await askForTroll()
    const title = within(dialog).getByRole('heading', { level: 2 })
    // C9: o nome vem do título visível, por `aria-labelledby`.
    expect(dialog.getAttribute('aria-labelledby')).toBe(title.id)
    expect(dialog.hasAttribute('aria-label')).toBe(false)
    expect(screen.getByRole('dialog', { name: 'Switch from Gnome to Troll?' })).toBe(dialog)
    await vi.waitFor(() => expect(document.activeElement).toBe(title))

    // Current × New (FR-CHG-003): o nome e o selo de cada ancestralidade.
    const column = (name: string) => within(dialog).getByRole('heading', { level: 3, name }).parentElement!
    expect(column('Current').textContent).toBe('CurrentGnomeTC p.5')
    expect(column('New').textContent).toBe('NewTrollTC p.6')
    expect(within(dialog).getByText(IMPACT_D40)).toBeTruthy()

    // Foco preso no diálogo: sem a contenção, o Tab depois de Apply sairia dele (o jsdom não tem `inert`, C16).
    const keepButton = within(dialog).getByRole('button', { name: 'Keep current ancestry' })
    const apply = within(dialog).getByRole('button', { name: 'Apply new ancestry' })
    await userEvent.tab()
    expect(document.activeElement).toBe(keepButton)
    await userEvent.tab()
    expect(document.activeElement).toBe(apply)
    await userEvent.tab()
    expect(document.activeElement).toBe(keepButton)
    await userEvent.tab({ shift: true })
    expect(document.activeElement).toBe(apply)

    // O clique fora não fecha (isDismissable={false}), e a contenção devolve o foco ao diálogo no quadro seguinte. O Esc
    // só vem depois disso: com o foco ainda no `body`, ele não chega ao diálogo (a corrida do CI 44562205950).
    await userEvent.click(document.querySelector('.dialog-overlay')!)
    expect(screen.getByRole('dialog')).toBe(dialog)
    expect(keep).not.toHaveBeenCalled()
    await vi.waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true))

    // Esc é Keep: o diálogo fecha pelo snapshot, e o foco volta ao controle que o abriu.
    await userEvent.keyboard('{Escape}')
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(keep).toHaveBeenCalledOnce()
    await vi.waitFor(() => expect(document.activeElement).toBe(opener))
    expect(repository.save).not.toHaveBeenCalled()
  })

  it('FR-CHG-008, FR-CHAR-010, NFR-REL-001 (AC-17): with the saves held, the dialog opens without waiting for them, and Apply shows the new ancestry before the save ends, with the focus on the detail title and the "1 set aside" line (switch-applied)', async () => {
    const { control, saved } = setup({ document: withStature(), holdSave: true })
    renderBuilder()
    // Uma gravação anterior, retida: o diálogo abre por `pending`, sem esperar por ela.
    await userEvent.click(await screen.findByRole('radio', { name: '1/2' }))
    expect(within(summaryCard()).queryByText(/set aside$/)).toBeNull()
    const { dialog } = await askForTroll()
    expect(saved).toEqual([])

    await userEvent.click(within(dialog).getByRole('button', { name: 'Apply new ancestry' }))
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect((screen.getByRole('radio', { name: 'Troll, your choice' }) as HTMLInputElement).checked).toBe(true)
    const heading = document.getElementById('ancestry-detail-title')!
    expect(heading.textContent).toBe('Troll')
    await vi.waitFor(() => expect(document.activeElement).toBe(heading))
    expect(within(summaryCard()).getByText('1 set aside')).toBeTruthy()
    expect(saved).toEqual([])

    control.release()
    await vi.waitFor(() => expect(saved).toHaveLength(2))
    expect(saved[1].decisions['ancestry=gnome/stature']).toMatchObject({ value: 0.5, setAside: true })
    await nextFrame()
    // O fim da gravação não move o foco.
    expect(document.activeElement).toBe(heading)
  })

  it('FR-CHAR-010 (AC-17): a failed save after Apply keeps the new ancestry on screen, with the frame alert', async () => {
    const { saved } = setup({ document: withStature(), failSave: true })
    renderBuilder()
    const { dialog } = await askForTroll()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Apply new ancestry' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/Your last choice wasn't saved/)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect((screen.getByRole('radio', { name: 'Troll, your choice' }) as HTMLInputElement).checked).toBe(true)
    expect(saved).toEqual([])
  })

  it('FR-CHG-018, FR-CHG-001, FR-CHG-006: switching back restores the set-aside decision, with only "Will be restored" and the recalculated values (restore-only)', async () => {
    const document = { ...stored({ ancestry: 'ancestry:troll' }), decisions: { ancestry: { mode: 'chosen', value: 'ancestry:troll' }, 'ancestry=gnome/stature': { mode: 'chosen', value: 1, setAside: true } } }
    const { saved } = setup({ document })
    renderBuilder()
    // A abertura sem diferença não mostra aviso; a linha do resumo conta a suspensa.
    await screen.findByRole('radio', { name: 'Troll, your choice' })
    expect(screen.queryByText(NOTICE_TITLE)).toBeNull()
    expect(within(summaryCard()).getByText('1 set aside')).toBeTruthy()

    await userEvent.click(screen.getByRole('radio', { name: 'Gnome' }))
    await userEvent.click(screen.getByRole('button', { name: 'Choose Gnome' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('heading', { level: 2 }).textContent).toBe('Switch from Troll to Gnome?')
    expect(within(dialog).queryByRole('list', { name: 'Will be set aside' })).toBeNull()
    expect(within(dialog).queryByText(IMPACT_D40)).toBeNull()
    expect(items(within(dialog).getByRole('list', { name: 'Will be restored' }))).toEqual(['Stature: 1'])
    expect(items(within(dialog).getByRole('list', { name: 'Will be recalculated' }))).toEqual(['Might12 → 8', 'Stature2 → 1'])

    await userEvent.click(within(dialog).getByRole('button', { name: 'Apply new ancestry' }))
    await vi.waitFor(() => expect(saved).toHaveLength(1))
    expect(saved[0].decisions['ancestry=gnome/stature']).toEqual({ mode: 'chosen', value: 1 })
    expect(within(summaryCard()).queryByText(/set aside$/)).toBeNull()
  })

  it('FR-CHG-005, FR-CHG-006: the transitive dependent says what it depends on; a value that goes away is shown as "—"', async () => {
    setup({
      document: gnome({
        'ancestry=gnome/stature': { mode: 'chosen', value: 1 },
        [AGE]: chosenEntry('3-7'),
        [PAST]: chosenEntry('4'),
        [MADNESS]: { mode: 'rolled', dice: [4], modifier: 0, total: 4 },
      }),
    })
    renderBuilder()
    const { dialog } = await askForTroll()
    const list = within(dialog).getByRole('list', { name: 'Will be set aside' })
    const lines = within(list).getAllByRole('listitem')
    expect(lines.map((line) => line.querySelector('.decision-line > span')!.textContent)).toEqual([
      'Stature: 1',
      'Gnome Age: 3–7 · chosen',
      'Gnome Past: 4 · chosen',
      'Madness 1d6: 4 · rolled',
    ])
    // Só o dependente transitivo leva a linha "depends on", com o rótulo da vaga mãe.
    expect(lines.map((line) => line.querySelector('.decision-line__depends')?.textContent ?? null)).toEqual([null, null, null, 'depends on Gnome Past'])
    expect(items(within(dialog).getByRole('list', { name: 'Will be recalculated' }))).toEqual(['Might8 → 12', 'Stature1 → —', 'Madness4 → 0'])
  })

  it('FR-CHG-004: what stays is in a collapsed "Stays as it is" disclosure (Choose → Choose with the roll-effect decided)', async () => {
    setup({
      document: gnome({
        'ancestry=gnome/stature': { mode: 'chosen', value: 1 },
        [AGE]: chosenEntry('3-7'),
        [PAST]: chosenEntry('4'),
        [MADNESS]: { mode: 'rolled', dice: [4], modifier: 0, total: 4 },
      }),
    })
    renderBuilder('story')
    await screen.findByRole('region', { name: 'Gnome Past' })
    await userEvent.click(entryRadio('Gnome Past', '5–6 TT p.7'))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('heading', { level: 2 }).textContent).toBe('Change Gnome Past from 4 to 5–6?')
    const column = (name: string) => within(dialog).getByRole('heading', { level: 3, name }).parentElement!
    expect(column('Current').textContent).toBe('Current4ChosenMadness +1d6')
    expect(column('New').textContent).toBe('New5–6ChosenMadness +1')
    const trigger = within(dialog).getByRole('button', { name: 'Stays as it is · 3' })
    expect(trigger.closest('h3')).not.toBeNull()
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    await userEvent.click(trigger)
    expect(trigger.getAttribute('aria-expanded')).toBe('true')
    expect(within(dialog).getByText('Gnome Age:', { exact: false })).toBeTruthy()
    // Tab: o gatilho de "Stays as it is" antes das ações.
    expect(within(dialog).getAllByRole('button').map((button) => button.textContent)).toEqual(['Stays as it is · 3', 'Keep current result', 'Apply new result'])
  })

  // DEF-014 (ui-design, SCR-WEB-007, item 2; ui-design da FEAT-009, rolled, item 1). O Vitest não aplica o CSS (todo
  // `.css` importado chega vazio, inclusive com `?raw`), então o teste confere a ligação que o CSS faz: as declarações
  // `color` das regras do `builder.css`, lido do disco, cujo seletor casa com o elemento renderizado (`Element.matches`).
  /** As cores que o `builder.css` dá ao próprio elemento, na ordem do arquivo. */
  async function builderColorsOf() {
    // Caminho a partir da raiz do projeto, onde o Vitest roda (no jsdom, o `import.meta.url` não é `file:`).
    const { readFileSync } = (await import('node:fs' as string)) as { readFileSync: (path: string, encoding: 'utf8') => string }
    const builderCss = readFileSync('src/ui/styles/builder.css', 'utf8')
    // Guarda contra uma leitura vazia, que faria o teste falhar pelo motivo errado (C15).
    expect(builderCss).toMatch(/\.impact-dialog__mode\b/)
    return (element: Element) => builderColors(builderCss, element)
  }
  function builderColors(builderCss: string, element: Element) {
    const colors: string[] = []
    for (const [, selectors, body] of builderCss.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const color = /(?:^|;)\s*color:\s*([^;]+)/.exec(body)?.[1].trim()
      if (!color) continue
      for (const selector of selectors.split(',').map((part) => part.trim())) {
        // Seletores de `@keyframes` ("from", "50%") e de pseudoelementos não casam com elemento.
        if (selector.includes('::') || /^(from|to|\d+%)$/.test(selector)) continue
        if (element.matches(selector)) colors.push(color)
      }
    }
    return colors
  }
  const SECONDARY = ['var(--color-text-secondary)']

  it('DEF-014, FR-CHG-003: in the table column, the calculation and "Chosen" are in .typography-meta bound to --color-text-secondary', async () => {
    setup({ document: gnome({ [PAST]: chosenEntry('4'), [MADNESS]: { mode: 'rolled', dice: [4], modifier: 0, total: 4 } }), random: sequence([0]) })
    renderBuilder('story')
    await screen.findByRole('region', { name: 'Gnome Past' })
    await userEvent.click(within(modes('Gnome Past')).getByRole('radio', { name: 'Roll' }))
    await userEvent.click(within(resultColumn(PAST)!).getByRole('button', { name: 'Roll d6' }))
    const dialog = await screen.findByRole('dialog')
    const column = (name: string) => within(dialog).getByRole('heading', { level: 3, name }).parentElement!

    const chosen = within(column('Current')).getByText('Chosen')
    const calc = within(column('New')).getByText('Rolled d6: 1 · Modifier +0 · Total 1')
    const colorsOf = await builderColorsOf()
    for (const element of [chosen, calc]) {
      expect(element.classList.contains('typography-meta'), element.textContent!).toBe(true)
      expect(colorsOf(element), element.textContent!).toEqual(SECONDARY)
    }
  })

  it('DEF-014, FR-CHG-003: in the roll-effect column, the calculation is in .typography-meta bound to --color-text-secondary', async () => {
    // Nenhum fluxo abre o diálogo com a vaga de uma roll-effect (sem vaga filha, ela não suspende nem restaura nada;
    // DEF-014, alcance): o diálogo é renderizado direto, com o impacto calculado pelo motor sobre a sessão real.
    const { session } = setup({ document: gnome({ [PAST]: chosenEntry('4'), [MADNESS]: { mode: 'rolled', dice: [4], modifier: 0, total: 4 } }) })
    renderBuilder('story')
    await screen.findByRole('region', { name: 'Gnome Past' })
    const snapshot = session.getSnapshot()
    if (snapshot.status !== 'ready') throw new Error('the session is not ready')
    const after = { ...snapshot.document, decisions: { ...snapshot.document.decisions, [MADNESS]: { mode: 'entered', sum: 6, modifier: 0, total: 6 } } }
    const pending = { kind: 'enter' as const, key: MADNESS, impact: impact(snapshot.rules, snapshot.document, after as never, MADNESS) }
    render(<ImpactDialog pending={pending} nameOf={(id) => id} onKeep={() => {}} onApply={() => {}} />)
    const dialog = await screen.findByRole('dialog')
    const column = (name: string) => within(dialog).getByRole('heading', { level: 3, name }).parentElement!
    expect(column('Current').textContent).toBe('Current4Rolled 1d6: 4 · Modifier +0 · Total 4Madness +4')
    expect(column('New').textContent).toBe('New6Entered for 1d6: 6 · Modifier +0 · Total 6Madness +6')

    const colorsOf = await builderColorsOf()
    for (const element of [within(column('Current')).getByText(/^Rolled 1d6/), within(column('New')).getByText(/^Entered for 1d6/)]) {
      expect(element.classList.contains('typography-meta'), element.textContent!).toBe(true)
      expect(colorsOf(element), element.textContent!).toEqual(SECONDARY)
    }
  })

  it('FR-CONT-016, FR-CHG-012: opening with a difference shows the static notice at the top of main, with the frozen names, and Dismiss takes it away without saving (open-notice)', async () => {
    const sizeEntry = {
      id: 1,
      at: '2026-01-01T00:00:00.000Z',
      kind: 'decision',
      slot: 'ancestry=troll/size',
      slotKind: 'choose-value',
      step: { id: 'step:ancestry', name: 'Ancestry' },
      origin: { id: 'ancestry:troll', name: 'Troll' },
      mode: 'chosen',
      subject: { id: 'characteristic:stature', name: 'Stature' },
      source: { book: TABLES, abbr: 'TT', page: 6 },
      result: { value: 2 },
    }
    const document = {
      ...gnome({
        // Entrada que a versão atual não tem: a vaga reabre (pacote fictício).
        [AGE]: chosenEntry('1-2'),
        // Vagas não geradas: uma com a entrada original no log, outra gravada antes da FEAT-011, sem `logged`.
        'ancestry=troll/size': { mode: 'chosen', value: 2, logged: 1 },
        'ancestry=troll/omen': chosenEntry('3'),
      }),
      log: [sizeEntry],
    }
    const { saved } = setup({ document })
    renderBuilder()
    const title = await stepTitle("What is your character's ancestry?")
    const main = screen.getByRole('main')
    const notice = within(main).getByText(NOTICE_TITLE).closest('.inline-alert')!
    // Estático (live={false}), antes do cabeçalho da etapa.
    expect(notice.hasAttribute('role')).toBe(false)
    expect(notice.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(items(within(notice as HTMLElement).getByRole('list', { name: 'Set aside, because the current rules no longer have them:' }))).toEqual([
      'Gnome Age: 1–2 · chosen',
      'Stature: 2',
      '1 earlier decision',
    ])
    expect(within(notice as HTMLElement).getByText("Where the rules still ask for a decision, it's open again in Open decisions.")).toBeTruthy()
    expect(within(notice as HTMLElement).getByText(IMPACT_D40)).toBeTruthy()
    await vi.waitFor(() => expect(saved).toHaveLength(1))

    const dismiss = within(notice as HTMLElement).getByRole('button', { name: 'Dismiss' })
    await userEvent.click(dismiss)
    expect(screen.queryByText(NOTICE_TITLE)).toBeNull()
    expect(globalThis.document.activeElement).toBe(title)
    expect(saved).toHaveLength(1)
  })
})

const IMPACT_D40 = 'Set-aside decisions stay with this character, off the sheet, and come back on their own if what they depend on returns.'
const NOTICE_TITLE = 'The rules changed since this character was last saved.'

// FEAT-011 T10 (SCR-WEB-009): tabela decidida com Reroll, troca de modo e dependentes, com sorteio fixo. O `test.rollpast`
// é o pacote de tabelas com a Gnome Past no regime `roll`, para o Enter result numa tabela com `roll-effect`.
const tablesPack = files['/packs/test.tables.json'] as { components: { items: Record<string, unknown>[] }[] }
files['/packs/test.rollpast.json'] = {
  ...tablesPack,
  id: 'test.rollpast',
  components: [{ ...tablesPack.components[0], items: tablesPack.components[0].items.map((item) => (item.id === 'table:gnome-past' ? { ...item, regime: 'roll' } : item)) }],
}

describe('Story step: decided table (FEAT-011)', () => {
  afterEach(cleanup)

  const PAST = 'ancestry=gnome/past'
  const FATE = 'ancestry=gnome/fate'
  const button = (name: string, label: string) => within(card(name)).getByRole('button', { name: label })
  const effectBox = () => document.getElementById(slotElementId(MADNESS))!
  const dialogColumn = (dialog: HTMLElement, name: string) => within(dialog).getByRole('heading', { level: 3, name }).parentElement!
  /** Gnome Past rolada em 4 e a Madness rolada em 4, pelos cliques (as duas primeiras gravações). */
  async function pastAndMadness(session: CharacterSession, saved: unknown[]) {
    await userEvent.click(await screen.findByRole('button', { name: 'Roll d6' }))
    await userEvent.click(within(effectBox()).getByRole('button', { name: 'Roll 1d6' }))
    await storySettled(session, saved, 2)
  }

  it('FR-DEC-015, FR-DEC-016: decided-roll has "Reroll 3d6" and "Enter result"; a Reroll with the same faces applies directly and takes the focus to the result column (mode-switch)', async () => {
    const { session, saved } = setup({ document: gnome(), random: sequence([2, 4, 1, 2, 4, 1]) })
    renderBuilder('story')
    await screen.findByRole('region', { name: 'Gnome Fate' })
    await userEvent.click(button('Gnome Fate', 'Roll 3d6'))
    const column = resultColumn(FATE)!
    await vi.waitFor(() => expect(document.activeElement).toBe(column))
    await storySettled(session, saved, 1)

    // A Fate tem `enter` em `table.modes`: "Reroll 3d6" e "Enter result", os dois secundários, no fim da coluna.
    const reroll = within(column).getByRole('button', { name: 'Reroll 3d6' })
    const enter = within(column).getByRole('button', { name: 'Enter result' })
    expect([reroll.className, enter.className].every((name) => name.includes('button-secondary'))).toBe(true)
    expect(column.lastElementChild!.contains(reroll)).toBe(true)
    expect(within(card('Gnome Fate')).queryByRole('button', { name: 'Roll 3d6' })).toBeNull()

    // As mesmas faces: a marca é consumida pelo `logged` novo, não pela vaga decidida (C2).
    await userEvent.click(reroll)
    await vi.waitFor(() => expect(document.activeElement).toBe(column))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(within(column).getByText('Rolled 3d6: 3 + 5 + 2 · Modifier +0 · Total 10')).toBeTruthy()
    await storySettled(session, saved, 2)
    expect(saved[1].decisions[FATE]).toEqual({ mode: 'rolled', dice: [3, 5, 2], modifier: 0, total: 10, entry: '3-10', rolls: 2, book: TABLES, logged: 2 })
  })

  it('FR-DEC-018: Enter result on a decided table opens the form in place of the actions; "Use this result" replaces the result, closes the form and focuses the result column (replace-applied)', async () => {
    const { session, saved } = setup({ document: gnome(), random: sequence([2, 4, 1]) })
    renderBuilder('story')
    await screen.findByRole('region', { name: 'Gnome Fate' })
    await userEvent.click(button('Gnome Fate', 'Roll 3d6'))
    await storySettled(session, saved, 1)

    await userEvent.click(within(resultColumn(FATE)!).getByRole('button', { name: 'Enter result' }))
    const field = within(card('Gnome Fate')).getByLabelText('Your 3d6 roll')
    await vi.waitFor(() => expect(document.activeElement).toBe(field))
    expect(within(card('Gnome Fate')).queryByRole('button', { name: 'Reroll 3d6' })).toBeNull()
    await userEvent.type(field, '15')
    await userEvent.click(within(card('Gnome Fate')).getByRole('button', { name: 'Use this result' }))

    const column = resultColumn(FATE)!
    expect(within(column).getByText('Entered for 3d6: 15 · Modifier +0 · Total 15')).toBeTruthy()
    expect(within(card('Gnome Fate')).queryByLabelText('Your 3d6 roll')).toBeNull()
    expect(within(column).getByRole('button', { name: 'Reroll 3d6' })).toBeTruthy()
    await vi.waitFor(() => expect(document.activeElement).toBe(column))
    await storySettled(session, saved, 2)
    expect(saved[1].decisions[FATE]).toEqual({ mode: 'entered', sum: 15, modifier: 0, total: 15, entry: '11-18', rolls: 1, book: TABLES, logged: 2 })
  })

  it('FR-DEC-018, FR-DEC-016: Choose on a rolled table shows the grid with the decided entry and its calculation, and replaces it; Roll on the chosen one rolls again with rolls 2 (decided-choose)', async () => {
    const { session, saved } = setup({ document: gnome(), random: sequence([2, 4, 1, 0, 0, 0]) })
    renderBuilder('story')
    await screen.findByRole('region', { name: 'Gnome Age' })
    await userEvent.click(button('Gnome Age', 'Roll 3d6'))
    await storySettled(session, saved, 1)

    // Segmento Choose com a decisão rolada: a grade marca a entrada dela, e a coluna mostra o cálculo, sem caixa de valor.
    await userEvent.click(within(modes('Gnome Age')).getByRole('radio', { name: 'Choose' }))
    expect(entryRadio('Gnome Age', '8–12 TT p.8').checked).toBe(true)
    expect(within(resultColumn(AGE)!).getByText('Rolled 3d6: 3 + 5 + 2 · Modifier +0 · Total 10')).toBeTruthy()
    expect(card('Gnome Age').querySelector('.roll-value')).toBeNull()
    expect(within(card('Gnome Age')).queryByRole('button', { name: 'Reroll 3d6' })).toBeNull()

    // Troca de modo para Choose, sem dependentes: aplica direto, sem foco programático.
    const low = entryRadio('Gnome Age', '3–7 TT p.7')
    await userEvent.click(low)
    expect(low.checked).toBe(true)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(within(resultColumn(AGE)!).queryByText(/^Rolled/)).toBeNull()
    await storySettled(session, saved, 2)
    expect(document.activeElement).toBe(low)
    expect(saved[1].decisions[AGE]).toEqual({ ...chosenEntry('3-7'), rolls: 1, logged: 2 })

    // Roll → Choose → Roll: "Roll 3d6" no segmento Roll, e a rolagem nova tem rolls 2 (FR-DEC-016).
    await userEvent.click(within(modes('Gnome Age')).getByRole('radio', { name: 'Roll' }))
    await userEvent.click(button('Gnome Age', 'Roll 3d6'))
    const column = resultColumn(AGE)!
    expect(within(column).getByText('Rolled 3d6: 1 + 1 + 1 · Modifier +0 · Total 3')).toBeTruthy()
    expect(within(column).getByRole('button', { name: 'Reroll 3d6' })).toBeTruthy()
    await vi.waitFor(() => expect(document.activeElement).toBe(column))
    await storySettled(session, saved, 3)
    expect(saved[2].decisions[AGE]).toEqual({ mode: 'rolled', dice: [1, 1, 1], modifier: 0, total: 3, entry: '3-7', rolls: 2, book: TABLES, logged: 4 })
  })

  it('FR-DEC-015, FR-DEC-017, FR-CHG-010, FR-CHAR-010: a Reroll onto another entry opens the by-reroll dialog; Keep closes it without waiting for the save, focuses "Reroll d6" with the result as it was, and logs the declined value (replace-kept)', async () => {
    const { session, saved, control } = setup({ document: gnome(), random: sequence([3, 3, 0]) })
    renderBuilder('story')
    await pastAndMadness(session, saved)

    const reroll = within(resultColumn(PAST)!).getByRole('button', { name: 'Reroll d6' })
    await userEvent.click(reroll)
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('heading', { level: 2 }).textContent).toBe('Use the new roll for Gnome Past?')
    expect(dialogColumn(dialog, 'Current').textContent).toBe('Current4Rolled d6: 4 · Modifier +0 · Total 4Madness +1d6')
    expect(dialogColumn(dialog, 'New').textContent).toBe('New1–3Rolled d6: 1 · Modifier +0 · Total 1')
    expect(within(dialog).getByText("Whichever result you don't use goes to the log as undone. It isn't set aside.")).toBeTruthy()
    expect(items(within(dialog).getByRole('list', { name: 'Will be set aside' }))).toEqual(['Madness 1d6: 4 · rolled'])
    expect(saved).toHaveLength(2)

    // Só a gravação do Keep fica retida (C15): o diálogo fecha quando o `pending` some, antes do fim da gravação.
    control.hold()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Keep current result' }))
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(saved).toHaveLength(2)
    await vi.waitFor(() => expect(document.activeElement).toBe(reroll))
    expect(within(resultColumn(PAST)!).getByText('Rolled d6: 4 · Modifier +0 · Total 4')).toBeTruthy()
    expect(within(resultColumn(MADNESS)!).getByText('Rolled 1d6: 4 · Modifier +0 · Total 4')).toBeTruthy()

    control.release()
    await storySettled(session, saved, 3)
    expect(saved[2].decisions[PAST]).toEqual({ mode: 'rolled', dice: [4], modifier: 0, total: 4, entry: '4', rolls: 2, book: TABLES, logged: 1 })
    expect((saved[2] as unknown as { log: { kind: string; reason?: string }[] }).log.slice(2).map((entry) => [entry.kind, entry.reason])).toEqual([
      ['decision', undefined],
      ['undone', 'declined'],
    ])
    expect(document.activeElement).toBe(reroll)
  })

  it('FR-DEC-015, FR-DEC-017: Apply on the by-reroll dialog shows the new result, the roll-effect goes away, and the focus goes to the result column, without drawing again (replace-applied)', async () => {
    const { session, saved } = setup({ document: gnome(), random: sequence([3, 3, 0]) })
    renderBuilder('story')
    await pastAndMadness(session, saved)

    await userEvent.click(within(resultColumn(PAST)!).getByRole('button', { name: 'Reroll d6' }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Apply new result' }))
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    const column = resultColumn(PAST)!
    expect(within(column).getByText('Rolled d6: 1 · Modifier +0 · Total 1')).toBeTruthy()
    expect(column.querySelector('.roll-result__entry')!.textContent).toBe('1–3')
    expect(document.getElementById(slotElementId(MADNESS))).toBeNull()
    await vi.waitFor(() => expect(document.activeElement).toBe(column))
    // Sem a 4ª face: o Apply grava o candidato, sem rolar de novo (D1); a sequência falharia se rolasse.
    await storySettled(session, saved, 3)
    expect(saved[2].decisions[PAST]).toMatchObject({ dice: [1], entry: '1-3', rolls: 2 })
    expect(saved[2].decisions[MADNESS]).toMatchObject({ total: 4, setAside: true })
  })

  it('FR-DEC-018, FR-DEC-017: Choose → Choose and the switch to Choose with the roll-effect decided open the dialog; after Apply, the entry used in the grid has the focus (applied)', async () => {
    const { session, saved } = setup({ document: gnome(), random: sequence([3, 3]) })
    renderBuilder('story')
    await pastAndMadness(session, saved)

    // Troca de modo para Choose numa rolada, com a roll-effect decidida.
    await userEvent.click(within(modes('Gnome Past')).getByRole('radio', { name: 'Choose' }))
    const high = entryRadio('Gnome Past', '5–6 TT p.7')
    await userEvent.click(high)
    let dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('heading', { level: 2 }).textContent).toBe('Change Gnome Past from 4 to 5–6?')
    expect(within(dialog).queryByText("Whichever result you don't use goes to the log as undone. It isn't set aside.")).toBeNull()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Apply new result' }))
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(entryRadio('Gnome Past', '5–6 TT p.7').checked).toBe(true)
    await vi.waitFor(() => expect(document.activeElement).toBe(entryRadio('Gnome Past', '5–6 TT p.7')))
    await storySettled(session, saved, 3)
    expect(document.activeElement).toBe(entryRadio('Gnome Past', '5–6 TT p.7'))

    // Choose → Choose de volta à 4 restaura a Madness (restore-only), e o foco fica na entrada acionada.
    await userEvent.click(entryRadio('Gnome Past', '4 TT p.7'))
    dialog = await screen.findByRole('dialog')
    expect(items(within(dialog).getByRole('list', { name: 'Will be restored' }))).toEqual(['Madness 1d6: 4 · rolled'])
    await userEvent.click(within(dialog).getByRole('button', { name: 'Apply new result' }))
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await vi.waitFor(() => expect(document.activeElement).toBe(entryRadio('Gnome Past', '4 TT p.7')))
    expect(within(resultColumn(MADNESS)!).getByText('Rolled 1d6: 4 · Modifier +0 · Total 4')).toBeTruthy()
    await storySettled(session, saved, 4)
    expect(document.activeElement).toBe(entryRadio('Gnome Past', '4 TT p.7'))
  })

  it('FR-DEC-015, FR-CHG-010: Roll on a chosen table with the roll-effect decided opens the by-reroll dialog; Keep keeps the Roll segment and focuses "Roll d6" (replace-kept)', async () => {
    const { session, saved } = setup({ document: gnome({ [PAST]: chosenEntry('4'), [MADNESS]: { mode: 'rolled', dice: [4], modifier: 0, total: 4 } }), random: sequence([0]) })
    renderBuilder('story')
    await screen.findByRole('region', { name: 'Gnome Past' })
    await userEvent.click(within(modes('Gnome Past')).getByRole('radio', { name: 'Roll' }))
    const roll = within(resultColumn(PAST)!).getByRole('button', { name: 'Roll d6' })
    expect(within(card('Gnome Past')).queryByRole('button', { name: 'Reroll d6' })).toBeNull()
    await userEvent.click(roll)
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('heading', { level: 2 }).textContent).toBe('Use the new roll for Gnome Past?')
    expect(dialogColumn(dialog, 'Current').textContent).toBe('Current4ChosenMadness +1d6')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Keep current result' }))
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    // O Keep não muda o modo da decisão, então o segmento escolhido pela pessoa fica.
    expect(within(modes('Gnome Past')).getByRole('radio', { name: 'Roll' })).toHaveProperty('checked', true)
    await vi.waitFor(() => expect(document.activeElement).toBe(roll))
    await storySettled(session, saved, 1)
    expect(saved[0].decisions[PAST]).toEqual({ ...chosenEntry('4'), rolls: 1 })
  })

  it('FR-DEC-018, FR-DEC-017: "Use this result" on a decided table with the roll-effect decided opens the dialog; Keep leaves the form open with the sum, and "Use this result" gets the focus (replace-kept)', async () => {
    const { session, saved } = setup({ document: stored({ ancestry: 'ancestry:gnome' }, ['test.rollpast']), random: sequence([3, 3]) })
    renderBuilder('story')
    await pastAndMadness(session, saved)

    // A linha de ações da tabela é o último filho da coluna, depois da caixa da Madness (que tem o seu "Enter result").
    await userEvent.click(within(resultColumn(PAST)!.lastElementChild as HTMLElement).getByRole('button', { name: 'Enter result' }))
    await userEvent.type(within(card('Gnome Past')).getByLabelText('Your d6 roll'), '2')
    const use = within(card('Gnome Past')).getByRole('button', { name: 'Use this result' })
    await userEvent.click(use)
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('heading', { level: 2 }).textContent).toBe('Change Gnome Past from 4 to 1–3?')
    expect(dialogColumn(dialog, 'New').textContent).toBe('New1–3Entered for d6: 2 · Modifier +0 · Total 2')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Keep current result' }))
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect((within(card('Gnome Past')).getByLabelText('Your d6 roll') as HTMLInputElement).value).toBe('2')
    await vi.waitFor(() => expect(document.activeElement).toBe(use))
    await nextFrame()
    expect(saved).toHaveLength(2)
  })

  it('FR-DEC-015, FR-STEP-014: the decided roll-effect has "Reroll 1d6" and "Enter result"; both apply directly and focus the result column of the box (effect-reroll)', async () => {
    const { session, saved } = setup({ document: gnome(), random: sequence([3, 3, 0]) })
    renderBuilder('story')
    await pastAndMadness(session, saved)

    const column = resultColumn(MADNESS)!
    await userEvent.click(within(column).getByRole('button', { name: 'Reroll 1d6' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(within(column).getByText('Rolled 1d6: 1 · Modifier +0 · Total 1')).toBeTruthy()
    await vi.waitFor(() => expect(document.activeElement).toBe(column))
    await storySettled(session, saved, 3)
    expect(saved[2].decisions[MADNESS]).toEqual({ mode: 'rolled', dice: [1], modifier: 0, total: 1, logged: 3 })

    await userEvent.click(within(column).getByRole('button', { name: 'Enter result' }))
    const field = within(effectBox()).getByLabelText('Your 1d6 roll')
    await userEvent.type(field, '6{Enter}')
    expect(within(column).getByText('Entered for 1d6: 6 · Modifier +0 · Total 6')).toBeTruthy()
    expect(within(effectBox()).queryByLabelText('Your 1d6 roll')).toBeNull()
    await vi.waitFor(() => expect(document.activeElement).toBe(column))
    await storySettled(session, saved, 4)
    expect(saved[3].decisions[MADNESS]).toEqual({ mode: 'entered', sum: 6, modifier: 0, total: 6, logged: 5 })
  })
})

// FEAT-010 T5 (SCR-WEB-009, SCR-WEB-007): Write e "Roll all undecided", pelos estados do ui-design, com o pacote de
// tabelas (Gnome). Os textos escritos são inventados (P22), como o do AC-3.
describe('Story step: Write and Roll all undecided (FEAT-010)', () => {
  afterEach(cleanup)

  const TEXT = 'Raised by a caravan of tinkers.'
  const HELP = 'Write it in your own words, or as your GM decides. Up to 2,000 characters.'
  const LIMIT = "You've reached the limit. Text past 2,000 characters isn't kept."
  const EMPTY = "Write your result first. Spaces and line breaks alone don't count."
  const REASON = 'Every table in this step has a result.'
  const REROLL_NOTE = "Whichever result you don't use goes to the log as undone. It isn't set aside."
  const PAST = 'ancestry=gnome/past'
  const FATE = 'ancestry=gnome/fate'
  const OMEN = 'ancestry=gnome/omen'
  const FOE = 'ancestry=gnome/foe'
  const TABLE_KEYS = [AGE, FATE, OMEN, PAST, FOE]
  const madness = (extra: object = {}) => ({ mode: 'rolled', dice: [4], modifier: 0, total: 4, ...extra })
  const writtenEntry = (text = TEXT) => ({ mode: 'written', text, book: TABLES })
  /** Faces de um Roll all das cinco tabelas: Age 3+5+2, Fate 1+1+1, Omen 6+6+6 (+1), Past com a face dada, Foe 1. */
  const allFaces = (past: number) => [2, 4, 1, 0, 0, 0, 5, 5, 5, past - 1, 0]

  const field = (name: string) => within(card(name)).getByLabelText('Your own result') as HTMLTextAreaElement
  const button = (name: string, label: string) => within(card(name)).getByRole('button', { name: label })
  const segment = (name: string, label: string) => within(modes(name)).getByRole('radio', { name: label }) as HTMLInputElement
  const dialogColumn = (dialog: HTMLElement, name: string) => within(dialog).getByRole('heading', { level: 3, name }).parentElement!
  const rows = (column: HTMLElement) => [...column.querySelectorAll('.impact-dialog__rows > p')].map((row) => row.textContent)
  const main = () => screen.getByRole('main')
  const announcement = () => main().querySelector('.roll-all [role="status"]')!
  const reason = () => within(main()).getByText(REASON)

  async function write(name: string, text: string) {
    await userEvent.click(segment(name, 'Write'))
    await userEvent.type(field(name), text)
    await userEvent.click(button(name, 'Use this text'))
  }

  it('FR-DEC-003: the Write segment shows the field with its label and help, keeps the focus on the segment, and its draft survives a switch of segment; at 2,000 characters the help says the limit (write-mode)', async () => {
    const { session, repository } = setup({ document: gnome() })
    const writeCommand = vi.spyOn(session, 'write')
    renderBuilder('story')
    await screen.findByRole('region', { name: 'Gnome Age' })

    // Write nunca é o inicial; trocar para ele não põe o foco no campo.
    expect(segment('Gnome Age', 'Roll').checked).toBe(true)
    await userEvent.click(segment('Gnome Age', 'Write'))
    expect(segment('Gnome Age', 'Write').checked).toBe(true)
    expect(document.activeElement).toBe(segment('Gnome Age', 'Write'))

    // Campo pelo `<label>` (C9), ajuda pelo `aria-describedby`, três linhas, limite no campo, sem placeholder.
    const input = field('Gnome Age')
    expect(input.tagName).toBe('TEXTAREA')
    expect(input.getAttribute('rows')).toBe('3')
    expect(input.getAttribute('maxlength')).toBe('2000')
    expect(input.hasAttribute('placeholder')).toBe(false)
    expect(input.hasAttribute('aria-label')).toBe(false)
    expect(input.value).toBe('')
    expect(describedBy(input)).toEqual([HELP])
    expect(button('Gnome Age', 'Use this text').className).toContain('button-primary')
    expect(within(card('Gnome Age')).queryByRole('button', { name: 'Cancel' })).toBeNull()
    expect(within(card('Gnome Age')).queryByRole('button', { name: 'Roll 3d6' })).toBeNull()
    expect(within(card('Gnome Age')).getByText('Not decided yet. Nothing else waits for it.')).toBeTruthy()

    // Enter é quebra de linha, sem confirmar; o rascunho sobrevive à troca de segmento.
    await userEvent.type(input, 'Raised by{Enter}tinkers')
    expect(input.value).toBe('Raised by\ntinkers')
    await userEvent.click(segment('Gnome Age', 'Roll'))
    expect(within(card('Gnome Age')).queryByLabelText('Your own result')).toBeNull()
    await userEvent.click(segment('Gnome Age', 'Write'))
    expect(field('Gnome Age').value).toBe('Raised by\ntinkers')

    // No limite, a ajuda ganha a frase, sem erro; o que passa de 2.000 caracteres não entra.
    await userEvent.clear(field('Gnome Age'))
    await userEvent.paste('a'.repeat(2001))
    expect(field('Gnome Age').value).toHaveLength(2000)
    expect(describedBy(field('Gnome Age'))).toEqual([`${HELP} ${LIMIT}`])
    expect(field('Gnome Age').getAttribute('aria-invalid')).toBeNull()
    await userEvent.keyboard('{Backspace}')
    expect(describedBy(field('Gnome Age'))).toEqual([HELP])
    expect(writeCommand).not.toHaveBeenCalled()
    expect(repository.save).not.toHaveBeenCalled()
  })

  it('FR-DEC-021, NFR-ACC-001: Write with only spaces and line breaks is refused in the field, announced by a live region already in the form, keeping the text and the focus on "Use this text", and nothing is saved (write-refused, AC-2)', async () => {
    const { session, repository } = setup({ document: gnome() })
    const writeCommand = vi.spyOn(session, 'write')
    renderBuilder('story')
    await screen.findByRole('region', { name: 'Gnome Age' })
    await userEvent.click(segment('Gnome Age', 'Write'))

    // D-ERR: a região viva está no formulário desde que ele abre, vazia (no DOM renderizado, C4).
    const region = card('Gnome Age').querySelector('.write-form [aria-live="polite"]')!
    expect(region).not.toBeNull()
    expect(region.textContent).toBe('')
    const input = field('Gnome Age')
    await userEvent.type(input, '   {Enter}  ')
    const use = button('Gnome Age', 'Use this text')
    await userEvent.click(use)
    expect(writeCommand).toHaveBeenCalledWith(AGE, '   \n  ')

    await vi.waitFor(() => expect(region.textContent).toBe(EMPTY))
    expect(card('Gnome Age').querySelector('.write-form [aria-live="polite"]')).toBe(region)
    expect(input.getAttribute('aria-invalid')).toBe('true')
    expect(describedBy(input)).toEqual([HELP, EMPTY])
    expect(input.value).toBe('   \n  ')
    expect(document.activeElement).toBe(use)
    await nextFrame()
    expect(document.activeElement).toBe(use)
    expect(repository.save).not.toHaveBeenCalled()

    // A mensagem some na próxima edição.
    await userEvent.type(input, 'x')
    expect(region.textContent).toBe('')
    expect(input.getAttribute('aria-invalid')).toBeNull()
  })

  it('FR-DEC-003, FR-LOG-003, NFR-REL-001 (AC-3, AC-11): "Use this text" shows the written state before the save ends, with the focus on the result column; the text is saved trimmed, and the end of the save does not move the focus (written)', async () => {
    const { session, control, saved } = setup({ document: gnome(), holdSave: true })
    renderBuilder('story')
    await screen.findByRole('region', { name: 'Gnome Age' })
    await write('Gnome Age', `  ${TEXT}  `)

    const column = resultColumn(AGE)!
    expect(column.getAttribute('tabindex')).toBe('-1')
    expect(within(column).getByText('Your own result').tagName).toBe('P')
    expect(within(column).getByText(TEXT).classList.contains('written-text')).toBe(true)
    expect(within(column).getByRole('button', { name: 'Change text' }).className).toContain('button-secondary')
    // Sem cálculo, faixa, "No text added for this entry", efeitos, selo de entrada nem caixa de valor.
    expect(column.querySelector('.roll-result__calc, .roll-result__entry, .effect-chips, .source-badge')).toBeNull()
    expect(within(card('Gnome Age')).queryByText(/No text added/)).toBeNull()
    expect(card('Gnome Age').querySelector('.roll-value')).toBeNull()
    expect(within(card('Gnome Age')).queryByLabelText('Your own result')).toBeNull()
    expect(segment('Gnome Age', 'Write').checked).toBe(true)
    await vi.waitFor(() => expect(document.activeElement).toBe(column))
    expect(saved).toEqual([])

    control.release()
    await storySettled(session, saved, 1)
    expect(saved[0].decisions[AGE]).toEqual({ mode: 'written', text: TEXT, book: TABLES, logged: 1 })
    expect(document.activeElement).toBe(column)
    expect(within(main()).getByText('1 of 5 decided')).toBeTruthy()
  })

  it('FR-CHAR-010 (AC-11): when the save of a Write fails, the written state stays with the frame alert, and the focus does not move', async () => {
    const { session, control, saved } = setup({ document: gnome(), holdSave: true, failSave: true })
    renderBuilder('story')
    await screen.findByRole('region', { name: 'Gnome Age' })
    await write('Gnome Age', TEXT)
    await vi.waitFor(() => expect(document.activeElement).toBe(resultColumn(AGE)))

    control.release()
    expect((await screen.findByRole('alert')).textContent).toMatch(/Your last choice wasn't saved/)
    await vi.waitFor(() => expect(session.getSnapshot()).toMatchObject({ save: 'failed' }))
    await act(async () => {})
    await nextFrame()
    expect(saved).toEqual([])
    expect(within(resultColumn(AGE)!).getByText(TEXT)).toBeTruthy()
    expect(document.activeElement).toBe(resultColumn(AGE))
  })

  it('FR-DEC-003, FR-DEC-018: a written decision opens in Write; in Roll it has "Roll 3d6", in Choose the grid has no entry marked; without Write in its modes it shows in Roll, with Enter result; Roll on it applies directly (mode-switch-write)', async () => {
    const { session, saved } = setup({ document: gnome({ [AGE]: writtenEntry(), [FATE]: writtenEntry('Born under a falling star.') }), random: sequence([2, 4, 1]) })
    renderBuilder('story')
    await screen.findByRole('region', { name: 'Gnome Age' })
    expect(segment('Gnome Age', 'Write').checked).toBe(true)
    expect(within(resultColumn(AGE)!).getByText(TEXT)).toBeTruthy()
    expect(within(resultColumn(AGE)!).getByRole('button', { name: 'Change text' })).toBeTruthy()

    // Roll: o rótulo e o texto, sem caixa nem cálculo, e "Roll 3d6" (não "Reroll": o resultado não foi rolado).
    await userEvent.click(segment('Gnome Age', 'Roll'))
    let column = resultColumn(AGE)!
    expect(within(column).getByText('Your own result')).toBeTruthy()
    expect(within(column).getByText(TEXT)).toBeTruthy()
    expect(within(column).getByRole('button', { name: 'Roll 3d6' }).className).toContain('button-secondary')
    expect(within(card('Gnome Age')).queryByRole('button', { name: 'Reroll 3d6' })).toBeNull()
    expect(within(card('Gnome Age')).queryByRole('button', { name: 'Change text' })).toBeNull()
    expect(card('Gnome Age').querySelector('.roll-value, .roll-result__calc')).toBeNull()

    // Choose: a grade sem entrada marcada e, abaixo, a coluna sem ações.
    await userEvent.click(segment('Gnome Age', 'Choose'))
    expect(within(grid('Gnome Age')).getAllByRole('radio').some((radio) => (radio as HTMLInputElement).checked)).toBe(false)
    column = resultColumn(AGE)!
    expect(within(column).getByText(TEXT)).toBeTruthy()
    expect(within(column).queryByRole('button')).toBeNull()

    // A Gnome Fate (regime roll) não tem Write: a escrita aparece no Roll, com "Roll 3d6" e "Enter result".
    expect(within(modes('Gnome Fate')).queryByRole('radio', { name: 'Write' })).toBeNull()
    expect(segment('Gnome Fate', 'Roll').checked).toBe(true)
    const fate = resultColumn(FATE)!
    expect(within(fate).getByText('Born under a falling star.')).toBeTruthy()
    expect(within(fate).getByRole('button', { name: 'Roll 3d6' })).toBeTruthy()
    expect(within(fate).getByRole('button', { name: 'Enter result' })).toBeTruthy()

    // Roll sobre a escrita, sem dependentes: aplica direto, com o foco na coluna, no segmento Roll.
    await userEvent.click(segment('Gnome Age', 'Roll'))
    await userEvent.click(button('Gnome Age', 'Roll 3d6'))
    column = resultColumn(AGE)!
    expect(within(column).getByText('Rolled 3d6: 3 + 5 + 2 · Modifier +0 · Total 10')).toBeTruthy()
    await vi.waitFor(() => expect(document.activeElement).toBe(column))
    await storySettled(session, saved, 1)
    expect(saved[0].decisions[AGE]).toMatchObject({ mode: 'rolled', entry: '8-12', rolls: 1 })

    // Write sobre a rolada: o campo vazio e, abaixo, a coluna da rolada, com o cálculo e sem ações.
    await userEvent.click(segment('Gnome Age', 'Write'))
    expect(field('Gnome Age').value).toBe('')
    column = resultColumn(AGE)!
    expect(within(column).getByText('Rolled 3d6: 3 + 5 + 2 · Modifier +0 · Total 10')).toBeTruthy()
    expect(within(column).queryByRole('button')).toBeNull()
  })

  it('FR-DEC-018, FR-CHG-002: Write on a chosen entry with a fixed effect applies directly, without a dialog, and takes the focus to the result column (mode-switch-write)', async () => {
    const { session, saved } = setup({ document: gnome({ [PAST]: chosenEntry('5-6') }) })
    renderBuilder('story')
    await screen.findByRole('region', { name: 'Gnome Past' })
    expect(segment('Gnome Past', 'Choose').checked).toBe(true)
    await userEvent.click(segment('Gnome Past', 'Write'))
    // Abaixo do formulário, a coluna da escolhida: a entrada e o efeito, sem ações.
    let column = resultColumn(PAST)!
    expect(column.querySelector('.roll-result__entry')!.textContent).toBe('5–6')
    expect(within(column).getByRole('listitem').textContent).toBe('Madness +1')
    expect(within(column).queryByRole('button')).toBeNull()

    await userEvent.type(field('Gnome Past'), TEXT)
    await userEvent.click(button('Gnome Past', 'Use this text'))
    expect(screen.queryByRole('dialog')).toBeNull()
    column = resultColumn(PAST)!
    expect(within(column).getByText(TEXT)).toBeTruthy()
    expect(within(column).queryByRole('listitem')).toBeNull()
    await vi.waitFor(() => expect(document.activeElement).toBe(column))
    await storySettled(session, saved, 1)
    expect(saved[0].decisions[PAST]).toMatchObject({ mode: 'written', text: TEXT, book: TABLES })
  })

  it('FR-DEC-018, FR-DEC-021: "Change text" opens the form in place with the text, the focus and the caret at the end; Cancel and the same text go back to "Change text" without a command; empty is refused; another text replaces it, with its line break (write-again)', async () => {
    const { session, saved } = setup({ document: gnome({ [AGE]: writtenEntry() }) })
    const writeCommand = vi.spyOn(session, 'write')
    renderBuilder('story')
    await screen.findByRole('region', { name: 'Gnome Age' })

    await userEvent.click(button('Gnome Age', 'Change text'))
    let input = field('Gnome Age')
    expect(input.value).toBe(TEXT)
    await vi.waitFor(() => expect(document.activeElement).toBe(input))
    expect([input.selectionStart, input.selectionEnd]).toEqual([TEXT.length, TEXT.length])
    expect(within(card('Gnome Age')).queryByRole('button', { name: 'Change text' })).toBeNull()
    const actionRow = button('Gnome Age', 'Use this text').parentElement!
    expect(within(actionRow).getAllByRole('button').map((action) => action.textContent)).toEqual(['Use this text', 'Cancel'])

    // Cancel: volta ao escrito sem gravar, com o foco em "Change text".
    await userEvent.type(input, ' And more.')
    await userEvent.click(button('Gnome Age', 'Cancel'))
    expect(within(resultColumn(AGE)!).getByText(TEXT)).toBeTruthy()
    await vi.waitFor(() => expect(document.activeElement).toBe(button('Gnome Age', 'Change text')))

    // O mesmo texto depois do `trim` (D5): sem comando, como o Cancel; a edição anterior foi descartada.
    await userEvent.click(button('Gnome Age', 'Change text'))
    expect(field('Gnome Age').value).toBe(TEXT)
    await userEvent.type(field('Gnome Age'), '  ')
    await userEvent.click(button('Gnome Age', 'Use this text'))
    expect(within(resultColumn(AGE)!).getByText(TEXT)).toBeTruthy()
    await vi.waitFor(() => expect(document.activeElement).toBe(button('Gnome Age', 'Change text')))
    expect(writeCommand).not.toHaveBeenCalled()

    // Vazio: a recusa, com o formulário aberto e o foco em "Use this text".
    await userEvent.click(button('Gnome Age', 'Change text'))
    input = field('Gnome Age')
    await userEvent.clear(input)
    await userEvent.click(button('Gnome Age', 'Use this text'))
    await vi.waitFor(() => expect(describedBy(input)).toContain(EMPTY))
    expect(document.activeElement).toBe(button('Gnome Age', 'Use this text'))

    // Outro texto, com uma quebra de linha: substitui, fecha o formulário e leva o foco à coluna.
    const replaced = `${TEXT}\nThey taught me to mend clocks.`
    await userEvent.type(input, `${TEXT}{Enter}They taught me to mend clocks.`)
    await userEvent.click(button('Gnome Age', 'Use this text'))
    const column = resultColumn(AGE)!
    expect(column.querySelector('.written-text')!.textContent).toBe(replaced)
    expect(within(card('Gnome Age')).queryByLabelText('Your own result')).toBeNull()
    await vi.waitFor(() => expect(document.activeElement).toBe(column))
    await storySettled(session, saved, 1)
    expect(saved[0].decisions[AGE]).toMatchObject({ mode: 'written', text: replaced })
    expect(writeCommand).toHaveBeenCalledTimes(2)
  })

  it('FR-DEC-017, FR-DEC-018, FR-CHG-001, FR-CHG-009: Write on Gnome Past 4 with the Madness rolled opens the by-write dialog; Keep leaves the form and the draft with the focus on "Use this text"; Apply sets the Madness aside and focuses the result column; Choose 4 then restores it, with the written Current (by-write, AC-6)', async () => {
    const { session, saved, repository } = setup({ document: gnome({ [PAST]: chosenEntry('4'), [MADNESS]: madness() }), random: sequence([]) })
    renderBuilder('story')
    await screen.findByRole('region', { name: 'Gnome Past' })
    await userEvent.click(segment('Gnome Past', 'Write'))
    await userEvent.type(field('Gnome Past'), TEXT)
    const use = button('Gnome Past', 'Use this text')
    await userEvent.click(use)

    let dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('heading', { level: 2 }).textContent).toBe('Change Gnome Past from 4 to your own result?')
    expect(dialogColumn(dialog, 'Current').textContent).toBe('Current4ChosenMadness +1d6')
    expect(dialogColumn(dialog, 'New').textContent).toBe(`New${TEXT}Written`)
    expect(items(within(dialog).getByRole('list', { name: 'Will be set aside' }))).toEqual(['Madness 1d6: 4 · rolled'])
    expect(within(dialog).getByText(IMPACT_D40)).toBeTruthy()
    expect(within(dialog).queryByText(REROLL_NOTE)).toBeNull()

    // Keep: nada é gravado; o formulário continua aberto, com o rascunho, e o foco volta a "Use this text".
    await userEvent.click(within(dialog).getByRole('button', { name: 'Keep current result' }))
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await vi.waitFor(() => expect(document.activeElement).toBe(use))
    await nextFrame()
    expect(document.activeElement).toBe(use)
    expect(field('Gnome Past').value).toBe(TEXT)
    expect(segment('Gnome Past', 'Write').checked).toBe(true)
    expect(repository.save).not.toHaveBeenCalled()

    // Apply: o estado escrito, sem a Madness no cartão, com o foco na coluna de resultado.
    await userEvent.click(use)
    dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Apply new result' }))
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    const column = resultColumn(PAST)!
    expect(within(column).getByText(TEXT)).toBeTruthy()
    expect(document.getElementById(slotElementId(MADNESS))).toBeNull()
    await vi.waitFor(() => expect(document.activeElement).toBe(column))
    await storySettled(session, saved, 1)
    expect(saved[0].decisions[PAST]).toMatchObject({ mode: 'written', text: TEXT })
    expect(saved[0].decisions[MADNESS]).toMatchObject({ total: 4, setAside: true })

    // Choose 4 sobre a escrita: só restauração, com o Current escrito; Apply sem sorteio, foco na entrada acionada.
    await userEvent.click(segment('Gnome Past', 'Choose'))
    const four = entryRadio('Gnome Past', '4 TT p.7')
    expect(four.checked).toBe(false)
    await userEvent.click(four)
    dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('heading', { level: 2 }).textContent).toBe('Change Gnome Past from your own result to 4?')
    expect(dialogColumn(dialog, 'Current').textContent).toBe(`Current${TEXT}Written`)
    expect(dialogColumn(dialog, 'New').textContent).toBe('New4ChosenMadness +1d6')
    expect(within(dialog).queryByRole('list', { name: 'Will be set aside' })).toBeNull()
    expect(items(within(dialog).getByRole('list', { name: 'Will be restored' }))).toEqual(['Madness 1d6: 4 · rolled'])
    await userEvent.click(within(dialog).getByRole('button', { name: 'Apply new result' }))
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await vi.waitFor(() => expect(document.activeElement).toBe(entryRadio('Gnome Past', '4 TT p.7')))
    expect(within(resultColumn(MADNESS)!).getByText('Rolled 1d6: 4 · Modifier +0 · Total 4')).toBeTruthy()
    await storySettled(session, saved, 2)
    expect(saved[1].decisions[MADNESS]).toEqual(madness())
  })

  it('FR-DEC-015, FR-CHG-010: Roll on a written Gnome Past that brings the Madness back opens the dialog with the written Current and the reroll note; Keep focuses "Roll d6" (mode-switch-write)', async () => {
    const { session, saved } = setup({ document: gnome({ [PAST]: writtenEntry(), [MADNESS]: madness({ setAside: true }) }), random: sequence([3]) })
    renderBuilder('story')
    await screen.findByRole('region', { name: 'Gnome Past' })
    await userEvent.click(segment('Gnome Past', 'Roll'))
    const roll = button('Gnome Past', 'Roll d6')
    await userEvent.click(roll)

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('heading', { level: 2 }).textContent).toBe('Use the new roll for Gnome Past?')
    expect(dialogColumn(dialog, 'Current').textContent).toBe(`Current${TEXT}Written`)
    expect(dialogColumn(dialog, 'New').textContent).toBe('New4Rolled d6: 4 · Modifier +0 · Total 4Madness +1d6')
    expect(within(dialog).getByText(REROLL_NOTE)).toBeTruthy()
    expect(items(within(dialog).getByRole('list', { name: 'Will be restored' }))).toEqual(['Madness 1d6: 4 · rolled'])
    await userEvent.click(within(dialog).getByRole('button', { name: 'Keep current result' }))
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await vi.waitFor(() => expect(document.activeElement).toBe(roll))
    expect(within(resultColumn(PAST)!).getByText(TEXT)).toBeTruthy()
    await storySettled(session, saved, 1)
    expect(saved[0].decisions[PAST]).toMatchObject({ mode: 'written', text: TEXT, rolls: 1 })
  })

  it('FR-CHG-004, FR-CHG-005: in the dialog lists, a written decision shows its title and " · written", with the whole text below; the other lines stay as they were (written-line)', async () => {
    const text = `${TEXT}\nThey taught me to mend clocks.`
    setup({ document: gnome({ 'ancestry=gnome/stature': { mode: 'chosen', value: 1 }, [AGE]: writtenEntry(text), [FOE]: chosenEntry('1-10') }) })
    renderBuilder()
    await userEvent.click(await screen.findByRole('radio', { name: 'Troll' }))
    await userEvent.click(screen.getByRole('button', { name: 'Choose Troll' }))
    const dialog = await screen.findByRole('dialog')
    const lines = within(within(dialog).getByRole('list', { name: 'Will be set aside' })).getAllByRole('listitem')
    expect(lines.map((line) => line.querySelector('.decision-line > span')!.textContent)).toEqual([
      'Stature: 1',
      'Gnome Age · written',
      'Gnome Foe: 1–10 Wolves · chosen',
    ])
    expect(lines[1].querySelector('.written-text')!.textContent).toBe(text)
    expect(lines[1].querySelector('.typography-badge')).toBeNull()
    expect(lines[1].hasAttribute('aria-label')).toBe(false)
    expect(lines.map((line) => line.querySelector('.written-text') !== null)).toEqual([false, true, false])
  })

  it('FR-CONT-016: in the open notice, a written decision of a slot that is no longer generated shows the frozen title, " · written" and the text from its log entry (written-line)', async () => {
    const entry = {
      id: 1,
      at: '2026-01-01T00:00:00.000Z',
      kind: 'decision',
      slot: 'ancestry=troll/age',
      slotKind: 'table',
      step: { id: 'step:story', name: 'Story' },
      origin: { id: 'ancestry:troll', name: 'Troll' },
      mode: 'written',
      subject: { id: 'table:troll-age', name: 'Troll Age' },
      source: { book: TABLES, abbr: 'TT', page: 9 },
      result: { text: TEXT },
    }
    const document = { ...gnome({ 'ancestry=troll/age': { ...writtenEntry(), logged: 1 } }), log: [entry] }
    setup({ document })
    renderBuilder()
    await stepTitle("What is your character's ancestry?")
    const notice = within(main()).getByText(NOTICE_TITLE).closest('.inline-alert') as HTMLElement
    const list = within(notice).getByRole('list', { name: 'Set aside, because the current rules no longer have them:' })
    const [line] = within(list).getAllByRole('listitem')
    expect(line.querySelector('.decision-line > span')!.textContent).toBe('Troll Age · written')
    expect(line.querySelector('.written-text')!.textContent).toBe(TEXT)
  })

  it('FR-DEC-023, FR-DEC-016, NFR-REL-001 (AC-8, AC-11): "Roll all undecided · 5" is the first element of the step body; it rolls every card before the save ends, each in Roll, announces the results and takes the focus to the reason of the disabled button; a Write draft is kept (roll-all, roll-all-applied)', async () => {
    const { session, control, saved } = setup({ document: gnome(), random: sequence(allFaces(1)), holdSave: true })
    renderBuilder('story')
    await screen.findByRole('region', { name: 'Gnome Age' })
    const rollAll = within(main()).getByRole('button', { name: 'Roll all undecided · 5' })
    expect(rollAll.className).toContain('button-secondary')
    expect(rollAll.querySelector('svg')!.getAttribute('aria-hidden')).toBe('true')
    expect(rollAll.hasAttribute('aria-label')).toBe(false)
    // Depois do cabeçalho e antes do primeiro cartão, fora dos cartões e da região fixa do celular.
    const h1 = within(main()).getByRole('heading', { level: 1 })
    expect(h1.compareDocumentPosition(rollAll) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(rollAll.compareDocumentPosition(card('Gnome Age')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(rollAll.closest('.roll-card, .builder__dock')).toBeNull()
    // A região do anúncio já existe, vazia.
    expect(announcement().textContent).toBe('')

    await userEvent.click(segment('Gnome Age', 'Write'))
    await userEvent.type(field('Gnome Age'), 'A draft')
    await userEvent.click(rollAll)

    // Cada cartão no rolled pelo snapshot, antes da gravação, no segmento Roll (a Foe também), com "Reroll".
    const calcs = {
      'Gnome Age': 'Rolled 3d6: 3 + 5 + 2 · Modifier +0 · Total 10',
      'Gnome Fate': 'Rolled 3d6: 1 + 1 + 1 · Modifier +0 · Total 3',
      'Gnome Omen': 'Rolled 3d6+1: 6 + 6 + 6 · Modifier +1 · Total 19',
      'Gnome Past': 'Rolled d6: 1 · Modifier +0 · Total 1',
      'Gnome Foe': 'Rolled d20: 1 · Modifier +0 · Total 1',
    }
    for (const [name, calc] of Object.entries(calcs)) {
      expect(segment(name, 'Roll').checked, `${name}: Roll`).toBe(true)
      expect(card(name).querySelector('.roll-result__calc')!.textContent).toBe(calc)
      expect(card(name).querySelector('.roll-value')).not.toBeNull()
      expect(within(card(name)).getByRole('button', { name: /^Reroll / })).toBeTruthy()
    }
    expect(saved).toEqual([])
    expect(announcement().textContent).toBe(
      'Rolled 5 tables. Gnome Age: 8–12. Gnome Fate: 3–10. Gnome Omen: 12–19. Gnome Past: 1–3. Gnome Foe: 1–10 Wolves.',
    )
    expect(within(main()).getByText('5 of 5 decided')).toBeTruthy()

    // roll-all-none: o mesmo botão, desabilitado e sem quantidade, com o motivo ligado; o foco vai para o motivo.
    expect(within(main()).getByRole('button', { name: 'Roll all undecided' })).toBe(rollAll)
    expect(rollAll.hasAttribute('disabled')).toBe(true)
    expect(describedBy(rollAll)).toEqual([REASON])
    expect(reason().getAttribute('tabindex')).toBe('-1')
    await vi.waitFor(() => expect(document.activeElement).toBe(reason()))

    control.release()
    await storySettled(session, saved, 1)
    expect(TABLE_KEYS.map((key) => saved[0].decisions[key])).toMatchObject(
      TABLE_KEYS.map((_, index) => ({ mode: 'rolled', rolls: 1, book: TABLES, logged: index + 1 })),
    )
    expect(document.activeElement).toBe(reason())
    expect(announcement().textContent).toMatch(/^Rolled 5 tables\./)

    // O rascunho do Write ficou guardado no cartão rolado.
    await userEvent.click(segment('Gnome Age', 'Write'))
    expect(field('Gnome Age').value).toBe('A draft')
  })

  it('FR-DEC-023, FR-CHAR-010 (AC-8, AC-11): with the Foe chosen and the Age written, "Roll all undecided · 3" rolls only the others; a failed save keeps them with the frame alert, without moving the focus or changing the announcement (roll-all-applied)', async () => {
    const { session, control, saved } = setup({
      document: gnome({ [FOE]: chosenEntry('11-20'), [AGE]: writtenEntry() }),
      random: sequence([0, 0, 0, 5, 5, 5, 0]),
      holdSave: true,
      failSave: true,
    })
    renderBuilder('story')
    await screen.findByRole('region', { name: 'Gnome Age' })
    await userEvent.click(within(main()).getByRole('button', { name: 'Roll all undecided · 3' }))
    await vi.waitFor(() => expect(document.activeElement).toBe(reason()))
    const text = 'Rolled 3 tables. Gnome Fate: 3–10. Gnome Omen: 12–19. Gnome Past: 1–3.'
    expect(announcement().textContent).toBe(text)
    // As decididas não mudam.
    expect(within(resultColumn(AGE)!).getByText(TEXT)).toBeTruthy()
    expect(segment('Gnome Age', 'Write').checked).toBe(true)
    expect(entryRadio('Gnome Foe', '11–20 Bears').checked).toBe(true)

    control.release()
    expect((await screen.findByRole('alert')).textContent).toMatch(/Your last choice wasn't saved/)
    await vi.waitFor(() => expect(session.getSnapshot()).toMatchObject({ save: 'failed' }))
    await act(async () => {})
    await nextFrame()
    expect(saved).toEqual([])
    expect(document.activeElement).toBe(reason())
    expect(announcement().textContent).toBe(text)
    expect(card('Gnome Past').querySelector('.roll-result__calc')!.textContent).toBe('Rolled d6: 1 · Modifier +0 · Total 1')
  })

  it('FR-DEC-023: with every table decided, "Roll all undecided" is disabled, without the count, out of the tab order, with the reason visible and linked (roll-all-none)', async () => {
    const { session } = setup({
      document: gnome({ [AGE]: writtenEntry(), [FATE]: chosenEntry('3-10'), [OMEN]: chosenEntry('4-11'), [PAST]: chosenEntry('1-3'), [FOE]: chosenEntry('1-10') }),
    })
    const rollAllCommand = vi.spyOn(session, 'rollAll')
    renderBuilder('story')
    await screen.findByRole('region', { name: 'Gnome Age' })
    const rollAll = within(main()).getByRole('button', { name: 'Roll all undecided' })
    expect(rollAll.hasAttribute('disabled')).toBe(true)
    expect(describedBy(rollAll)).toEqual([REASON])
    expect(reason().className).toContain('typography-meta')
    await userEvent.click(rollAll)
    expect(rollAllCommand).not.toHaveBeenCalled()
  })

  it('FR-DEC-023, FR-CHG-001, FR-CHG-009 (AC-10): Roll all with one table that brings the Madness back opens the dialog of a roll on an open slot; Keep saves nothing and focuses the button; Apply restores it, without an announcement, with the focus on the reason (by-roll-all)', async () => {
    const { session, saved, repository } = setup({
      document: gnome({ [AGE]: chosenEntry('3-7'), [FATE]: chosenEntry('3-10'), [OMEN]: chosenEntry('4-11'), [FOE]: chosenEntry('1-10'), [MADNESS]: madness({ setAside: true }) }),
      random: sequence([3, 3]),
    })
    renderBuilder('story')
    await screen.findByRole('region', { name: 'Gnome Past' })
    const rollAll = within(main()).getByRole('button', { name: 'Roll all undecided · 1' })
    await userEvent.click(rollAll)

    let dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('heading', { level: 2 }).textContent).toBe('Use this roll for Gnome Past?')
    expect(dialogColumn(dialog, 'Current').textContent).toBe('CurrentNot decided yet.')
    expect(dialogColumn(dialog, 'New').textContent).toBe('New4Rolled d6: 4 · Modifier +0 · Total 4Madness +1d6')
    // Sem `change`, a restaurada leva o "depends on".
    expect(items(within(dialog).getByRole('list', { name: 'Will be restored' }))).toEqual(['Madness 1d6: 4 · rolleddepends on Gnome Past'])
    expect(within(dialog).queryByRole('list', { name: 'Will be set aside' })).toBeNull()
    expect(within(dialog).queryByText(IMPACT_D40)).toBeNull()
    expect(within(dialog).queryByText(REROLL_NOTE)).toBeNull()

    await userEvent.click(within(dialog).getByRole('button', { name: 'Keep current result' }))
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await vi.waitFor(() => expect(document.activeElement).toBe(rollAll))
    await nextFrame()
    expect(document.activeElement).toBe(rollAll)
    expect(rollAll.hasAttribute('disabled')).toBe(false)
    expect(repository.save).not.toHaveBeenCalled()

    await userEvent.click(rollAll)
    dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Apply new result' }))
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(within(resultColumn(MADNESS)!).getByText('Rolled 1d6: 4 · Modifier +0 · Total 4')).toBeTruthy()
    await vi.waitFor(() => expect(document.activeElement).toBe(reason()))
    expect(announcement().textContent).toBe('')
    await storySettled(session, saved, 1)
    expect(saved[0].decisions[PAST]).toMatchObject({ mode: 'rolled', entry: '4', rolls: 1 })
    expect(saved[0].decisions[MADNESS]).toEqual(madness())
    expect(document.activeElement).toBe(reason())
  })

  it('FR-DEC-023, FR-CHG-001, FR-CHG-003, FR-CHG-009 (AC-10): Roll all with several tables that brings the Madness back lists one line per table in Current and New; Keep current results focuses the button; Apply new results restores it, with the focus on the reason (by-roll-all)', async () => {
    const { session, saved, repository } = setup({
      document: gnome({ [MADNESS]: madness({ setAside: true }) }),
      random: sequence([...allFaces(4), ...allFaces(4)]),
    })
    renderBuilder('story')
    await screen.findByRole('region', { name: 'Gnome Past' })
    const rollAll = within(main()).getByRole('button', { name: 'Roll all undecided · 5' })
    await userEvent.click(rollAll)

    let dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('heading', { level: 2 }).textContent).toBe('Use these rolls for 5 tables?')
    expect(rows(dialogColumn(dialog, 'Current'))).toEqual(CARDS.map((name) => `${name}: Not decided yet.`))
    expect(rows(dialogColumn(dialog, 'New'))).toEqual([
      'Gnome Age: 8–12 · rolled',
      'Gnome Fate: 3–10 · rolled',
      'Gnome Omen: 12–19 · rolled',
      'Gnome Past: 4 · rolled',
      'Gnome Foe: 1–10 Wolves · rolled',
    ])
    expect(items(within(dialog).getByRole('list', { name: 'Will be restored' }))).toEqual(['Madness 1d6: 4 · rolleddepends on Gnome Past'])
    expect(within(dialog).queryByRole('list', { name: 'Will be set aside' })).toBeNull()
    expect(within(dialog).queryByText(IMPACT_D40)).toBeNull()
    expect(within(dialog).queryByText(REROLL_NOTE)).toBeNull()
    expect(within(dialog).queryByRole('button', { name: 'Keep current result' })).toBeNull()

    await userEvent.click(within(dialog).getByRole('button', { name: 'Keep current results' }))
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await vi.waitFor(() => expect(document.activeElement).toBe(rollAll))
    await nextFrame()
    expect(document.activeElement).toBe(rollAll)
    expect(within(main()).getByText('0 of 5 decided')).toBeTruthy()
    expect(repository.save).not.toHaveBeenCalled()

    await userEvent.click(rollAll)
    dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Apply new results' }))
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await vi.waitFor(() => expect(document.activeElement).toBe(reason()))
    expect(announcement().textContent).toBe('')
    expect(within(resultColumn(MADNESS)!).getByText('Rolled 1d6: 4 · Modifier +0 · Total 4')).toBeTruthy()
    await storySettled(session, saved, 1)
    expect(TABLE_KEYS.map((key) => saved[0].decisions[key])).toMatchObject(TABLE_KEYS.map(() => ({ mode: 'rolled', rolls: 1 })))
    expect(saved[0].decisions[MADNESS]).toEqual(madness())
  })
})
// FEAT-012 T6 (SCR-WEB-009, SCR-WEB-010, SCR-WEB-007, SCR-WEB-003): o pacote real, servido pelo mesmo `fetch` falso, porque
// o AC-11 e o AC-12 citam o Dwarf, a Background 12 e 13 e o Human (como o src/engine/core-view.test.ts). Os nomes digitados
// são inventados (P22).
files['/packs/sotdl.core.json'] = corePack

describe('Story and Professions & languages: languages granted by a result (FEAT-012)', () => {
  afterEach(cleanup)

  const CORE = 'sotdl.core'
  const HATRED = 'ancestry=dwarf/hated-creature'
  const BACKGROUND = 'ancestry=dwarf/background'
  const LANGUAGE = `${BACKGROUND}=13/language`
  const NAME = `${LANGUAGE}=secret-language/name`
  const DWARF_TABLES = [HATRED, 'ancestry=dwarf/age', 'ancestry=dwarf/build', 'ancestry=dwarf/appearance', BACKGROUND, 'ancestry=dwarf/personality']
  const NAMED = "Thieves' Hand"
  const RENAMED = 'Lantern Cant'
  const HELP = 'Type its name, as you and your GM decide. Up to 100 characters.'
  const LIMIT = "You've reached the limit. Text past 100 characters isn't kept."
  const EMPTY = "Type a name first. Spaces alone don't count."
  const TOO_LONG = 'Use a name of 100 characters or fewer.'
  const LATER = 'Or decide later: it stays in Open decisions.'
  const OPTIONS = ['Common Tongue', 'Dark Speech', 'Dwarfish', 'Elvish', 'High Archaic', 'Trollish', 'Secret Language', 'Dead Languages']
  const REASON = 'Every table in this step has a result.'

  /** O Dwarf do core escolhido (ou a ancestralidade dada), com as decisões dadas (no formato gravado). */
  function dwarf(decisions: Record<string, unknown> = {}, ancestry = 'ancestry:dwarf') {
    const document = stored({ ancestry }, [CORE])
    return { ...document, decisions: { ...document.decisions, ...decisions } }
  }
  const entry = (value: string) => ({ mode: 'chosen', value, book: CORE })
  const language = (id: string) => ({ mode: 'chosen', value: `language:${id}` })
  const named = (text = NAMED) => ({ mode: 'written', text })
  /** A Background 13 com o Secret Language e, se dado, o nome. */
  const secret = (name?: string) =>
    dwarf({ [BACKGROUND]: entry('13'), [LANGUAGE]: language('secret-language'), ...(name !== undefined && { [NAME]: named(name) }) })

  const background = () => card('Dwarf Background')
  const languages = () => within(background()).getByRole('radiogroup', { name: 'Extra language' })
  const option = (name: string) => within(languages()).getByRole('radio', { name: `${name} CORE p.10` }) as HTMLInputElement
  const box = () => document.getElementById(slotElementId(LANGUAGE))!
  const nameField = () => within(background()).getByRole('textbox', { name: 'Secret Language name' }) as HTMLInputElement
  const nameBlock = () => document.getElementById(`${slotElementId(NAME)}-result`)
  const action = (name: string) => within(background()).getByRole('button', { name })
  const chips = (scope: Element) => [...scope.querySelectorAll('.effect-chip')].map((chip) => chip.textContent)
  const main = () => screen.getByRole('main')
  const aside = () => screen.getByRole('complementary', { name: 'Summary' })
  const gained = () => aside().querySelector('.live-summary__languages')?.textContent
  /** O nome acessível de uma opção da grade de idiomas, pelos ids do `aria-labelledby`. */
  const labelOf = (radio: Element) =>
    (radio.getAttribute('aria-labelledby') ?? '')
      .split(' ')
      .map((id) => document.getElementById(id)?.textContent)
      .join(' ')
  const dialogColumn = (dialog: HTMLElement, name: string) => within(dialog).getByRole('heading', { level: 3, name }).parentElement!

  async function story(options: Parameters<typeof setup>[0]) {
    const result = setup(options)
    renderBuilder('story')
    await screen.findByRole('region', { name: 'Dwarf Background' })
    return result
  }

  it('FR-DEC-010, FR-DEC-013, FR-DEC-011, FR-STEP-015: with the Background 13 chosen, the card shows "Language +1 (choose)" and the Extra language box below the result column, outside it, with the eight options in order, Common Tongue and Dwarfish disabled as "already yours", the typed ones enabled, nothing marked and the footer (grant-chips, language-open)', async () => {
    const { session } = await story({ document: dwarf({ [BACKGROUND]: entry('13') }) })
    const decide = vi.spyOn(session, 'decide')
    const column = resultColumn(BACKGROUND)!
    expect(chips(column)).toEqual(['Language +1 (choose)'])

    // A caixa: fora da coluna, depois dela, no corpo do cartão; sem papel nem nome; alvo do `?slot=`; sem as classes da coluna.
    const subdecision = box()
    expect(column.contains(subdecision)).toBe(false)
    expect(subdecision.parentElement!.className).toBe('roll-card__body')
    expect(column.compareDocumentPosition(subdecision) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(subdecision.className).toBe('subdecision language-box')
    expect(subdecision.getAttribute('tabindex')).toBe('-1')
    expect(subdecision.hasAttribute('role')).toBe(false)
    expect(subdecision.hasAttribute('aria-labelledby')).toBe(false)
    expect(subdecision.querySelector('[class*="roll-result"]')).toBeNull()

    // A pergunta é um `p` em label, que nomeia o grupo (C9).
    const question = within(subdecision).getByText('Extra language')
    expect(question.tagName).toBe('P')
    expect(question.className).toBe('typography-label')
    expect(languages().getAttribute('aria-labelledby')).toBe(question.id)
    expect(languages().hasAttribute('aria-label')).toBe(false)

    // As oito opções na ordem do pacote, nome e selo pelo `aria-labelledby`; o motivo fora do nome, por `aria-describedby`.
    const radios = within(languages()).getAllByRole('radio') as HTMLInputElement[]
    expect(radios.map(labelOf)).toEqual(OPTIONS.map((name) => `${name} CORE p.10`))
    expect(radios.map((radio) => radio.disabled)).toEqual([true, false, true, false, false, false, false, false])
    for (const name of ['Common Tongue', 'Dwarfish']) {
      expect(describedBy(option(name))).toEqual(['already yours'])
      expect(option(name).closest('label')!.textContent).toBe(`${name}CORE p.10 · already yours`)
      expect(option(name).closest('label')!.hasAttribute('data-disabled')).toBe(true)
    }
    for (const name of ['Elvish', 'Secret Language', 'Dead Languages']) {
      expect(option(name).hasAttribute('aria-describedby')).toBe(false)
      expect(option(name).closest('label')!.hasAttribute('data-focus-ring')).toBe(true)
    }
    expect(radios.some((radio) => radio.checked)).toBe(false)
    expect(within(subdecision).getByText(LATER)).toBeTruthy()

    // A pendência sai da lista não-tabela da etapa: está no cartão.
    expect(main().querySelector('.fallback-list')).toBeNull()
    expect(within(main()).getByText('1 of 7 decided')).toBeTruthy()
    expect(within(main()).getByText('6 open')).toBeTruthy()

    // O desabilitado não chama comando.
    await userEvent.click(option('Dwarfish'))
    expect(decide).not.toHaveBeenCalled()
  })

  it('FR-STEP-015, FR-DEC-010: the Background 12 shows "Profession +1 (Artisan)" after the effects, opens no slot, and Write grants nothing (grant-chips)', async () => {
    await story({ document: dwarf({ [BACKGROUND]: entry('12') }) })
    expect(chips(resultColumn(BACKGROUND)!)).toEqual(['Profession +1 (Artisan)'])
    expect(within(background()).queryByRole('radiogroup', { name: 'Extra language' })).toBeNull()
    expect(within(main()).getByText('1 of 6 decided')).toBeTruthy()
    cleanup()

    await story({ document: dwarf({ [BACKGROUND]: { mode: 'written', text: 'Raised among tinkers.', book: CORE } }) })
    expect(chips(background())).toEqual([])
    expect(within(background()).queryByRole('radiogroup', { name: 'Extra language' })).toBeNull()
  })

  it('FR-DEC-010, NFR-REL-001 (AC-11): choosing Elvish decides on click before the save ends, with the focus kept on the radio; the box turns solid with "Decided.", the chip says Elvish, and Gained so far lists it; the same value calls no command (language-decided)', async () => {
    const { session, control, saved } = await story({ document: dwarf({ [BACKGROUND]: entry('13') }), holdSave: true })
    const decide = vi.spyOn(session, 'decide')
    await userEvent.click(option('Elvish'))

    expect(decide).toHaveBeenCalledWith(LANGUAGE, 'language:elvish')
    expect(option('Elvish').checked).toBe(true)
    expect(option('Elvish').closest('label')!.querySelector('svg')!.getAttribute('aria-hidden')).toBe('true')
    expect(box().className).toBe('subdecision language-box subdecision--decided')
    expect(within(box()).getByText('Decided.')).toBeTruthy()
    expect(within(box()).queryByText(LATER)).toBeNull()
    expect(chips(resultColumn(BACKGROUND)!)).toEqual(['Language +1 (Elvish)'])
    expect(gained()).toBe('Common Tongue (speak), Dwarfish (speak, read, write), Elvish (speak)')
    expect(within(main()).getByText('2 of 7 decided')).toBeTruthy()
    expect(document.activeElement).toBe(option('Elvish'))
    expect(saved).toEqual([])
    await nextFrame()
    expect(document.activeElement).toBe(option('Elvish'))

    control.release()
    await storySettled(session, saved, 1)
    expect(saved[0].decisions[LANGUAGE]).toEqual({ mode: 'chosen', value: 'language:elvish', logged: 1 })
    expect(document.activeElement).toBe(option('Elvish'))

    await userEvent.click(option('Elvish'))
    expect(decide).toHaveBeenCalledTimes(1)
  })

  it('FR-CHAR-010, NFR-REL-001 (AC-11): when the saves fail, the chosen language and the name stay with the frame alert, and the end of each save does not move the focus', async () => {
    const { session, control, saved } = await story({ document: dwarf({ [BACKGROUND]: entry('13') }), holdSave: true, failSave: true })
    await userEvent.click(option('Secret Language'))
    expect(option('Secret Language').checked).toBe(true)
    expect(nameField().value).toBe('')
    control.release()
    expect((await screen.findByRole('alert')).textContent).toMatch(/Your last choice wasn't saved/)
    await act(async () => {})
    await nextFrame()
    expect(document.activeElement).toBe(option('Secret Language'))

    control.hold()
    await userEvent.type(nameField(), NAMED)
    await userEvent.click(action('Use this name'))
    expect(within(nameBlock()!).getByText(NAMED)).toBeTruthy()
    await vi.waitFor(() => expect(document.activeElement).toBe(nameBlock()))
    control.release()
    await vi.waitFor(() => expect(session.getSnapshot()).toMatchObject({ save: 'failed' }))
    await act(async () => {})
    await nextFrame()
    expect(screen.getByRole('alert').textContent).toMatch(/Your last choice wasn't saved/)
    expect(document.activeElement).toBe(nameBlock())
    expect(box().className).toContain('subdecision--decided')
    expect(saved).toEqual([])
  })

  it('FR-DEC-017, FR-CHG-002: switching the language with no name decided applies directly: the new option is marked, the open name slot of Secret Language goes away, and the focus stays on the radio (language-switch)', async () => {
    const { session, saved } = await story({ document: secret() })
    expect(nameField()).toBeTruthy()
    await userEvent.click(option('Elvish'))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(option('Elvish').checked).toBe(true)
    expect(option('Secret Language').checked).toBe(false)
    expect(within(background()).queryByRole('textbox')).toBeNull()
    expect(document.getElementById(slotElementId(NAME))).toBeNull()
    await storySettled(session, saved, 1)
    expect(document.activeElement).toBe(option('Elvish'))
  })

  it('FR-DEC-017, FR-CHG-001, FR-CHG-004, FR-CHG-009, FR-CHG-018: Secret Language → Elvish with the name decided opens the by-language dialog with the name set aside; Keep returns the focus to the radio with Secret Language still marked; Apply marks Elvish with the focus on it; going back restores the name (by-language, applied-language)', async () => {
    const { session, saved, repository } = await story({ document: secret(NAMED) })
    await userEvent.click(option('Elvish'))
    let dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('heading', { level: 2 }).textContent).toBe('Change your extra language from Secret Language to Elvish?')
    expect(dialogColumn(dialog, 'Current').textContent).toBe('CurrentSecret LanguageCORE p.10')
    expect(dialogColumn(dialog, 'New').textContent).toBe('NewElvishCORE p.10')
    const setAside = within(dialog).getByRole('list', { name: 'Will be set aside' })
    expect(items(setAside)).toEqual([`Secret Language name${NAMED}`])
    const [line] = within(setAside).getAllByRole('listitem')
    expect(line.querySelector('.decision-line > span')!.textContent).toBe('Secret Language name')
    expect(line.querySelector('.written-text')!.textContent).toBe(NAMED)
    expect(line.querySelector('.typography-badge')).toBeNull()
    expect(within(dialog).getByText(IMPACT_D40)).toBeTruthy()
    expect(within(dialog).queryByRole('list', { name: 'Will be restored' })).toBeNull()

    await userEvent.click(within(dialog).getByRole('button', { name: 'Keep current language' }))
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await vi.waitFor(() => expect(document.activeElement).toBe(option('Elvish')))
    expect(option('Secret Language').checked).toBe(true)
    expect(within(nameBlock()!).getByText(NAMED)).toBeTruthy()
    expect(repository.save).not.toHaveBeenCalled()

    await userEvent.click(option('Elvish'))
    dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Apply new language' }))
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(option('Elvish').checked).toBe(true)
    expect(nameBlock()).toBeNull()
    await vi.waitFor(() => expect(document.activeElement).toBe(option('Elvish')))
    await storySettled(session, saved, 1)
    expect(saved[0].decisions[NAME]).toMatchObject({ mode: 'written', text: NAMED, setAside: true })

    // A volta ao Secret Language é só restauração, com o nome.
    await userEvent.click(option('Secret Language'))
    dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('heading', { level: 2 }).textContent).toBe('Change your extra language from Elvish to Secret Language?')
    expect(items(within(dialog).getByRole('list', { name: 'Will be restored' }))).toEqual([`Secret Language name${NAMED}`])
    expect(within(dialog).queryByRole('list', { name: 'Will be set aside' })).toBeNull()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Apply new language' }))
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(within(nameBlock()!).getByText(NAMED)).toBeTruthy()
    await vi.waitFor(() => expect(document.activeElement).toBe(option('Secret Language')))
  })

  it('FR-DEC-017, FR-CHG-001, FR-CHG-003, FR-CHG-004, FR-CHG-005: Choose → Choose of the Background with Elvish decided shows the chips in Current and New and sets aside "Extra language: Elvish"; Apply focuses the entry used; choosing 13 again restores it; with Secret Language named, the name line depends on Extra language', async () => {
    const { session, saved } = await story({ document: dwarf({ [BACKGROUND]: entry('13'), [LANGUAGE]: language('elvish') }) })
    await userEvent.click(entryRadio('Dwarf Background', '2 CORE p.19'))
    let dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('heading', { level: 2 }).textContent).toBe('Change Dwarf Background from 13 to 2?')
    expect(chips(dialogColumn(dialog, 'Current'))).toEqual(['Language +1 (Elvish)'])
    expect(chips(dialogColumn(dialog, 'New'))).toEqual([])
    const setAside = within(dialog).getByRole('list', { name: 'Will be set aside' })
    expect(items(setAside)).toEqual(['Extra language: Elvish'])
    const [line] = within(setAside).getAllByRole('listitem')
    expect(line.querySelector('.typography-badge')!.textContent).toBe('Elvish')
    expect(line.querySelector('.decision-line > span')!.textContent).toBe('Extra language: Elvish')

    await userEvent.click(within(dialog).getByRole('button', { name: 'Apply new result' }))
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(document.getElementById(slotElementId(LANGUAGE))).toBeNull()
    await vi.waitFor(() => expect(document.activeElement).toBe(entryRadio('Dwarf Background', '2 CORE p.19')))
    await storySettled(session, saved, 1)

    await userEvent.click(entryRadio('Dwarf Background', '13 CORE p.19'))
    dialog = await screen.findByRole('dialog')
    expect(chips(dialogColumn(dialog, 'New'))).toEqual(['Language +1 (Elvish)'])
    expect(items(within(dialog).getByRole('list', { name: 'Will be restored' }))).toEqual(['Extra language: Elvish'])
    await userEvent.click(within(dialog).getByRole('button', { name: 'Apply new result' }))
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(option('Elvish').checked).toBe(true)
    await vi.waitFor(() => expect(document.activeElement).toBe(entryRadio('Dwarf Background', '13 CORE p.19')))
    cleanup()

    // Com o Secret Language nomeado: o chip com o idioma, nunca o nome digitado; as duas linhas, a do nome com "depends on".
    await story({ document: secret(NAMED) })
    expect(chips(resultColumn(BACKGROUND)!)).toEqual(['Language +1 (Secret Language)'])
    await userEvent.click(entryRadio('Dwarf Background', '2 CORE p.19'))
    dialog = await screen.findByRole('dialog')
    expect(chips(dialogColumn(dialog, 'Current'))).toEqual(['Language +1 (Secret Language)'])
    expect(items(within(dialog).getByRole('list', { name: 'Will be set aside' }))).toEqual([
      'Extra language: Secret Language',
      `Secret Language name${NAMED}depends on Extra language`,
    ])
  })

  it('FR-DEC-009, FR-DEC-010: with Secret Language chosen, the name slot opens inside the box below the grid, with its label, help, limit, live region and "Use this name"; at 100 characters the help says the limit (name-open)', async () => {
    const { session, repository } = await story({ document: secret() })
    const write = vi.spyOn(session, 'write')
    expect(chips(resultColumn(BACKGROUND)!)).toEqual(['Language +1 (Secret Language)'])
    const container = document.getElementById(slotElementId(NAME))!
    expect(container.getAttribute('tabindex')).toBe('-1')
    expect(box().contains(container)).toBe(true)
    expect(languages().compareDocumentPosition(container) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // A caixa continua tracejada, com o rodapé de pendência, até o nome.
    expect(box().className).toBe('subdecision language-box')
    expect(within(box()).getByText(LATER)).toBeTruthy()

    // Campo pelo `<label>` (C9), ajuda pelo `aria-describedby`, limite no campo, sem placeholder.
    const field = nameField()
    expect(field.tagName).toBe('INPUT')
    expect(field.id).toBe(`${slotElementId(NAME)}-field`)
    expect(field.getAttribute('maxlength')).toBe('100')
    expect(field.hasAttribute('placeholder')).toBe(false)
    expect(field.hasAttribute('aria-label')).toBe(false)
    expect(field.value).toBe('')
    expect(describedBy(field)).toEqual([HELP])
    expect(within(container).getByText('Secret Language name').tagName).toBe('LABEL')
    expect(action('Use this name').className).toContain('button-primary')
    expect(within(background()).queryByRole('button', { name: 'Cancel' })).toBeNull()
    const region = container.querySelector('.name-form [aria-live="polite"]')!
    expect(region.textContent).toBe('')
    expect(container.querySelector('[class*="roll-result"]')).toBeNull()

    await userEvent.click(field)
    await userEvent.paste('a'.repeat(101))
    expect(nameField().value).toHaveLength(100)
    expect(describedBy(nameField())).toEqual([`${HELP} ${LIMIT}`])
    expect(nameField().getAttribute('aria-invalid')).toBeNull()
    await userEvent.keyboard('{Backspace}')
    expect(describedBy(nameField())).toEqual([HELP])
    expect(write).not.toHaveBeenCalled()
    expect(repository.save).not.toHaveBeenCalled()
  })

  it('FR-DEC-009, FR-DEC-021, NFR-ACC-001: an empty name is refused in the live region already in the form, by the click with the focus kept on "Use this name" and by Enter with the focus kept on the field; the text stays and nothing is saved (name-refused)', async () => {
    const { session, repository } = await story({ document: secret() })
    const write = vi.spyOn(session, 'write')
    const region = document.getElementById(slotElementId(NAME))!.querySelector('.name-form [aria-live="polite"]')!
    expect(region.textContent).toBe('')

    await userEvent.type(nameField(), '   ')
    const use = action('Use this name')
    await userEvent.click(use)
    expect(write).toHaveBeenCalledWith(NAME, '   ')
    await vi.waitFor(() => expect(region.textContent).toBe(EMPTY))
    expect(document.getElementById(slotElementId(NAME))!.querySelector('.name-form [aria-live="polite"]')).toBe(region)
    expect(region.querySelector('svg')!.getAttribute('aria-hidden')).toBe('true')
    expect(nameField().getAttribute('aria-invalid')).toBe('true')
    expect(describedBy(nameField())).toEqual([HELP, EMPTY])
    expect(nameField().value).toBe('   ')
    expect(document.activeElement).toBe(use)
    await nextFrame()
    expect(document.activeElement).toBe(use)

    // A próxima edição tira a mensagem; Enter no campo envia, e o foco fica no campo.
    await userEvent.type(nameField(), ' ')
    expect(region.textContent).toBe('')
    expect(nameField().getAttribute('aria-invalid')).toBeNull()
    await userEvent.keyboard('{Enter}')
    expect(write).toHaveBeenLastCalledWith(NAME, '    ')
    await vi.waitFor(() => expect(region.textContent).toBe(EMPTY))
    expect(document.activeElement).toBe(nameField())
    await nextFrame()
    expect(document.activeElement).toBe(nameField())
    expect(repository.save).not.toHaveBeenCalled()
  })

  it('FR-DEC-009, NFR-ACC-001: a name over 100 characters, only possible with the field limit removed, is refused by the command with its message in the live region, and nothing is saved (name-refused)', async () => {
    const { session, repository } = await story({ document: secret() })
    const write = vi.spyOn(session, 'write')
    const region = document.getElementById(slotElementId(NAME))!.querySelector('.name-form [aria-live="polite"]')!
    // O `maxLength` impede o caso pela tela: o atributo sai do campo só aqui, para a recusa do comando chegar à tela.
    nameField().removeAttribute('maxlength')
    await userEvent.click(nameField())
    await userEvent.paste('a'.repeat(101))
    expect(nameField().value).toHaveLength(101)
    await userEvent.click(action('Use this name'))
    expect(write).toHaveBeenCalledWith(NAME, 'a'.repeat(101))
    await vi.waitFor(() => expect(region.textContent).toBe(TOO_LONG))
    expect(nameField().getAttribute('aria-invalid')).toBe('true')
    expect(document.activeElement).toBe(action('Use this name'))
    expect(repository.save).not.toHaveBeenCalled()
  })

  it('FR-DEC-009, FR-LOG-003, NFR-REL-001 (AC-11): "Use this name" shows the name block before the save ends, read from its label, with "Change name" and "Undo name"; the box turns solid; the focus goes to the block and stays when the save ends (name-decided)', async () => {
    const { session, control, saved } = await story({ document: secret(), holdSave: true })
    await userEvent.type(nameField(), `  ${NAMED} `)
    await userEvent.click(action('Use this name'))

    const block = nameBlock()!
    expect(block.getAttribute('tabindex')).toBe('-1')
    expect(block.textContent).toBe(`Secret Language name${NAMED}`)
    expect(within(block).getByText('Secret Language name').tagName).toBe('P')
    expect(within(block).getByText(NAMED).className).toContain('name-box__text')
    expect(document.getElementById(slotElementId(NAME))!.querySelector('[class*="roll-result"]')).toBeNull()
    expect(action('Change name').className).toContain('button-secondary')
    expect(action('Undo name').className).toContain('button-secondary')
    expect(within(background()).queryByRole('textbox')).toBeNull()
    expect(box().className).toBe('subdecision language-box subdecision--decided')
    expect(within(box()).getByText('Decided.')).toBeTruthy()
    // O nome nunca vai para o chip.
    expect(chips(resultColumn(BACKGROUND)!)).toEqual(['Language +1 (Secret Language)'])
    expect(gained()).toBe(`Common Tongue (speak), Dwarfish (speak, read, write), ${NAMED} · Secret Language (speak)`)
    await vi.waitFor(() => expect(document.activeElement).toBe(block))
    expect(saved).toEqual([])

    control.release()
    await storySettled(session, saved, 1)
    expect(saved[0].decisions[NAME]).toEqual({ mode: 'written', text: NAMED, logged: 1 })
    expect(document.activeElement).toBe(nameBlock())
  })

  it('FR-DEC-009, FR-DEC-018: "Change name" opens the form in place with the name, the focus and the caret at the end; Cancel and the same name go back to "Change name" without a command; empty is refused with the form open; another name replaces it and focuses the block (name-again)', async () => {
    const { session, saved } = await story({ document: secret(NAMED) })
    const write = vi.spyOn(session, 'write')
    await userEvent.click(action('Change name'))
    expect(nameField().value).toBe(NAMED)
    expect(document.activeElement).toBe(nameField())
    expect(nameField().selectionStart).toBe(NAMED.length)
    expect(action('Use this name').className).toContain('button-primary')
    expect(action('Cancel').className).toContain('button-secondary')

    await userEvent.click(action('Cancel'))
    expect(within(nameBlock()!).getByText(NAMED)).toBeTruthy()
    await vi.waitFor(() => expect(document.activeElement).toBe(action('Change name')))

    await userEvent.click(action('Change name'))
    await userEvent.type(nameField(), ' ')
    await userEvent.click(action('Use this name'))
    expect(nameBlock()).not.toBeNull()
    await vi.waitFor(() => expect(document.activeElement).toBe(action('Change name')))
    expect(write).not.toHaveBeenCalled()

    await userEvent.click(action('Change name'))
    await userEvent.clear(nameField())
    await userEvent.click(action('Use this name'))
    await vi.waitFor(() => expect(within(background()).getByText(EMPTY)).toBeTruthy())
    expect(nameField().value).toBe('')
    expect(action('Cancel')).toBeTruthy()

    await userEvent.type(nameField(), RENAMED)
    await userEvent.click(action('Use this name'))
    expect(within(nameBlock()!).getByText(RENAMED)).toBeTruthy()
    await vi.waitFor(() => expect(document.activeElement).toBe(nameBlock()))
    await storySettled(session, saved, 1)
    expect(saved[0].decisions[NAME]).toEqual({ mode: 'written', text: RENAMED, logged: 1 })
  })

  it('FR-DEC-009, FR-DEC-011, FR-LOG-007: "Undo name" brings the empty field back with the focus on it; the box is dashed again, the name is open in Open decisions, and the language leaves Gained so far (name-undone)', async () => {
    // O nome gravado com o seu `logged`, como todo documento desde a FEAT-011: a marca do clique é consumida quando ele muda.
    const withName = secret(NAMED)
    const { session, saved } = await story({ document: { ...withName, decisions: { ...withName.decisions, [NAME]: { ...named(), logged: 7 } } } })
    expect(gained()).toContain(NAMED)
    await userEvent.click(action('Undo name'))
    expect(nameField().value).toBe('')
    await vi.waitFor(() => expect(document.activeElement).toBe(nameField()))
    expect(box().className).toBe('subdecision language-box')
    expect(within(box()).getByText(LATER)).toBeTruthy()
    expect(within(aside()).getByRole('link', { name: /^Secret Language name\s*Story · Dwarf Background 13$/ })).toBeTruthy()
    expect(gained()).toBe('Common Tongue (speak), Dwarfish (speak, read, write)')
    await storySettled(session, saved, 1)
    expect(saved[0].decisions[NAME]).toBeUndefined()
    expect(document.activeElement).toBe(nameField())
  })

  it('FR-DEC-023, FR-DEC-010, NFR-ACC-001 (AC-9): Roll all that draws the Background 13 opens the Extra language box unrolled, announces "Still open in this step: Extra language." at the end, and takes the focus to the reason (roll-all-grant)', async () => {
    // Hatred d20: 5; Age 3d6: 3 + 5 + 2; Build: 1 + 1 + 1; Appearance: 6 + 6 + 6; Background d20: 13; Personality: 2 + 2 + 2.
    const random = sequence([4, 2, 4, 1, 0, 0, 0, 5, 5, 5, 12, 1, 1, 1])
    const { session, saved } = await story({ document: dwarf(), random })
    await userEvent.click(within(main()).getByRole('button', { name: 'Roll all undecided · 6' }))

    const announcement = main().querySelector('.roll-all [role="status"]')!
    expect(announcement.textContent).toBe(
      'Rolled 6 tables. Dwarf Hatred: 5–6 Beastmen. Dwarf Age: 8–12. Dwarf Build: 3. Dwarf Appearance: 16–18. Dwarf Background: 13. Dwarf Personality: 5–6. Still open in this step: Extra language.',
    )
    expect(chips(resultColumn(BACKGROUND)!)).toEqual(['Language +1 (choose)'])
    expect((within(languages()).getAllByRole('radio') as HTMLInputElement[]).some((radio) => radio.checked)).toBe(false)
    expect(within(main()).getByText('6 of 7 decided')).toBeTruthy()
    expect(within(main()).getByText('1 open')).toBeTruthy()
    expect(within(main()).getByRole('button', { name: 'Roll all undecided' }).hasAttribute('disabled')).toBe(true)
    expect(within(aside()).getByRole('link', { name: /^Extra language\s*Story · Dwarf Background 13$/ })).toBeTruthy()
    await vi.waitFor(() => expect(document.activeElement).toBe(within(main()).getByText(REASON)))
    await storySettled(session, saved, 1)
    expect(saved[0].decisions[LANGUAGE]).toBeUndefined()
    expect(random).toHaveBeenCalledTimes(14)
  })

  it('FR-FLOW-010, FR-FLOW-011: Open decisions names the language slot "Extra language" and the name slot "{Language} name", both resolved in "Story · Dwarf Background 13"; their ?slot= opens the Story with the focus on the box or on the name slot (open-decision-labels)', async () => {
    setup({ document: dwarf({ [BACKGROUND]: entry('13') }) })
    await goTo('#/')
    await goTo('#/characters/c1/ancestry')
    render(<Routed />)
    await stepTitle("What is your character's ancestry?")
    const link = within(aside()).getByRole('link', { name: /^Extra language\s*Story · Dwarf Background 13$/ })
    expect(link.getAttribute('href')).toBe(`#/characters/c1/story?slot=${encodeURIComponent(LANGUAGE)}`)
    await userEvent.click(link)
    await stepTitle("What is your character's story?")
    await nextFrame()
    expect(document.activeElement).toBe(box())
    cleanup()

    setup({ document: secret() })
    await goTo('#/')
    await goTo(`#/characters/c1/story?slot=${encodeURIComponent(NAME)}`)
    render(<Routed />)
    await stepTitle("What is your character's story?")
    expect(within(aside()).getByRole('link', { name: /^Secret Language name\s*Story · Dwarf Background 13$/ })).toBeTruthy()
    await nextFrame()
    expect(document.activeElement).toBe(document.getElementById(slotElementId(NAME)))
  })

  it('FR-CONT-016, FR-CHG-012: in the open notice, the language choice and the name of slots no longer generated show "Extra language: {Language}" and "{Language} name" with the name, from their log entries (open-notice-languages)', async () => {
    const at = '2026-01-01T00:00:00.000Z'
    const step = { id: 'step:story', name: 'Story' }
    const source = { book: CORE, abbr: 'CORE', page: 10 }
    const secretLanguage = { id: 'language:secret-language', name: 'Secret Language' }
    const origin = { id: 'table:dwarf-background', name: 'Dwarf Background' }
    const log = [
      { id: 1, at, kind: 'decision', slot: LANGUAGE, slotKind: 'choose-entity', step, origin, mode: 'chosen', subject: null, source, result: { entity: secretLanguage } },
      { id: 2, at, kind: 'decision', slot: NAME, slotKind: 'name', step, origin: secretLanguage, mode: 'written', subject: secretLanguage, source, result: { text: NAMED } },
    ]
    const document = { ...dwarf({ [LANGUAGE]: { ...language('secret-language'), logged: 1 }, [NAME]: { ...named(), logged: 2 } }), log }
    setup({ document })
    renderBuilder()
    await stepTitle("What is your character's ancestry?")
    const notice = within(main()).getByText(NOTICE_TITLE).closest('.inline-alert') as HTMLElement
    const list = within(notice).getByRole('list', { name: 'Set aside, because the current rules no longer have them:' })
    const lines = within(list).getAllByRole('listitem')
    expect(lines.map((line) => line.querySelector('.decision-line > span')!.textContent)).toEqual(['Extra language: Secret Language', 'Secret Language name'])
    expect(lines[0].querySelector('.typography-badge')!.textContent).toBe('Secret Language')
    expect(lines[1].querySelector('.written-text')!.textContent).toBe(NAMED)
    expect(lines[1].querySelector('.typography-badge')).toBeNull()
  })

  it('FR-STEP-012, FR-FLOW-011: "Decide now" adds "Also open: Extra language." when the Background 13 has no language, and its link goes to the first table not decided, else to the language box (decide-now-open)', async () => {
    const keys: Record<string, string> = { [HATRED]: '1-2', 'ancestry=dwarf/appearance': '3-4', [BACKGROUND]: '13' }
    const all = Object.fromEntries(DWARF_TABLES.map((key) => [key, entry(keys[key] ?? '3')]))
    const withoutHatred = Object.fromEntries(Object.entries(all).filter(([key]) => key !== HATRED))
    const cases: [Record<string, unknown>, string, string | undefined][] = [
      [all, '6 of 6 decided. Also open: Extra language. Go to Story', LANGUAGE],
      [withoutHatred, '5 of 6 decided. Also open: Extra language. Go to Story', HATRED],
      [{ ...all, [LANGUAGE]: language('elvish') }, '6 of 6 decided. Go to Story', undefined],
    ]
    for (const [decisions, text, slot] of cases) {
      setup({ document: dwarf(decisions) })
      renderBuilder()
      await stepTitle("What is your character's ancestry?")
      const line = within(main()).getByText(/ of 6 decided\./)
      expect(line.textContent).toBe(text)
      expect(within(line).getByRole('link', { name: 'Go to Story' }).getAttribute('href')).toBe(
        `#/characters/c1/story${slot ? `?slot=${encodeURIComponent(slot)}` : ''}`,
      )
      cleanup()
    }
  })

  describe('Professions & languages step (AC-12)', () => {
    const PROVISIONAL = "Rolling or choosing your two starting professions isn't available yet."
    async function professionsLanguages(document: unknown) {
      const result = setup({ document })
      renderBuilder('professions-languages')
      await stepTitle('What languages and professions does your character have?')
      return result
    }
    const field = (name: string) => within(main()).getByRole('region', { name })
    const list = (name: string) => within(field(name)).queryByRole('list', { name })

    it('FR-STEP-020, FR-STEP-015: with the Dwarf and the Background 13 with Elvish, the body comes from the step fields: Professions empty with the provisional text, then Languages with what each one does and where it came from; no counter (default)', async () => {
      await professionsLanguages(dwarf({ [BACKGROUND]: entry('13'), [LANGUAGE]: language('elvish') }))
      expect(main().querySelector('.step-header__eyebrow')!.textContent).toBe('Step 4 of 8')
      expect(main().querySelector('.step-header__rule')!.textContent).toBe(
        'Your ancestry and some of your story results give you languages and professions. Each one shows where it came from. CORE p.23',
      )
      expect(main().querySelector('.step-header__counters')).toBeNull()
      // Um `sheet-field` por campo, na ordem do pacote: `section` nomeada pelo `h2`, com a lista nomeada por ele (C9).
      expect(within(main()).getAllByRole('region').map((region) => within(region).getByRole('heading', { level: 2 }).textContent)).toEqual([
        'Professions',
        'Languages',
      ])
      for (const name of ['Professions', 'Languages']) {
        expect(field(name).tagName).toBe('SECTION')
        expect(field(name).getAttribute('aria-labelledby')).toBe(within(field(name)).getByRole('heading', { level: 2 }).id)
      }
      expect(within(field('Professions')).getByText('None yet.')).toBeTruthy()
      expect(within(field('Professions')).getByText(PROVISIONAL)).toBeTruthy()
      expect(list('Professions')).toBeNull()
      expect(list('Languages')!.getAttribute('aria-labelledby')).toBe(field('Languages').getAttribute('aria-labelledby'))
      expect(items(list('Languages')!)).toEqual(['Common TongueSpeakDwarf', 'DwarfishSpeak, read and writeDwarf', 'ElvishSpeakDwarf Background 13'])
      expect(within(main()).queryByText("There's nothing to decide in this step yet.")).toBeNull()
      expect(main().querySelector('.fallback-list')).toBeNull()
      expect(main().querySelector('.sheet-fields [aria-label]')).toBeNull()
    })

    it('FR-STEP-021, FR-FLOW-009, FR-FLOW-011 (UC-007 4a): with the Background 13 and no language, the list ends with the pending line and its link, the header says "1 language still open in Story", and the link opens the Story with the focus on the box (language-pending)', async () => {
      setup({ document: dwarf({ [BACKGROUND]: entry('13') }) })
      await goTo('#/')
      await goTo('#/characters/c1/professions-languages')
      render(<Routed />)
      await stepTitle('What languages and professions does your character have?')
      expect(items(list('Languages')!)).toEqual([
        'Common TongueSpeakDwarf',
        'DwarfishSpeak, read and writeDwarf',
        'Extra languageNot chosen yet. From Dwarf Background 13. Choose it in Story',
      ])
      expect(main().querySelector('.step-header__counters')!.textContent).toBe('1 language still open in Story')
      const link = within(field('Languages')).getByRole('link', { name: 'Choose it in Story' })
      expect(link.getAttribute('href')).toBe(`#/characters/c1/story?slot=${encodeURIComponent(LANGUAGE)}`)
      await userEvent.click(link)
      await stepTitle("What is your character's story?")
      await nextFrame()
      expect(document.activeElement).toBe(box())
    })

    it('FR-STEP-021, FR-DEC-009: with Secret Language not named, the pending line is the name, with "Name it in Story"; named, the line shows the typed name and the language (language-pending, default)', async () => {
      await professionsLanguages(secret())
      expect(items(list('Languages')!).slice(2)).toEqual(['Secret Language nameNot named yet. From Dwarf Background 13. Name it in Story'])
      expect(within(field('Languages')).getByRole('link', { name: 'Name it in Story' }).getAttribute('href')).toBe(
        `#/characters/c1/story?slot=${encodeURIComponent(NAME)}`,
      )
      expect(main().querySelector('.step-header__counters')!.textContent).toBe('1 language still open in Story')
      cleanup()

      await professionsLanguages(secret(NAMED))
      expect(items(list('Languages')!).slice(2)).toEqual([`${NAMED} · Secret LanguageSpeakDwarf Background 13`])
      expect(main().querySelector('.step-header__counters')).toBeNull()
    })

    it('FR-STEP-015: with the Background 12, Artisan is in Professions with its origin, above the provisional text (professions)', async () => {
      await professionsLanguages(dwarf({ [BACKGROUND]: entry('12') }))
      expect(items(list('Professions')!)).toEqual(['ArtisanDwarf Background 12'])
      expect(within(field('Professions')).queryByText('None yet.')).toBeNull()
      expect(within(field('Professions')).getByText(PROVISIONAL)).toBeTruthy()
      expect(items(list('Languages')!)).toEqual(['Common TongueSpeakDwarf', 'DwarfishSpeak, read and writeDwarf'])
    })

    it('FR-STEP-020, FR-STEP-018: with the Human, Common Tongue from Human, no profession, and the language-or-profession slot once in the fallback list with its provisional text, after the fields; the header counts it (human)', async () => {
      await professionsLanguages(dwarf({}, 'ancestry:human'))
      expect(items(list('Languages')!)).toEqual(['Common TongueSpeakHuman'])
      expect(within(field('Professions')).getByText('None yet.')).toBeTruthy()
      expect(within(main()).getAllByText('Extra language or profession')).toHaveLength(1)
      expect(within(main()).getAllByText("You can't make this choice here yet. It stays in Open decisions.")).toHaveLength(1)
      expect(field('Languages').compareDocumentPosition(main().querySelector('.fallback-list')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(main().querySelector('.step-header__counters')!.textContent).toBe('Chosen 0 of 11 open')
    })
  })
})

// FEAT-032 T7 (SCR-WEB-010; ui-design da FEAT-032): as vagas de profissão com Roll, Choose e o nome. Até a T9, o pacote real
// ganha as vagas pelo ajudante `withProfessionSlots`, servido pelo `fetch` falso só nestes testes: cada um o põe ao
// começar, e o `afterEach` volta ao pacote real. Sorteio por sequência fixa (C13); nomes de profissão inventados (P22).
describe('Professions & languages: profession slots with Roll, Choose and the name (FEAT-032 T7)', () => {
  const SERVED = '/packs/sotdl.core.json'
  const WITH_SLOTS = withProfessionSlots(corePack)
  afterEach(() => {
    cleanup()
    files[SERVED] = corePack
  })

  const CORE = 'sotdl.core'
  const P1 = 'profession-1'
  const P2 = 'profession-2'
  const P1_CRIMINAL = `${P1}=3/profession`
  const P1_NAME = `${P1_CRIMINAL}=7/name`
  const P1_COMMON = `${P1}=2/profession`
  const P1_ARTISAN = `${P1_COMMON}=3/name`
  const P2_CRIMINAL = `${P2}=3/profession`
  const TYPES = ['1 Academic Professions', '2 Common Professions', '3 Criminal Professions', '4 Martial Professions', '5 Religious Professions', '6 Wilderness Professions']
  const RULE = 'You start with two professions. Choose each one, roll for it, or trade it for a language. The rest comes from your ancestry and your story. CORE p.23'
  const REGIME = 'The book lets you choose any profession, or roll for one. CORE p.23'
  const NOT_DECIDED = 'Not decided yet. Nothing else waits for it.'
  const LATER = 'Or decide later: it stays in Open decisions.'
  const HELP_7 = 'Look up Criminal Professions 7 in your book and type its name, or agree on one with your GM. Up to 100 characters.'
  const MARK = 'Renamed with GM approval'
  const MARK_HELP = 'Check this if it replaces the name in the book.'
  const EMPTY = "Type a name first. Spaces alone don't count."

  /** O personagem com a ancestralidade dada e as decisões dadas, no formato gravado. */
  function person(decisions: Record<string, unknown> = {}, ancestry = 'ancestry:dwarf') {
    const document = stored({ ancestry }, [CORE])
    return { ...document, decisions: { ...document.decisions, ...decisions } }
  }
  const chosen = (value: string) => ({ mode: 'chosen', value, book: CORE })
  const rolled = (entry: string, face: number) => ({ mode: 'rolled', dice: [face], modifier: 0, total: face, entry, rolls: 1, book: CORE })
  const written = (text: string, approved = false) => ({ mode: 'written', text, ...(approved && { approved: true }) })
  /** A Profession 1 em Criminal 7: escolhida, ou rolada (d6 = 3, d20 = 7); com o nome, se dado. */
  const criminal7 = (how: 'chosen' | 'rolled' = 'chosen', name?: string) => ({
    [P1]: how === 'chosen' ? chosen('3') : rolled('3', 3),
    [P1_CRIMINAL]: how === 'chosen' ? chosen('7') : rolled('7', 7),
    ...(name !== undefined && { [P1_NAME]: written(name) }),
  })

  /** Abre a etapa com as vagas servidas; com `slot`, pelo atalho `?slot=` (FR-FLOW-011). */
  async function slotsStep(options: Parameters<typeof setup>[0], slot?: string) {
    files[SERVED] = WITH_SLOTS
    const result = setup(options)
    render(<Builder route={{ id: 'c1', step: 'professions-languages', ...(slot !== undefined && { slot }) }} />)
    await screen.findByRole('region', { name: 'Profession 1' })
    return result
  }

  const main = () => screen.getByRole('main')
  const aside = () => screen.getByRole('complementary', { name: 'Summary' })
  const region = (n = 1) => screen.getByRole('region', { name: `Profession ${n}` })
  const segments = (n = 1) => within(region(n)).getByRole('radiogroup', { name: `Profession ${n}` })
  const segment = (name: string, n = 1) => within(segments(n)).getByRole('radio', { name }) as HTMLInputElement
  const types = (n = 1) => within(region(n)).getByRole('radiogroup', { name: `Profession ${n} Choose a type.` })
  const entries = (table: string, n = 1) => within(region(n)).getByRole('radiogroup', { name: `Profession ${n} Choose a result from ${table}.` })
  const entryRadio = (table: string, name: string, n = 1) => within(entries(table, n)).getByRole('radio', { name }) as HTMLInputElement
  const button = (name: string, n = 1) => within(region(n)).getByRole('button', { name })
  const nameField = (n = 1) => within(region(n)).getByRole('textbox', { name: `Profession ${n} name` }) as HTMLInputElement
  const approval = (n = 1) => within(region(n)).getByRole('checkbox', { name: MARK }) as HTMLInputElement
  const texts = (scope: Element, selector: string) => [...scope.querySelectorAll(selector)].map((element) => element.textContent)
  const block = (key: string) => document.getElementById(`${slotElementId(key)}-result`)!
  const box = (key: string) => document.getElementById(slotElementId(key))!
  const counters = () => main().querySelector('.step-header__counters')!.textContent

  it('FR-FLOW-009, FR-STEP-016, FR-FLOW-010: the header says "Step 4 of 8 · Choice", the rule for the profession slots and "{d} of {t} decided" in the four cases of the ui-design, with the Human slot left in the fallback list (Contadores)', async () => {
    await slotsStep({ document: person() })
    expect(main().querySelector('.step-header__eyebrow')!.textContent).toBe('Step 4 of 8 · Choice')
    expect(main().querySelector('.step-header__rule')!.textContent).toBe(RULE)
    expect(counters()).toBe('0 of 2 decided2 open')
    expect(main().querySelector('.step-header__counters .pill-counter--done')).toBeNull()
    expect(main().querySelector('.fallback-list')).toBeNull()
    // As duas vagas em Open decisions, pelo `label`, na etapa (open-decision-labels-professions).
    for (const n of [1, 2]) expect(within(aside()).getByRole('link', { name: new RegExp(`^Profession ${n}\\s*Professions & languages$`) })).toBeTruthy()
    cleanup()

    await slotsStep({ document: person(criminal7('rolled')) })
    expect(counters()).toBe('2 of 4 decided2 open')
    expect(within(aside()).getByRole('link', { name: /^Profession 1 name\s*Professions & languages · Criminal Professions 7$/ })).toBeTruthy()
    cleanup()

    await slotsStep({ document: person({ ...criminal7('chosen', 'Bell-counter'), [P2]: chosen('3'), [P2_CRIMINAL]: chosen('8'), [`${P2_CRIMINAL}=8/name`]: written('Fog-seller') }) })
    expect(counters()).toBe('6 of 6 decided')
    expect(main().querySelector('.step-header__counters .pill-counter--done')!.textContent).toBe('6 of 6 decided')
    cleanup()

    await slotsStep({ document: person({}, 'ancestry:human') })
    expect(counters()).toBe('0 of 3 decided3 open')
    // A `language-or-profession` do Human fica na lista do fallback, com o texto provisório, no fim da etapa.
    const fallback = main().querySelector<HTMLElement>('.fallback-list')!
    expect(items(fallback)).toEqual(["Extra language or professionYou can't make this choice here yet. It stays in Open decisions."])
    expect(within(main()).getByRole('region', { name: 'Languages' }).compareDocumentPosition(fallback) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('FR-STEP-016, FR-DEC-002, FR-DEC-012 (slot-empty): one card per root slot before the lists, each with its title, "d6 + d20", the three segments, its own regime line, Choose first with the six types and nothing open; Roll shows "Roll d6 + d20" and changing segments calls no command', async () => {
    const { session } = await slotsStep({ document: person() })
    const roll = vi.spyOn(session, 'roll')
    const choose = vi.spyOn(session, 'choose')
    expect(within(main()).getAllByRole('region').map((element) => within(element).getByRole('heading', { level: 2 }).textContent)).toEqual([
      'Profession 1',
      'Profession 2',
      'Professions',
      'Languages',
    ])
    for (const n of [1, 2]) {
      const card = region(n)
      expect(card.tagName).toBe('SECTION')
      expect(card.id).toBe(slotElementId(`profession-${n}`))
      expect(card.getAttribute('tabindex')).toBe('-1')
      expect(card.querySelector('.roll-card__dice')!.textContent).toBe('d6 + d20')
      expect(card.querySelector('.roll-card__regime')!.textContent).toBe(REGIME)
      const radios = within(segments(n)).getAllByRole('radio') as HTMLInputElement[]
      expect(radios.map((radio) => radio.closest('label')!.textContent)).toEqual(['Roll', 'Choose', 'Trade for a language'])
      expect(radios.map((radio) => radio.checked)).toEqual([false, true, false])
      expect(radios.every((radio) => radio.closest('label')!.hasAttribute('data-focus-ring'))).toBe(true)
      expect(segments(n).className).toBe('segmented-control segmented-control--wrap')
      // Choose: a grade dos tipos, nenhum aberto, sem a grade das entradas.
      const typeRadios = within(types(n)).getAllByRole('radio') as HTMLInputElement[]
      expect(typeRadios.map((radio) => radio.closest('label')!.textContent)).toEqual(TYPES)
      expect(typeRadios.some((radio) => radio.checked || radio.disabled)).toBe(false)
      expect(within(card).queryByRole('radiogroup', { name: /Choose a result from/ })).toBeNull()
      expect(within(card).getByText(NOT_DECIDED)).toBeTruthy()
    }
    await userEvent.click(segment('Roll'))
    const rollButton = button('Roll d6 + d20')
    expect(rollButton.className).toBe('button-primary typography-label')
    expect(rollButton.parentElement!.textContent).toBe(`Roll d6 + d20${NOT_DECIDED}`)
    expect(within(region()).queryByRole('radiogroup', { name: 'Profession 1 Choose a type.' })).toBeNull()
    expect(roll).not.toHaveBeenCalled()
    expect(choose).not.toHaveBeenCalled()
  })

  it('FR-DEC-006, FR-DEC-008, NFR-REL-001 (slot-rolled): "Roll d6 + d20" rolls the root once, and before the save ends the card shows both rolls with their value boxes, the type and the entry lines, the actions and the open name; the focus goes to the result block', async () => {
    const { session, control, saved } = await slotsStep({ document: person(), holdSave: true, random: sequence([2, 6]) })
    const roll = vi.spyOn(session, 'roll')
    await userEvent.click(segment('Roll'))
    await userEvent.click(button('Roll d6 + d20'))
    expect(roll).toHaveBeenCalledTimes(1)
    expect(roll).toHaveBeenCalledWith(P1)

    const result = block(P1)
    expect(result.getAttribute('tabindex')).toBe('-1')
    expect(texts(result, '.roll-value__total')).toEqual(['3', '7'])
    expect(texts(result, '.roll-result__calc')).toEqual(['Rolled d6: 3 · Modifier +0 · Total 3', 'Rolled d20: 7 · Modifier +0 · Total 7'])
    expect(texts(result, '.roll-result__entry')).toEqual(['3 Criminal Professions CORE p.23', '7'])
    expect(texts(result, '.roll-result__note')).toEqual(['No text added for this entry · CORE p.24'])
    // A linha da entrada e a coluna dela, alvos do `?slot=` e do foco do "Roll d20".
    expect(box(P1_CRIMINAL).getAttribute('tabindex')).toBe('-1')
    expect(block(P1_CRIMINAL).getAttribute('tabindex')).toBe('-1')
    expect(result.contains(box(P1_CRIMINAL))).toBe(true)
    expect([button('Reroll d6 + d20').className, button('Reroll d20').className]).toEqual(['button-secondary typography-label', 'button-secondary typography-label'])
    expect(within(region()).getByText('Reroll d20 keeps Criminal Professions.')).toBeTruthy()
    expect(nameField().value).toBe('')
    expect(segment('Roll').checked).toBe(true)
    expect(counters()).toBe('2 of 4 decided2 open')
    expect(saved).toEqual([])
    await nextFrame()
    expect(document.activeElement).toBe(result)

    control.release()
    await storySettled(session, saved, 1)
    expect(saved[0].decisions[P1]).toMatchObject({ mode: 'rolled', entry: '3', rolls: 1 })
    expect(saved[0].decisions[P1_CRIMINAL]).toMatchObject({ mode: 'rolled', entry: '7', rolls: 1 })
    expect(document.activeElement).toBe(result)
  })

  it('FR-DEC-015, FR-DEC-006 (slot-reroll): rerolled on the same type, an entry with no name or the same entry applies at once with the new rolls; "Reroll d20" rolls only the entry and focuses its column', async () => {
    // O mesmo tipo e outra entrada, sem nome: as duas linhas novas, direto.
    const first = await slotsStep({ document: person(criminal7('rolled')), holdSave: true, random: sequence([2, 13]) })
    let roll = vi.spyOn(first.session, 'roll')
    expect(segment('Roll').checked).toBe(true)
    await userEvent.click(button('Reroll d6 + d20'))
    expect(roll).toHaveBeenCalledWith(P1)
    expect(texts(block(P1), '.roll-result__calc')).toEqual(['Rolled d6: 3 · Modifier +0 · Total 3', 'Rolled d20: 14 · Modifier +0 · Total 14'])
    expect(texts(block(P1), '.roll-result__entry')).toEqual(['3 Criminal Professions CORE p.23', '14'])
    expect((first.session.getSnapshot() as { pending?: unknown }).pending).toBeUndefined()
    expect(screen.queryByRole('dialog')).toBeNull()
    await nextFrame()
    expect(document.activeElement).toBe(block(P1))
    cleanup()

    // A mesma entrada, com o nome: direto, e o nome continua.
    const second = await slotsStep({ document: person(criminal7('rolled', 'Bell-counter')), holdSave: true, random: sequence([2, 6]) })
    roll = vi.spyOn(second.session, 'roll')
    await userEvent.click(button('Reroll d6 + d20'))
    expect(roll).toHaveBeenCalledWith(P1)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(texts(block(P1), '.roll-result__calc')).toEqual(['Rolled d6: 3 · Modifier +0 · Total 3', 'Rolled d20: 7 · Modifier +0 · Total 7'])
    expect(block(P1_NAME).textContent).toBe('Profession 1 nameBell-counter')
    await nextFrame()
    expect(document.activeElement).toBe(block(P1))
    cleanup()

    // "Reroll d20", sem nome: só o d20, e o foco na coluna da entrada.
    const third = await slotsStep({ document: person(criminal7('rolled')), holdSave: true, random: sequence([13]) })
    roll = vi.spyOn(third.session, 'roll')
    await userEvent.click(button('Reroll d20'))
    expect(roll).toHaveBeenCalledWith(P1_CRIMINAL)
    expect(texts(block(P1), '.roll-result__calc')).toEqual(['Rolled d6: 3 · Modifier +0 · Total 3', 'Rolled d20: 14 · Modifier +0 · Total 14'])
    await nextFrame()
    expect(document.activeElement).toBe(block(P1_CRIMINAL))
  })

  it('FR-DEC-015, FR-CHG-004 (slot-reroll): when the reroll sets something aside, the command is called and the change waits as pending, with nothing saved (the dialog texts are T8)', async () => {
    // Outro tipo, com o nome decidido.
    const first = await slotsStep({ document: person(criminal7('rolled', 'Bell-counter')), random: sequence([4, 8]) })
    let roll = vi.spyOn(first.session, 'roll')
    await userEvent.click(button('Reroll d6 + d20'))
    expect(roll).toHaveBeenCalledWith(P1)
    expect(first.session.getSnapshot()).toMatchObject({ pending: { kind: 'roll', key: P1 } })
    expect(first.repository.save).not.toHaveBeenCalled()
    cleanup()

    // Só o d20, noutra entrada, com o nome decidido.
    const second = await slotsStep({ document: person(criminal7('rolled', 'Bell-counter')), random: sequence([13]) })
    roll = vi.spyOn(second.session, 'roll')
    await userEvent.click(button('Reroll d20'))
    expect(roll).toHaveBeenCalledWith(P1_CRIMINAL)
    expect(second.session.getSnapshot()).toMatchObject({ pending: { kind: 'roll', key: P1_CRIMINAL } })
    expect(second.repository.save).not.toHaveBeenCalled()
  })

  it('FR-DEC-024, FR-DEC-012, NFR-REL-001 (slot-choose): checking a type only opens its table, with no command; choosing an entry calls choose with the type and the entry from the link, decides before the save ends with the focus on the radio, and the entries grid is not remounted', async () => {
    const { session, control, saved } = await slotsStep({ document: person(), holdSave: true })
    const choose = vi.spyOn(session, 'choose')
    const decide = vi.spyOn(session, 'decide')
    await userEvent.click(within(types()).getByText('Criminal Professions', { exact: true }))
    expect(choose).not.toHaveBeenCalled()
    expect(decide).not.toHaveBeenCalled()
    expect((within(types()).getByRole('radio', { name: '3 Criminal Professions' }) as HTMLInputElement).checked).toBe(true)
    const grid = entries('Criminal Professions')
    const radios = within(grid).getAllByRole('radio') as HTMLInputElement[]
    expect(radios).toHaveLength(20)
    expect(radios.some((radio) => radio.checked || radio.disabled)).toBe(false)
    expect(entryRadio('Criminal Professions', '7 CORE p.24')).toBeTruthy()
    expect(within(region()).getByText(NOT_DECIDED)).toBeTruthy()

    await userEvent.click(within(grid).getByText('7', { exact: true }))
    expect(choose).toHaveBeenCalledWith([
      { key: P1, value: '3' },
      { key: P1_CRIMINAL, value: '7' },
    ])
    expect(entryRadio('Criminal Professions', '7 CORE p.24').checked).toBe(true)
    expect(entries('Criminal Professions')).toBe(grid)
    expect(texts(block(P1), '.roll-result__entry')).toEqual(['3 Criminal Professions CORE p.23', '7'])
    expect(texts(block(P1), '.roll-result__calc')).toEqual([])
    expect(block(P1).querySelector('.roll-value')).toBeNull()
    expect(nameField()).toBeTruthy()
    expect(segment('Choose').checked).toBe(true)
    expect(saved).toEqual([])
    await nextFrame()
    expect(document.activeElement).toBe(entryRadio('Criminal Professions', '7 CORE p.24'))

    control.release()
    await storySettled(session, saved, 1)
    expect(saved[0].decisions[P1]).toMatchObject({ mode: 'chosen', value: '3' })
    expect(saved[0].decisions[P1_CRIMINAL]).toMatchObject({ mode: 'chosen', value: '7' })
    expect(document.activeElement).toBe(entryRadio('Criminal Professions', '7 CORE p.24'))

    // O marcado não chama comando; outro tipo aberto não muda o resultado, que continua dizendo a decisão.
    await userEvent.click(within(entries('Criminal Professions')).getByText('7', { exact: true }))
    expect(choose).toHaveBeenCalledTimes(1)
    await userEvent.click(within(types()).getByText('Martial Professions', { exact: true }))
    expect((within(entries('Martial Professions')).getAllByRole('radio') as HTMLInputElement[]).some((radio) => radio.checked)).toBe(false)
    expect(texts(block(P1), '.roll-result__entry')).toEqual(['3 Criminal Professions CORE p.23', '7'])
    expect(choose).toHaveBeenCalledTimes(1)
  })

  it('FR-DEC-013 (slot-choose, rolled-already-yours): an entry the other slot has is disabled as "already yours" and calls no command; the repeatable ones never are; a roll that lands on it still counts and says so', async () => {
    const { session } = await slotsStep({ document: person({ [P2]: chosen('3'), [P2_CRIMINAL]: chosen('7') }), holdSave: true, random: sequence([2, 6]) })
    const choose = vi.spyOn(session, 'choose')
    await userEvent.click(within(types()).getByText('Criminal Professions', { exact: true }))
    const owned = entryRadio('Criminal Professions', '7 CORE p.24')
    expect(owned.disabled).toBe(true)
    expect(describedBy(owned)).toEqual(['already yours'])
    expect(owned.closest('label')!.textContent).toBe('7CORE p.24 · already yours')
    expect((within(entries('Criminal Professions')).getAllByRole('radio') as HTMLInputElement[]).filter((radio) => radio.disabled)).toEqual([owned])
    await userEvent.click(within(entries('Criminal Professions')).getByText('7', { exact: true }))
    expect(choose).not.toHaveBeenCalled()
    // Na Profession 2, a própria entrada não é "already yours".
    expect(entryRadio('Criminal Professions', '7 CORE p.24', 2).disabled).toBe(false)

    await userEvent.click(segment('Roll'))
    await userEvent.click(button('Roll d6 + d20'))
    expect(texts(block(P1), '.roll-result__entry')).toEqual(['3 Criminal Professions CORE p.23', '7'])
    expect(texts(block(P1), '.roll-result__note')).toEqual(['No text added for this entry · CORE p.24', 'Already yours from another result. It still counts.'])
    cleanup()

    // As `repeatable` (D4): com a Common 3 na Profession 2, a 3 da Profession 1 continua habilitada.
    await slotsStep({ document: person({ [P2]: chosen('2'), [`${P2}=2/profession`]: chosen('3') }) })
    await userEvent.click(within(types()).getByText('Common Professions', { exact: true }))
    expect(entryRadio('Common Professions', '3 Artisan').disabled).toBe(false)
    expect(entryRadio('Common Professions', '3 Artisan').hasAttribute('aria-describedby')).toBe(false)
  })

  it('FR-DEC-006, FR-FLOW-010, FR-FLOW-011 (type-entry-open): with the type decided and the entry open, the entry line says it is not decided, Roll shows "Roll d20", Open decisions lists the table, ?slot= focuses the entry line, and "Roll d20" rolls only it and focuses its column', async () => {
    const { session, control, saved } = await slotsStep({ document: person({ [P1]: chosen('3') }), holdSave: true, random: sequence([6]) }, P1_CRIMINAL)
    expect(document.activeElement).toBe(box(P1_CRIMINAL))
    expect(within(aside()).getByRole('link', { name: /^Criminal Professions\s*Professions & languages · Profession 1$/ })).toBeTruthy()
    expect(counters()).toBe('1 of 3 decided2 open')
    // Choose (o modo da raiz): o tipo da decisão aberto, sem entrada marcada; a linha da entrada sem decisão.
    expect(segment('Choose').checked).toBe(true)
    expect((within(entries('Criminal Professions')).getAllByRole('radio') as HTMLInputElement[]).some((radio) => radio.checked)).toBe(false)
    expect(texts(block(P1), '.roll-result__entry')).toEqual(['3 Criminal Professions CORE p.23'])
    expect(box(P1_CRIMINAL).textContent).toBe(NOT_DECIDED)

    const roll = vi.spyOn(session, 'roll')
    await userEvent.click(segment('Roll'))
    expect(button('Roll d20').className).toBe('button-primary typography-label')
    expect(box(P1_CRIMINAL).contains(button('Roll d20'))).toBe(true)
    expect(button('Roll d6 + d20').className).toBe('button-secondary typography-label')
    expect(within(region()).queryByText(/keeps/)).toBeNull()
    await userEvent.click(button('Roll d20'))
    expect(roll).toHaveBeenCalledWith(P1_CRIMINAL)
    expect(texts(block(P1), '.roll-result__calc')).toEqual(['Rolled d20: 7 · Modifier +0 · Total 7'])
    expect(within(region()).getByText('Reroll d20 keeps Criminal Professions.')).toBeTruthy()
    expect(button('Roll d6 + d20')).toBeTruthy()
    expect(saved).toEqual([])
    await nextFrame()
    expect(document.activeElement).toBe(block(P1_CRIMINAL))
    control.release()
    await storySettled(session, saved, 1)
  })

  it('FR-DEC-009, FR-STEP-019, FR-FLOW-011, NFR-REL-001 (profession-name-open, profession-named): the dashed box has the field "Profession 1 name" with its help and limit, the GM mark unchecked and "Use this name"; checking the mark writes nothing; "Use this name" writes the name with the mark, which shows before the save ends with the focus on the name block', async () => {
    const { session, control, saved } = await slotsStep({ document: person(criminal7()), holdSave: true }, P1_NAME)
    const write = vi.spyOn(session, 'write')
    const container = box(P1_NAME)
    expect(document.activeElement).toBe(container)
    expect(container.className).toBe('subdecision profession-name')
    expect(container.getAttribute('tabindex')).toBe('-1')
    expect(nameField().maxLength).toBe(100)
    expect(describedBy(nameField())).toEqual([HELP_7])
    expect(within(container).getByText(LATER)).toBeTruthy()

    // C4: o `checkbox` no DOM: o `input` com o nome pelo rótulo e a frase por `aria-describedby`; o `label` desenha a caixa e o anel.
    const mark = approval()
    expect(mark.type).toBe('checkbox')
    expect(mark.hasAttribute('aria-label')).toBe(false)
    expect(describedBy(mark)).toEqual([MARK_HELP])
    expect(mark.checked).toBe(false)
    const label = mark.closest('label')!
    expect(label.className).toBe('checkbox typography-body')
    expect(label.hasAttribute('data-focus-ring')).toBe(true)
    expect(label.querySelector('.checkbox__box')!.getAttribute('aria-hidden')).toBe('true')
    mark.focus()
    await userEvent.keyboard(' ')
    expect(approval().checked).toBe(true)
    expect(label.hasAttribute('data-selected')).toBe(true)
    expect(document.activeElement).toBe(approval())
    await userEvent.click(within(container).getByText(MARK))
    expect(approval().checked).toBe(false)
    await userEvent.click(within(container).getByText(MARK))
    expect(approval().checked).toBe(true)
    expect(write).not.toHaveBeenCalled()

    // O rascunho e a marca sobrevivem à troca de segmento.
    await userEvent.type(nameField(), 'Bell-counter')
    await userEvent.click(segment('Roll'))
    await userEvent.click(segment('Choose'))
    expect(nameField().value).toBe('Bell-counter')
    expect(approval().checked).toBe(true)

    await userEvent.click(button('Use this name'))
    expect(write).toHaveBeenCalledWith(P1_NAME, 'Bell-counter', { approved: true })
    expect(block(P1_NAME).textContent).toBe(`Profession 1 nameBell-counter${MARK}`)
    expect(box(P1_NAME).className).toBe('subdecision profession-name subdecision--decided')
    expect(within(box(P1_NAME)).getByText('Decided.')).toBeTruthy()
    expect(within(box(P1_NAME)).queryByText(LATER)).toBeNull()
    expect([button('Change name').className, button('Undo name').className]).toEqual(['button-secondary typography-label', 'button-secondary typography-label'])
    expect(counters()).toBe('3 of 4 decided1 open')
    expect(saved).toEqual([])
    await nextFrame()
    expect(document.activeElement).toBe(block(P1_NAME))

    control.release()
    await storySettled(session, saved, 1)
    expect(saved[0].decisions[P1_NAME]).toEqual({ mode: 'written', text: 'Bell-counter', approved: true, logged: 1 })
    expect(document.activeElement).toBe(block(P1_NAME))
  })

  it('FR-DEC-009 (profession-name-open, profession-name-refused): an empty name is refused in the live region with the focus where it was, and the field and the mark stay as they were; Enter sends the name', async () => {
    const { session, control, saved } = await slotsStep({ document: person(criminal7()), holdSave: true })
    const write = vi.spyOn(session, 'write')
    await userEvent.type(nameField(), '   ')
    await userEvent.click(within(region()).getByText(MARK))
    await userEvent.click(button('Use this name'))
    expect(write).toHaveBeenCalledWith(P1_NAME, '   ', { approved: true })
    const error = await within(region()).findByText(EMPTY)
    expect(error.closest('[aria-live="polite"]')).toBeTruthy()
    expect(nameField().getAttribute('aria-invalid')).toBe('true')
    expect(document.activeElement).toBe(button('Use this name'))
    expect(nameField().value).toBe('   ')
    expect(approval().checked).toBe(true)

    // Pelo Enter, o foco fica no campo; a próxima edição tira a mensagem.
    await userEvent.click(nameField())
    await userEvent.keyboard('{Enter}')
    expect(await within(region()).findByText(EMPTY)).toBeTruthy()
    expect(document.activeElement).toBe(nameField())
    await userEvent.clear(nameField())
    expect(within(region()).queryByText(EMPTY)).toBeNull()
    await userEvent.click(within(region()).getByText(MARK))
    await userEvent.type(nameField(), 'Fog-seller{Enter}')
    expect(write).toHaveBeenLastCalledWith(P1_NAME, 'Fog-seller', { approved: false })
    expect(block(P1_NAME).textContent).toBe('Profession 1 nameFog-seller')
    control.release()
    await storySettled(session, saved, 1)
  })

  it('FR-DEC-009, FR-STEP-019 (profession-name-again): "Change name" opens the form with the name and the mark, the focus in the field at the end; Cancel and the same trimmed name with the same mark close it with no command; changing only the mark writes, and another name keeps the mark as the form has it', async () => {
    const { session, control, saved } = await slotsStep({ document: person(criminal7('chosen', 'Bell-counter')), holdSave: true })
    const write = vi.spyOn(session, 'write')
    await userEvent.click(button('Change name'))
    expect(nameField().value).toBe('Bell-counter')
    expect(approval().checked).toBe(false)
    expect(document.activeElement).toBe(nameField())
    expect(nameField().selectionStart).toBe('Bell-counter'.length)
    expect(button('Use this name')).toBeTruthy()

    await userEvent.click(button('Cancel'))
    expect(document.activeElement).toBe(button('Change name'))
    await userEvent.click(button('Change name'))
    await userEvent.type(nameField(), '  ')
    await userEvent.click(button('Use this name'))
    expect(document.activeElement).toBe(button('Change name'))
    expect(write).not.toHaveBeenCalled()

    // Só a marca: uma mudança.
    await userEvent.click(button('Change name'))
    await userEvent.click(within(region()).getByText(MARK))
    await userEvent.click(button('Use this name'))
    expect(write).toHaveBeenCalledWith(P1_NAME, 'Bell-counter', { approved: true })
    expect(block(P1_NAME).textContent).toBe(`Profession 1 nameBell-counter${MARK}`)
    await nextFrame()
    expect(document.activeElement).toBe(block(P1_NAME))
    control.release()
    await storySettled(session, saved, 1)

    // Outro nome: o formulário abre com a marca atual, e ela vai como está nele.
    control.hold()
    await userEvent.click(button('Change name'))
    expect(approval().checked).toBe(true)
    await userEvent.clear(nameField())
    await userEvent.type(nameField(), 'Fog-seller')
    await userEvent.click(button('Use this name'))
    expect(write).toHaveBeenLastCalledWith(P1_NAME, 'Fog-seller', { approved: true })
    expect(block(P1_NAME).textContent).toBe(`Profession 1 nameFog-seller${MARK}`)
    control.release()
    await storySettled(session, saved, 2)
  })

  it('FR-DEC-009 (profession-name-undone): "Undo name" clears the name, and the open form comes back empty and unchecked in the dashed box, with the focus in the field, before the save ends', async () => {
    const { session, control, saved } = await slotsStep({ document: person({ ...criminal7('chosen'), [P1_NAME]: { ...written('Bell-counter', true), logged: 7 } }), holdSave: true })
    const clear = vi.spyOn(session, 'clear')
    expect(block(P1_NAME).textContent).toBe(`Profession 1 nameBell-counter${MARK}`)
    await userEvent.click(button('Undo name'))
    expect(clear).toHaveBeenCalledWith(P1_NAME)
    expect(nameField().value).toBe('')
    expect(approval().checked).toBe(false)
    expect(box(P1_NAME).className).toBe('subdecision profession-name')
    expect(within(box(P1_NAME)).getByText(LATER)).toBeTruthy()
    expect(counters()).toBe('2 of 4 decided2 open')
    expect(saved).toEqual([])
    await nextFrame()
    expect(document.activeElement).toBe(nameField())
    control.release()
    await storySettled(session, saved, 1)
    expect(saved[0].decisions[P1_NAME]).toBeUndefined()
  })

  it('FR-STEP-019, FR-DEC-010 (printed-name): the Common 3 shows Artisan in a solid box, out of the counters, with "Change name"; a typed name shows next to Artisan, and "Undo name" goes back to Artisan with the focus on the name block', async () => {
    const { session, control, saved } = await slotsStep({ document: person({ [P1]: chosen('2'), [P1_COMMON]: chosen('3') }), holdSave: true })
    const write = vi.spyOn(session, 'write')
    const clear = vi.spyOn(session, 'clear')
    const container = box(P1_ARTISAN)
    expect(container.className).toBe('subdecision profession-name subdecision--decided')
    expect(block(P1_ARTISAN).textContent).toBe('Profession 1 nameArtisanThe name that comes with this entry. You can use your own instead.')
    expect(within(container).queryByText(LATER)).toBeNull()
    expect(within(container).queryByText('Decided.')).toBeNull()
    expect(within(container).queryByRole('textbox')).toBeNull()
    expect(within(container).queryByRole('button', { name: 'Undo name' })).toBeNull()
    expect(counters()).toBe('2 of 3 decided1 open')
    expect(texts(block(P1), '.roll-result__entry')).toEqual(['2 Common Professions CORE p.23', '3 Artisan'])

    await userEvent.click(button('Change name'))
    expect(nameField().value).toBe('')
    expect(describedBy(nameField())).toEqual(['Type the name to use instead of Artisan. Up to 100 characters.'])
    expect(approval().checked).toBe(false)
    expect(document.activeElement).toBe(nameField())
    await userEvent.click(button('Cancel'))
    expect(document.activeElement).toBe(button('Change name'))
    expect(write).not.toHaveBeenCalled()

    await userEvent.click(button('Change name'))
    await userEvent.type(nameField(), 'Lamp-mender')
    await userEvent.click(button('Use this name'))
    expect(write).toHaveBeenCalledWith(P1_ARTISAN, 'Lamp-mender', { approved: false })
    expect(block(P1_ARTISAN).textContent).toBe('Profession 1 nameLamp-mender · Artisan')
    expect(within(box(P1_ARTISAN)).queryByText('Decided.')).toBeNull()
    expect(button('Undo name')).toBeTruthy()
    await nextFrame()
    expect(document.activeElement).toBe(block(P1_ARTISAN))
    control.release()
    await storySettled(session, saved, 1)

    control.hold()
    await userEvent.click(button('Undo name'))
    expect(clear).toHaveBeenCalledWith(P1_ARTISAN)
    expect(block(P1_ARTISAN).textContent).toBe('Profession 1 nameArtisanThe name that comes with this entry. You can use your own instead.')
    await nextFrame()
    expect(document.activeElement).toBe(block(P1_ARTISAN))
    control.release()
    await storySettled(session, saved, 2)
  })

  it('FR-CHAR-010, NFR-REL-001: when the saves fail, the chosen profession and the name stay on screen with the frame alert, and the end of each save does not move the focus', async () => {
    const { control } = await slotsStep({ document: person(), holdSave: true, failSave: true })
    await userEvent.click(within(types()).getByText('Criminal Professions', { exact: true }))
    await userEvent.click(within(entries('Criminal Professions')).getByText('7', { exact: true }))
    expect(entryRadio('Criminal Professions', '7 CORE p.24').checked).toBe(true)
    control.release()
    expect((await screen.findByRole('alert')).textContent).toMatch(/Your last choice wasn't saved/)
    await act(async () => {})
    await nextFrame()
    expect(document.activeElement).toBe(entryRadio('Criminal Professions', '7 CORE p.24'))
    expect(texts(block(P1), '.roll-result__entry')).toEqual(['3 Criminal Professions CORE p.23', '7'])

    control.hold()
    await userEvent.type(nameField(), 'Bell-counter')
    await userEvent.click(button('Use this name'))
    expect(block(P1_NAME).textContent).toBe('Profession 1 nameBell-counter')
    await nextFrame()
    expect(document.activeElement).toBe(block(P1_NAME))
    control.release()
    await act(async () => {})
    await nextFrame()
    expect(screen.getByRole('alert').textContent).toMatch(/Your last choice wasn't saved/)
    expect(document.activeElement).toBe(block(P1_NAME))
  })
})

// FEAT-032 T8 (SCR-WEB-010, SCR-WEB-007 e a moldura; ui-design da FEAT-032): a troca, a leitura e a escrita, o Roll all da
// etapa, as listas, o diálogo e as linhas de decisão. O pacote com as vagas é servido só nestes testes, como na T7; os nomes de
// profissão são inventados (P22), e os dados saem de uma sequência fixa (C13).
describe('Professions & languages: trades, languages, Roll all, lists and dialogs (FEAT-032 T8)', () => {
  const SERVED = '/packs/sotdl.core.json'
  const WITH_SLOTS = withProfessionSlots(corePack)
  afterEach(() => {
    cleanup()
    files[SERVED] = corePack
  })

  const CORE = 'sotdl.core'
  const P1 = 'profession-1'
  const P2 = 'profession-2'
  const P1_CRIMINAL = `${P1}=3/profession`
  const P1_NAME = `${P1_CRIMINAL}=7/name`
  const P1_ACADEMIC = `${P1}=1/profession`
  const P1_ACADEMIC_LANGUAGE = `${P1}=1/language`
  const P1_RELIGIOUS = `${P1}=5/profession`
  const P1_SPEAK = `${P1}=speak/language`
  const P1_SPEAK_NAME = `${P1_SPEAK}=secret-language/name`
  const P1_READ = `${P1}=read/language`
  const P2_READ = `${P2}=read/language`
  const P2_CRIMINAL = `${P2}=3/profession`
  const P2_RELIGIOUS = `${P2}=5/profession`
  const BACKGROUND = 'ancestry=dwarf/background'
  const BACKGROUND_LANGUAGE = `${BACKGROUND}=13/language`
  const BACKGROUND_NAME = `${BACKGROUND_LANGUAGE}=secret-language/name`
  const NAMED = "Thieves' Hand"
  const MARK = 'Renamed with GM approval'
  const NOT_DECIDED = 'Not decided yet. Nothing else waits for it.'
  const LATER = 'Or decide later: it stays in Open decisions.'
  const NOTHING = 'Nothing left to roll in this step.'
  const SPEAK = 'Speak a new language'
  const READ = 'Read one you speak'
  const EXTRA = 'Extra language'
  const TO_READ = 'Language to read'
  const TO_READ_WRITE = 'Language to read and write'
  const NO_READING = 'You can already read every language you speak.'
  const FIRST = 'A profession shows up here once you name it.'
  // As quatro notas da rerrolagem (by-profession-reroll).
  const NOTE_ENTRY = "Whichever result you don't use goes to the log as undone. It isn't set aside."
  const NOTE_SAME =
    "The d6 landed on the same type, so the d20 was rolled again. Whichever results you don't use go to the log as undone: they aren't set aside and won't come back."
  const noteBack = (noun: string) =>
    `The d6 landed on a type you had before, so its profession comes back and the d20 wasn't rolled. Whichever you don't use, the new d6 result or the ${noun} you have now, goes to the log as undone.`
  const noteOther = (noun: string) => `Rolls you don't use go to the log as undone, not set aside. If you apply them, the ${noun} they replace goes there instead.`

  function person(decisions: Record<string, unknown> = {}, ancestry = 'ancestry:dwarf') {
    const document = stored({ ancestry }, [CORE])
    return { ...document, decisions: { ...document.decisions, ...decisions } }
  }
  const chosen = (value: string) => ({ mode: 'chosen', value, book: CORE })
  const rolled = (entry: string, face: number) => ({ mode: 'rolled', dice: [face], modifier: 0, total: face, entry, rolls: 1, book: CORE })
  const written = (text: string, approved = false) => ({ mode: 'written', text, ...(approved && { approved: true }) })
  const language = (id: string) => ({ mode: 'chosen', value: `language:${id}` })
  /** A leitura de um idioma de nome digitado: o idioma e o nome. */
  const reading = (name: string) => ({ mode: 'chosen', value: { language: 'language:secret-language', name } })
  const trade = (id: 'speak' | 'read') => ({ mode: 'chosen', value: { trade: id } })
  const suspended = <T extends object>(decision: T) => ({ ...decision, setAside: true })
  /** A Profession 1 em Criminal 7: escolhida, ou rolada (d6 = 3, d20 = 7); com o nome, se dado. */
  const criminal7 = (how: 'chosen' | 'rolled' = 'chosen', name?: string) => ({
    [P1]: how === 'chosen' ? chosen('3') : rolled('3', 3),
    [P1_CRIMINAL]: how === 'chosen' ? chosen('7') : rolled('7', 7),
    ...(name !== undefined && { [P1_NAME]: written(name) }),
  })
  /** A Background 13 com o Secret Language e o nome: um idioma falado de nome digitado. */
  const secret = (name = NAMED) => ({ [BACKGROUND]: chosen('13'), [BACKGROUND_LANGUAGE]: language('secret-language'), [BACKGROUND_NAME]: written(name) })

  async function slotsStep(options: Parameters<typeof setup>[0], pack: unknown = WITH_SLOTS) {
    files[SERVED] = pack
    const result = setup(options)
    render(<Builder route={{ id: 'c1', step: 'professions-languages' }} />)
    await screen.findByRole('region', { name: 'Profession 1' })
    return result
  }

  const main = () => screen.getByRole('main')
  const aside = () => screen.getByRole('complementary', { name: 'Summary' })
  const region = (n = 1) => screen.getByRole('region', { name: `Profession ${n}` })
  const segment = (name: string, n = 1) =>
    within(within(region(n)).getByRole('radiogroup', { name: `Profession ${n}` })).getByRole('radio', { name }) as HTMLInputElement
  const types = (n = 1) => within(region(n)).getByRole('radiogroup', { name: `Profession ${n} Choose a type.` })
  const typeRadio = (name: string, n = 1) => within(types(n)).getByRole('radio', { name }) as HTMLInputElement
  const entryRadio = (table: string, name: string, n = 1) =>
    within(within(region(n)).getByRole('radiogroup', { name: `Profession ${n} Choose a result from ${table}.` })).getByRole('radio', { name }) as HTMLInputElement
  const trades = (n = 1) => within(region(n)).getByRole('radiogroup', { name: `Profession ${n} Trade this profession for:` })
  const tradeRadio = (name: string, n = 1) => within(trades(n)).getByRole('radio', { name }) as HTMLInputElement
  const button = (name: string, n = 1) => within(region(n)).getByRole('button', { name })
  const texts = (scope: Element, selector: string) => [...scope.querySelectorAll(selector)].map((element) => element.textContent)
  const block = (key: string) => document.getElementById(`${slotElementId(key)}-result`)!
  const box = (key: string) => document.getElementById(slotElementId(key))!
  /**
   * A opção de uma caixa de idioma, pelo nome mostrado ("Elvish", "Thieves' Hand · Secret Language"). O nome acessível que o
   * jsdom calcula apara cada `span`, então o espaço antes do ponto some; no navegador ele fica.
   */
  const option = (key: string, name: string) =>
    within(box(key)).getByRole('radio', { name: `${name.replace(' · ', '· ')} CORE p.10` }) as HTMLInputElement
  const options = (key: string) => within(box(key)).getAllByRole('radio') as HTMLInputElement[]
  const checked = (radios: HTMLInputElement[]) => radios.filter((radio) => radio.checked)
  const labels = (radios: HTMLInputElement[]) => radios.map((radio) => radio.closest('label')!.textContent)
  const counters = () => main().querySelector('.step-header__counters')!.textContent
  const field = (title: string) => within(main()).getByRole('region', { name: title })
  const list = (title: string) => items(within(field(title)).getByRole('list', { name: title }))
  const column = (dialog: HTMLElement, name: string) => within(dialog).getByRole('heading', { level: 3, name }).parentElement!
  const heading = (dialog: HTMLElement) => within(dialog).getByRole('heading', { level: 2 }).textContent
  const actions = (dialog: HTMLElement) => texts(dialog, '.dialog__actions button')
  const listed = (dialog: HTMLElement, name: string) => {
    const found = within(dialog).queryByRole('list', { name })
    return found ? items(found) : []
  }
  const press = async (dialog: HTMLElement, name: string) => {
    await userEvent.click(within(dialog).getByRole('button', { name }))
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  }
  const pick = (radio: HTMLInputElement) => userEvent.click(radio.closest('label')!)
  const focusOn = (element: () => Element | null) => vi.waitFor(() => expect(document.activeElement).toBe(element()))

  describe('trades and language boxes', () => {
    it('FR-STEP-017, FR-DEC-018, NFR-REL-001 (slot-trade): the Trade segment has the two trades from the table, none marked; choosing one decides on the click, before the save ends, with the focus on its radio and the same group; the marked one calls no command; the result says "Traded for a language", and Roll has only "Roll d6 + d20"', async () => {
      const { session, control, saved } = await slotsStep({ document: person(), holdSave: true })
      const decide = vi.spyOn(session, 'decide')
      await userEvent.click(segment('Trade for a language'))
      const group = trades()
      expect(group.className).toBe('segmented-control segmented-control--wrap trade__options')
      const radios = within(group).getAllByRole('radio') as HTMLInputElement[]
      expect(labels(radios)).toEqual([SPEAK, READ])
      expect(radios.some((radio) => radio.checked || radio.disabled || radio.hasAttribute('aria-describedby'))).toBe(false)
      expect(radios.every((radio) => radio.closest('label')!.hasAttribute('data-focus-ring'))).toBe(true)
      expect(within(region()).getByText('Neither one lets you write it.')).toBeTruthy()
      expect(within(region()).getByText(NOT_DECIDED)).toBeTruthy()

      await pick(tradeRadio(SPEAK))
      expect(decide).toHaveBeenCalledWith(P1, { trade: 'speak' })
      expect(trades()).toBe(group)
      expect(tradeRadio(SPEAK).checked).toBe(true)
      expect(block(P1).textContent).toBe('Traded for a languageSpeak a new language · CORE p.23')
      expect(block(P1).querySelector('.roll-value')).toBeNull()
      expect(within(region()).queryByText(NOT_DECIDED)).toBeNull()
      expect(within(box(P1_SPEAK)).getByRole('radiogroup', { name: EXTRA })).toBeTruthy()
      expect(counters()).toBe('1 of 3 decided2 open')
      expect(saved).toEqual([])
      await nextFrame()
      expect(document.activeElement).toBe(tradeRadio(SPEAK))

      await pick(tradeRadio(SPEAK))
      expect(decide).toHaveBeenCalledTimes(1)
      control.release()
      await storySettled(session, saved, 1)
      expect(saved[0].decisions[P1]).toMatchObject({ mode: 'chosen', value: { trade: 'speak' } })
      expect(document.activeElement).toBe(tradeRadio(SPEAK))

      // De uma troca à outra sem idioma decidido: direto.
      await pick(tradeRadio(READ))
      expect(decide).toHaveBeenLastCalledWith(P1, { trade: 'read' })
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(block(P1).textContent).toBe('Traded for a languageRead one you speak · CORE p.23')

      await userEvent.click(segment('Roll'))
      expect(button('Roll d6 + d20').className).toBe('button-secondary typography-label')
      expect(within(region()).queryByRole('button', { name: /d20$/, hidden: false })).toBe(button('Roll d6 + d20'))
      expect(within(region()).queryByText(/keeps/)).toBeNull()
      expect(block(P1).textContent).toContain('Traded for a language')
    })

    it('FR-STEP-017, FR-DEC-013 (slot-trade): with Common Tongue read through Profession 1, Profession 2 has nothing to read: "Read one you speak" is disabled, with the reason linked, and calls no command', async () => {
      const { session } = await slotsStep({ document: person({ [P1]: trade('read'), [P1_READ]: language('common-tongue') }) })
      const decide = vi.spyOn(session, 'decide')
      await userEvent.click(segment('Trade for a language', 2))
      expect(tradeRadio(READ, 2).disabled).toBe(true)
      expect(describedBy(tradeRadio(READ, 2))).toEqual([NO_READING])
      expect(within(region(2)).getByText(NO_READING)).toBeTruthy()
      expect(tradeRadio(SPEAK, 2).disabled).toBe(false)
      expect(tradeRadio(SPEAK, 2).hasAttribute('aria-describedby')).toBe(false)
      await pick(tradeRadio(READ, 2))
      expect(decide).not.toHaveBeenCalled()
      // Na Profession 1, a troca vigente não fica desabilitada pelo que ela mesma deu.
      expect(tradeRadio(READ).checked).toBe(true)
      expect(tradeRadio(READ).disabled).toBe(false)
    })

    it('FR-STEP-017, FR-DEC-013 (slot-trade): with a pack that has only the languages the Dwarf speaks, "Speak a new language" is disabled with its reason', async () => {
      // No core isto não acontece: um idioma de nome digitado nunca fica bloqueado. Cópia do pacote só com os dois que o Dwarf fala.
      const pack = structuredClone(WITH_SLOTS) as { components: { items: { id: string }[] }[] }
      const spoken = ['language:common-tongue', 'language:dwarfish']
      for (const component of pack.components) component.items = component.items.filter(({ id }) => !id.startsWith('language:') || spoken.includes(id))
      await slotsStep({ document: person() }, pack)
      await userEvent.click(segment('Trade for a language'))
      expect(tradeRadio(SPEAK).disabled).toBe(true)
      expect(describedBy(tradeRadio(SPEAK))).toEqual(['You already speak every language listed here.'])
      expect(tradeRadio(READ).disabled).toBe(false)
    })

    it('FR-STEP-017, FR-DEC-013, FR-DEC-009, NFR-REL-001 (trade-language, speak): the Extra language box disables the languages already spoken, decides on the click before the save ends, and a typed language opens its name in the same box, without the GM mark', async () => {
      const { session, control, saved } = await slotsStep({ document: person({ [P1]: trade('speak') }), holdSave: true })
      const decide = vi.spyOn(session, 'decide')
      const write = vi.spyOn(session, 'write')
      expect(segment('Trade for a language').checked).toBe(true)
      expect(box(P1_SPEAK).className).toBe('subdecision language-box')
      expect(within(box(P1_SPEAK)).getByText(LATER)).toBeTruthy()
      expect(options(P1_SPEAK).filter((radio) => radio.disabled).map((radio) => describedBy(radio))).toEqual([['already yours'], ['already yours']])
      expect([option(P1_SPEAK, 'Common Tongue').disabled, option(P1_SPEAK, 'Dwarfish').disabled]).toEqual([true, true])

      await pick(option(P1_SPEAK, 'Elvish'))
      expect(decide).toHaveBeenCalledWith(P1_SPEAK, 'language:elvish')
      expect(checked(options(P1_SPEAK))).toEqual([option(P1_SPEAK, 'Elvish')])
      expect(box(P1_SPEAK).className).toBe('subdecision language-box subdecision--decided')
      expect(within(box(P1_SPEAK)).getByText('Decided.')).toBeTruthy()
      expect(list('Languages')).toContain('ElvishSpeakTrade of Profession 1')
      expect(saved).toEqual([])
      await nextFrame()
      expect(document.activeElement).toBe(option(P1_SPEAK, 'Elvish'))

      await pick(option(P1_SPEAK, 'Secret Language'))
      expect(within(box(P1_SPEAK)).queryByRole('checkbox')).toBeNull()
      await userEvent.type(within(box(P1_SPEAK)).getByRole('textbox', { name: 'Secret Language name' }), NAMED)
      await userEvent.click(button('Use this name'))
      expect(write).toHaveBeenCalledWith(P1_SPEAK_NAME, NAMED)
      expect(block(P1_SPEAK_NAME).textContent).toBe(`Secret Language name${NAMED}`)
      expect(list('Languages')).toContain(`${NAMED} · Secret LanguageSpeakTrade of Profession 1`)
      await nextFrame()
      expect(document.activeElement).toBe(block(P1_SPEAK_NAME))

      await userEvent.click(button('Undo name'))
      await nextFrame()
      expect(document.activeElement).toBe(within(box(P1_SPEAK)).getByRole('textbox', { name: 'Secret Language name' }))
      control.release()
      await act(async () => {})
    })

    it('FR-STEP-017, FR-DEC-013, NFR-REL-001 (trade-language, read): the grid disables what is not spoken ("you don\'t speak it") and what is already read ("already yours"); two names of the same language are two options, only the chosen one is marked, and the command gets the language with the name', async () => {
      // Nomes que um id sanitizado confundiria: só a pontuação muda.
      const [first, second] = ['Owl: Cant', 'Owl; Cant']
      const { session, control, saved } = await slotsStep({
        document: person({ ...secret(first), [P1]: trade('speak'), [P1_SPEAK]: language('secret-language'), [P1_SPEAK_NAME]: written(second), [P2]: trade('read') }),
        holdSave: true,
      })
      const decide = vi.spyOn(session, 'decide')
      const group = within(box(P2_READ)).getByRole('radiogroup', { name: TO_READ })
      expect(option(P2_READ, 'Common Tongue').disabled).toBe(false)
      expect(option(P2_READ, 'Dwarfish').disabled).toBe(true)
      expect(describedBy(option(P2_READ, 'Dwarfish'))).toEqual(['already yours'])
      expect(option(P2_READ, 'Elvish').disabled).toBe(true)
      expect(describedBy(option(P2_READ, 'Elvish'))).toEqual(["you don't speak it"])
      expect(option(P2_READ, 'Elvish').closest('label')!.textContent).toBe("ElvishCORE p.10 · you don't speak it")
      const names = [`${first} · Secret Language`, `${second} · Secret Language`]
      expect(labels(options(P2_READ)).filter((label) => label!.includes('Cant')).sort()).toEqual(names.map((name) => `${name}CORE p.10`).sort())
      // Cada opção com o seu valor e os seus ids no DOM.
      expect(new Set(options(P2_READ).map((radio) => radio.value)).size).toBe(options(P2_READ).length)
      const ids = [...group.querySelectorAll('[id]')].map((element) => element.id)
      expect(new Set(ids).size).toBe(ids.length)

      await pick(option(P2_READ, names[1]))
      expect(decide).toHaveBeenCalledWith(P2_READ, { language: 'language:secret-language', name: second })
      expect(checked(options(P2_READ))).toEqual([option(P2_READ, names[1])])
      expect(option(P2_READ, names[1]).closest('label')!.querySelector('svg')).toBeTruthy()
      expect(option(P2_READ, names[0]).closest('label')!.querySelector('svg')).toBeNull()
      expect(within(box(P2_READ)).getByText('Decided.')).toBeTruthy()
      expect(list('Languages')).toContain(`${second} · Secret LanguageSpeak and readTrade of Profession 1 (speak), Trade of Profession 2 (read)`)
      expect(saved).toEqual([])
      await nextFrame()
      expect(document.activeElement).toBe(option(P2_READ, names[1]))
      await pick(option(P2_READ, names[1]))
      expect(decide).toHaveBeenCalledTimes(1)

      // Um nome para o outro: o mesmo id de idioma, e ainda assim outra opção.
      await pick(option(P2_READ, names[0]))
      expect(decide).toHaveBeenLastCalledWith(P2_READ, { language: 'language:secret-language', name: first })
      expect(checked(options(P2_READ))).toEqual([option(P2_READ, names[0])])
      control.release()
      await act(async () => {})
    })

    it('FR-DEC-010, FR-DEC-011, FR-DEC-013, NFR-REL-001 (read-write-open): the type 1 has the chip on the type line and the Religious 1–2 on the entry line; the box comes below the name, asks "Language to read and write", and choosing decides before the save ends', async () => {
      const { session, control, saved } = await slotsStep({
        document: person({ [P1]: chosen('1'), [P1_ACADEMIC]: chosen('4'), [P2]: chosen('5'), [P2_RELIGIOUS]: chosen('1-2') }),
        holdSave: true,
      })
      const decide = vi.spyOn(session, 'decide')
      expect(texts(block(P1), '.effect-chip')).toEqual(['Read and write (choose)'])
      expect(block(P1_ACADEMIC).querySelector('.effect-chip')).toBeNull()
      expect(texts(block(P2_RELIGIOUS), '.effect-chip')).toEqual(['Read and write (choose)'])
      const name = within(region()).getByRole('textbox', { name: 'Profession 1 name' })
      expect(name.compareDocumentPosition(box(P1_ACADEMIC_LANGUAGE)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(box(P1_ACADEMIC_LANGUAGE).className).toBe('subdecision language-box')
      expect(within(box(P1_ACADEMIC_LANGUAGE)).getByRole('radiogroup', { name: TO_READ_WRITE })).toBeTruthy()
      expect(within(box(P1_ACADEMIC_LANGUAGE)).getByText(LATER)).toBeTruthy()

      await pick(option(P1_ACADEMIC_LANGUAGE, 'Common Tongue'))
      expect(decide).toHaveBeenCalledWith(P1_ACADEMIC_LANGUAGE, 'language:common-tongue')
      expect(texts(block(P1), '.effect-chip')).toEqual(['Read and write (Common Tongue)'])
      expect(box(P1_ACADEMIC_LANGUAGE).className).toBe('subdecision language-box subdecision--decided')
      expect(within(box(P1_ACADEMIC_LANGUAGE)).getByText('Decided.')).toBeTruthy()
      expect(list('Languages')[0]).toBe('Common TongueSpeak, read and writeDwarf (speak), Profession Types 1 (read, write)')
      expect(saved).toEqual([])
      await nextFrame()
      expect(document.activeElement).toBe(option(P1_ACADEMIC_LANGUAGE, 'Common Tongue'))
      control.release()
      await storySettled(session, saved, 1)
    })

    it('FR-DEC-010, FR-DEC-011 (read-write-open): on a typed language the chip has the language, never the typed name', async () => {
      await slotsStep({ document: person({ ...secret(), [P1]: chosen('5'), [P1_RELIGIOUS]: chosen('1-2'), [`${P1_RELIGIOUS}=1-2/language`]: reading(NAMED) }) })
      expect(texts(block(P1_RELIGIOUS), '.effect-chip')).toEqual(['Read and write (Secret Language)'])
      expect(checked(options(`${P1_RELIGIOUS}=1-2/language`))).toEqual([option(`${P1_RELIGIOUS}=1-2/language`, `${NAMED} · Secret Language`)])
    })

    it('FR-DEC-010, FR-DEC-011, FR-FLOW-009 (read-write-unavailable): with nothing left to read and write, the box is solid with only the question and the reason, out of the counters and of Open decisions; a trade for reading with nothing to read says so; a new language brings the grid back', async () => {
      const P2_LANGUAGE = `${P2_RELIGIOUS}=1-2/language`
      const decided = { [P1]: chosen('1'), [P1_ACADEMIC]: chosen('4'), [P1_ACADEMIC_LANGUAGE]: language('common-tongue'), [P2]: chosen('5'), [P2_RELIGIOUS]: chosen('1-2') }
      await slotsStep({ document: person(decided) })
      expect(box(P2_LANGUAGE).className).toBe('subdecision language-box subdecision--decided')
      expect(box(P2_LANGUAGE).textContent).toBe(`${TO_READ_WRITE}You can already read and write every language you speak, so there's nothing to choose here.`)
      expect(within(box(P2_LANGUAGE)).queryByRole('radiogroup')).toBeNull()
      expect(texts(block(P2_RELIGIOUS), '.effect-chip')).toEqual(['Read and write (nothing to choose)'])
      // Contam as duas raízes, as duas entradas, os dois nomes e a leitura do tipo 1; a vaga sem opção, não.
      expect(counters()).toBe('5 of 7 decided2 open')
      expect(within(aside()).queryByRole('link', { name: new RegExp(`^${TO_READ_WRITE}`) })).toBeNull()
      cleanup()

      await slotsStep({ document: person({ ...decided, [P2]: trade('read') }) })
      expect(box(P2_READ).textContent).toBe(`${TO_READ}You can already read every language you speak, so there's nothing to choose here.`)
      cleanup()

      await slotsStep({ document: person({ ...decided, [BACKGROUND]: chosen('13'), [BACKGROUND_LANGUAGE]: language('elvish') }) })
      expect(within(box(P2_LANGUAGE)).getByRole('radiogroup', { name: TO_READ_WRITE })).toBeTruthy()
      expect(option(P2_LANGUAGE, 'Elvish').disabled).toBe(false)
      expect(texts(block(P2_RELIGIOUS), '.effect-chip')).toEqual(['Read and write (choose)'])
      expect(screen.queryByRole('dialog')).toBeNull()
    })

    it('FR-DEC-010, FR-DEC-011, FR-FLOW-009, NFR-REL-001 (read-write-optional): the Common 4 has a solid box with its condition and page, out of the counters; "Undo choice" shows only with a decision, clears it before the save ends, and the focus goes to the box', async () => {
      const P1_FOUR = `${P1}=2/profession`
      const OPTIONAL = `${P1_FOUR}=4/language`
      const { session, control, saved } = await slotsStep({ document: person({ [P1]: chosen('2'), [P1_FOUR]: chosen('4') }), holdSave: true })
      const clear = vi.spyOn(session, 'clear')
      expect(box(OPTIONAL).className).toBe('subdecision language-box subdecision--decided')
      expect(texts(box(OPTIONAL), '.language-box__note')).toEqual([
        "Optional. Only some specialties of this entry give you this. Check yours in the book, and leave this empty if it doesn't. CORE p.24",
      ])
      expect(within(box(OPTIONAL)).queryByText(LATER)).toBeNull()
      expect(within(box(OPTIONAL)).queryByRole('button')).toBeNull()
      expect(texts(block(P1_FOUR), '.effect-chip')).toEqual(['Read and write (optional)'])
      expect(counters()).toBe('2 of 4 decided2 open')

      await pick(option(OPTIONAL, 'Common Tongue'))
      expect(texts(block(P1_FOUR), '.effect-chip')).toEqual(['Read and write (Common Tongue)'])
      expect(within(box(OPTIONAL)).queryByText('Decided.')).toBeNull()
      expect(counters()).toBe('2 of 4 decided2 open')
      expect(within(box(OPTIONAL)).getByRole('button', { name: 'Undo choice' }).className).toBe('button-secondary typography-label')

      await userEvent.click(within(box(OPTIONAL)).getByRole('button', { name: 'Undo choice' }))
      expect(clear).toHaveBeenCalledWith(OPTIONAL)
      expect(checked(options(OPTIONAL))).toEqual([])
      expect(within(box(OPTIONAL)).queryByRole('button')).toBeNull()
      expect(saved).toEqual([])
      await nextFrame()
      expect(document.activeElement).toBe(box(OPTIONAL))
      control.release()
      await act(async () => {})
    })

    it('FR-DEC-013, FR-DEC-011 (reading-kept): a reading of a language no longer spoken stays marked and disabled, with the reason and its own footer; the other options can be chosen; a typed one is named as it was saved', async () => {
      await slotsStep({ document: person({ [P1]: trade('read'), [P1_READ]: language('elvish'), [P2]: trade('read'), [P2_READ]: reading(NAMED) }) })
      expect(checked(options(P1_READ))).toEqual([option(P1_READ, 'Elvish')])
      expect(option(P1_READ, 'Elvish').disabled).toBe(true)
      expect(describedBy(option(P1_READ, 'Elvish'))).toEqual(["you don't speak it"])
      expect(texts(box(P1_READ), '.language-box__note')).toEqual(['You no longer speak Elvish, but this choice still counts.'])
      expect(box(P1_READ).className).toBe('subdecision language-box subdecision--decided')
      expect(option(P1_READ, 'Common Tongue').disabled).toBe(false)

      expect(checked(options(P2_READ))).toEqual([option(P2_READ, `${NAMED} · Secret Language`)])
      expect(option(P2_READ, `${NAMED} · Secret Language`).disabled).toBe(true)
      expect(texts(box(P2_READ), '.language-box__note')).toEqual([`You no longer speak ${NAMED}, but this choice still counts.`])
    })
  })

  describe('Roll all, lists and Open decisions', () => {
    const rollAll = () => main().querySelector<HTMLButtonElement>('.roll-all button')!
    const status = () => main().querySelector('.roll-all [role="status"]')!.textContent

    it('FR-DEC-023, FR-DEC-010, NFR-REL-001, NFR-ACC-001 (step-roll-all): the line is first in the step; one click rolls both professions, before the save ends, announces one line per slot and what is still open, and takes the focus to the reason', async () => {
      const { session, control, saved } = await slotsStep({ document: person(), holdSave: true, random: sequence([4, 2, 9, 6]) })
      expect(rollAll().closest('.roll-all')!.compareDocumentPosition(region()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(rollAll().textContent).toBe('Roll all undecided · 2')
      expect(rollAll().className).toBe('button-secondary typography-label')
      expect(status()).toBe('')
      await userEvent.click(rollAll())
      expect(status()).toBe(
        'Rolled 2 professions. Profession 1: Religious Professions 9–10. Profession 2: Criminal Professions 7. Still open in this step: Profession 1 name, Language to read and write (Profession 1), Profession 2 name.',
      )
      expect(texts(block(P1), '.roll-value__total')).toEqual(['5', '10'])
      expect(texts(block(P2), '.roll-value__total')).toEqual(['3', '7'])
      expect(rollAll().textContent).toBe('Roll all undecided')
      expect(rollAll().disabled).toBe(true)
      expect(describedBy(rollAll())).toEqual([NOTHING])
      expect(saved).toEqual([])
      await nextFrame()
      expect(document.activeElement).toBe(within(main()).getByText(NOTHING))
      control.release()
      await storySettled(session, saved, 1)
      expect(document.activeElement).toBe(within(main()).getByText(NOTHING))
    })

    it('FR-DEC-023, FR-CHAR-010 (step-roll-all): with one slot traded, it rolls and announces only the other; a failed save keeps the results with the frame alert; with both slots decided or traded, the button is disabled with the reason', async () => {
      const { control } = await slotsStep({ document: person({ [P1]: trade('speak') }), failSave: true, holdSave: true, random: sequence([2, 6]) })
      expect(rollAll().textContent).toBe('Roll all undecided · 1')
      await userEvent.click(rollAll())
      expect(status()).toBe('Rolled 1 profession. Profession 2: Criminal Professions 7. Still open in this step: Extra language (Profession 1), Profession 2 name.')
      control.release()
      expect((await screen.findByRole('alert')).textContent).toMatch(/Your last choice wasn't saved/)
      expect(texts(block(P2), '.roll-value__total')).toEqual(['3', '7'])
      expect(document.activeElement).toBe(within(main()).getByText(NOTHING))
      cleanup()

      await slotsStep({ document: person({ [P1]: trade('speak'), [P2]: trade('read') }) })
      expect(rollAll().disabled).toBe(true)
      expect(within(main()).getByText(NOTHING).getAttribute('tabindex')).toBe('-1')
    })

    it('FR-DEC-023, FR-CHG-009, FR-CHG-018 (step-roll-all, by-roll-all): when the rolls bring a set-aside name back, the dialog has one line per rolled table with the new titles; Keep saves nothing and gives the button the focus back; Apply shows the results with the focus on the reason', async () => {
      const document = person({ [P1_NAME]: suspended(written('Bell-counter')) })
      const { session, repository } = await slotsStep({ document, random: sequence([2, 3, 6, 0]) })
      await userEvent.click(rollAll())
      let dialog = await screen.findByRole('dialog')
      const rows = (name: string) => texts(column(dialog, name), '.impact-dialog__rows > p')
      const keys = (session.getSnapshot() as unknown as { pending: { keys: string[] } }).pending.keys
      expect(keys).toEqual([P1, P1_CRIMINAL, P2, `${P2}=4/profession`])
      expect(rows('New')).toEqual([
        'Profession 1: 3 Criminal Professions · rolled',
        'Criminal Professions: 7 · rolled',
        'Profession 2: 4 Martial Professions · rolled',
        'Martial Professions: 1 · rolled',
      ])
      expect(rows('Current')).toEqual(['Profession 1', 'Criminal Professions', 'Profession 2', 'Martial Professions'].map((title) => `${title}: Not decided yet.`))
      expect(listed(dialog, 'Will be restored')).toEqual(['Profession 1 nameBell-counterdepends on Criminal Professions'])
      await press(dialog, actions(dialog)[0]!)
      await focusOn(rollAll)
      expect(repository.save).not.toHaveBeenCalled()
      cleanup()

      await slotsStep({ document, random: sequence([2, 3, 6, 0]) })
      await userEvent.click(rollAll())
      dialog = await screen.findByRole('dialog')
      await press(dialog, actions(dialog)[1]!)
      expect(block(P1_NAME).textContent).toBe('Profession 1 nameBell-counter')
      await focusOn(() => within(main()).getByText(NOTHING))
    })

    it('FR-STEP-015, FR-STEP-019, FR-STEP-020 (step-lists): Professions has the name with the pack name next to it, the GM mark and the origin; the note on naming shows only while a required name of the step is open, and the provisional text is gone', async () => {
      await slotsStep({ document: person() })
      expect(field('Professions').textContent).toBe('ProfessionsNone yet.')
      cleanup()

      await slotsStep({ document: person({ ...criminal7(), [BACKGROUND]: chosen('12'), [`${BACKGROUND}=12/profession`]: written('Lamp-mender') }) })
      expect(list('Professions')).toEqual(['Lamp-mender · ArtisanDwarf Background 12'])
      expect(within(field('Professions')).getByText(FIRST)).toBeTruthy()
      expect(field('Professions').textContent).not.toContain("Rolling or choosing your two starting professions isn't available yet.")
      cleanup()

      await slotsStep({
        document: person({ ...criminal7(), [P1_NAME]: written('Bell-counter', true), [P2]: chosen('3'), [P2_CRIMINAL]: chosen('8'), [`${P2_CRIMINAL}=8/name`]: written('Fog-seller') }),
      })
      expect(list('Professions')).toEqual([`Bell-counter${MARK}Criminal Professions 7`, 'Fog-sellerCriminal Professions 8'])
      expect(within(field('Professions')).queryByText(FIRST)).toBeNull()
    })

    it('FR-FLOW-010, FR-FLOW-011 (open-decision-labels-professions): the languages of a slot are in "Professions & languages · Profession 1", by what they give, and the other-step lines of the Languages list leave the profession names out', async () => {
      const link = (title: string) => within(aside()).queryByRole('link', { name: new RegExp(`^${title}\\s*Professions & languages · Profession 1$`) })
      await slotsStep({ document: person({ [P1]: trade('speak') }) })
      expect(link(EXTRA)).toBeTruthy()
      cleanup()
      await slotsStep({ document: person({ [P1]: trade('read') }) })
      expect(link(TO_READ)).toBeTruthy()
      cleanup()
      await slotsStep({ document: person({ [P1]: chosen('1'), [P1_ACADEMIC]: chosen('4') }) })
      expect(link(TO_READ_WRITE)!.getAttribute('href')).toBe(`#/characters/c1/professions-languages?slot=${encodeURIComponent(P1_ACADEMIC_LANGUAGE)}`)
      expect(field('Languages').querySelector('.sheet-field__pending')).toBeNull()
    })
  })

  describe('impact dialog', () => {
    const DEPENDS = 'depends on Criminal Professions'
    const NAME_LINE = `Profession 1 nameBell-counter${DEPENDS}`
    /** A profissão guardada do tipo 5 (D16): Religious 9–10, rolada, com o nome. */
    const guarded = { [P1_RELIGIOUS]: suspended(rolled('9-10', 10)), [`${P1_RELIGIOUS}=9-10/name`]: suspended(written('Fog-seller')) }
    const chooseEntry = async (type: string, table: string, name: string) => {
      await pick(typeRadio(type))
      await pick(entryRadio(table, name))
      return screen.findByRole('dialog')
    }
    const pressed = async (name: string) => {
      await userEvent.click(button(name))
      return screen.findByRole('dialog')
    }
    const traded = async (name: string) => {
      await userEvent.click(segment('Trade for a language'))
      await pick(tradeRadio(name))
      return screen.findByRole('dialog')
    }
    /** O diálogo abre com a gravação retida: nada foi gravado antes do Apply. */
    const open = (decisions: Record<string, unknown>, random: number[] = []) => slotsStep({ document: person(decisions), holdSave: true, random: sequence(random) })

    it('FR-CHG-003, FR-CHG-004, FR-DEC-017, FR-DEC-018 (by-profession, applied-profession): another type shows both tables in Current and New, with no language chip for the link, and sets the entry and the name aside; Keep and Apply leave the focus on the entry used, with the type still open', async () => {
      const { repository } = await open(criminal7('chosen', 'Bell-counter'))
      const [type, entry] = ['5 Religious Professions', '1–2 CORE p.25']
      let dialog = await chooseEntry(type, 'Religious Professions', entry)
      expect(heading(dialog)).toBe('Change Profession 1 from Criminal Professions 7 to Religious Professions 1–2?')
      expect(column(dialog, 'Current').textContent).toBe('Current3Criminal ProfessionsChosen7Chosen')
      expect(column(dialog, 'New').textContent).toBe('New5Religious ProfessionsChosen1–2ChosenRead and write (choose)')
      expect(texts(dialog, '.effect-chip')).toEqual(['Read and write (choose)'])
      expect(listed(dialog, 'Will be set aside')).toEqual(['Criminal Professions: 7 · chosen', NAME_LINE])
      expect(actions(dialog)).toEqual(['Keep current profession', 'Apply new profession'])

      await press(dialog, 'Keep current profession')
      await focusOn(() => entryRadio('Religious Professions', entry))
      expect(entryRadio('Religious Professions', entry).checked).toBe(false)
      expect(typeRadio(type).checked).toBe(true)
      expect(texts(block(P1), '.roll-result__entry')).toEqual(['3 Criminal Professions CORE p.23', '7'])
      expect(repository.save).not.toHaveBeenCalled()

      const radio = entryRadio('Religious Professions', entry)
      await pick(radio)
      dialog = await screen.findByRole('dialog')
      await press(dialog, 'Apply new profession')
      expect(radio.checked).toBe(true)
      expect(texts(block(P1), '.roll-result__entry')).toEqual(['5 Religious Professions CORE p.23', '1–2'])
      await focusOn(() => radio)
    })

    it('FR-CHG-003, FR-CHG-004 (by-profession): the same type sets only the name aside; an open slot has no "from" in the title and "Not decided yet." in Current; no typed name is in the title nor in the columns', async () => {
      await open(criminal7('chosen', 'Bell-counter'))
      await pick(entryRadio('Criminal Professions', '8 CORE p.24'))
      let dialog = await screen.findByRole('dialog')
      expect(heading(dialog)).toBe('Change Profession 1 from Criminal Professions 7 to Criminal Professions 8?')
      expect(column(dialog, 'Current').textContent).toBe('Current3Criminal ProfessionsChosen7Chosen')
      expect(column(dialog, 'New').textContent).toBe('New3Criminal ProfessionsChosen8Chosen')
      expect(listed(dialog, 'Will be set aside').map((line) => line!.replace(DEPENDS, ''))).toEqual(['Profession 1 nameBell-counter'])
      expect(actions(dialog)).toEqual(['Keep current profession', 'Apply new profession'])
      cleanup()

      await open({ [P1_NAME]: suspended(written('Bell-counter')) })
      dialog = await chooseEntry('3 Criminal Professions', 'Criminal Professions', '7 CORE p.24')
      expect(heading(dialog)).toBe('Change Profession 1 to Criminal Professions 7?')
      expect(column(dialog, 'Current').textContent).toBe('CurrentNot decided yet.')
      expect(column(dialog, 'New').textContent).toBe('New3Criminal ProfessionsChosen7Chosen')
      expect(listed(dialog, 'Will be restored').map((line) => line!.replace(DEPENDS, ''))).toEqual(['Profession 1 nameBell-counter'])
      expect(listed(dialog, 'Will be set aside')).toEqual([])
    })

    it('FR-CHG-018, FR-CHG-004 (by-profession, D16): on a type with a kept profession, another entry leaves it out of every list, and the same entry restores it with its name', async () => {
      await open({ ...criminal7('chosen', 'Bell-counter'), ...guarded })
      let dialog = await chooseEntry('5 Religious Professions', 'Religious Professions', '13 CORE p.25')
      expect(listed(dialog, 'Will be restored')).toEqual([])
      expect(listed(dialog, 'Will be set aside')).toEqual(['Criminal Professions: 7 · chosen', NAME_LINE])
      expect(dialog.textContent).not.toContain('Fog-seller')
      expect(dialog.textContent).not.toContain('9–10')
      await press(dialog, 'Keep current profession')

      await pick(entryRadio('Religious Professions', '9–10 CORE p.25'))
      dialog = await screen.findByRole('dialog')
      expect(listed(dialog, 'Will be restored').at(-1)).toBe('Profession 1 nameFog-sellerdepends on Religious Professions')
      await press(dialog, 'Apply new profession')
      expect(block(`${P1_RELIGIOUS}=9-10/name`).textContent).toBe('Profession 1 nameFog-seller')
    })

    it('FR-DEC-015, FR-DEC-017, FR-CHG-010 (by-profession-reroll, applied-profession): "Reroll d20" titles the dialog by the root slot, with the root equal in both columns and the note of one result; Keep goes back to the button, Apply to the entry column', async () => {
      const start = criminal7('rolled', 'Bell-counter')
      await open(start, [13, 13])
      let dialog = await pressed('Reroll d20')
      expect(heading(dialog)).toBe('Use the new roll for Profession 1?')
      const root = '3Criminal ProfessionsRolled d6: 3 · Modifier +0 · Total 3'
      expect(column(dialog, 'Current').textContent).toBe(`Current${root}7Rolled d20: 7 · Modifier +0 · Total 7`)
      expect(column(dialog, 'New').textContent).toBe(`New${root}14Rolled d20: 14 · Modifier +0 · Total 14`)
      expect(within(dialog).getByText(NOTE_ENTRY)).toBeTruthy()
      expect(listed(dialog, 'Will be set aside')).toEqual(['Profession 1 nameBell-counter'])
      expect(actions(dialog)).toEqual(['Keep current profession', 'Apply new profession'])
      await press(dialog, 'Keep current profession')
      await focusOn(() => button('Reroll d20'))
      expect(block(P1_NAME).textContent).toBe('Profession 1 nameBell-counter')

      dialog = await pressed('Reroll d20')
      await press(dialog, 'Apply new profession')
      expect(texts(block(P1), '.roll-result__calc')[1]).toBe('Rolled d20: 14 · Modifier +0 · Total 14')
      await focusOn(() => block(P1_CRIMINAL))
    })

    it('FR-DEC-015, FR-DEC-017, FR-CHG-010 (by-profession-reroll, applied-profession): "Reroll d6 + d20" on the same type says both rolls are undone and lists only the name; Keep goes back to the button, Apply to the result block', async () => {
      await open(criminal7('rolled', 'Bell-counter'), [2, 13, 2, 13])
      let dialog = await pressed('Reroll d6 + d20')
      expect(heading(dialog)).toBe('Use the new roll for Profession 1?')
      expect(column(dialog, 'Current').textContent).toContain('7Rolled d20: 7 · Modifier +0 · Total 7')
      expect(column(dialog, 'New').textContent).toContain('14Rolled d20: 14 · Modifier +0 · Total 14')
      expect(within(dialog).getByText(NOTE_SAME)).toBeTruthy()
      expect(listed(dialog, 'Will be set aside')).toEqual([NAME_LINE])
      await press(dialog, 'Keep current profession')
      await focusOn(() => button('Reroll d6 + d20'))
      expect(texts(block(P1), '.roll-value__total')).toEqual(['3', '7'])

      dialog = await pressed('Reroll d6 + d20')
      await press(dialog, 'Apply new profession')
      expect(texts(block(P1), '.roll-value__total')).toEqual(['3', '14'])
      await focusOn(() => block(P1))
    })

    it('FR-DEC-015, FR-CHG-018, FR-CHG-010 (by-profession-reroll): on a type with a kept profession the d20 is not rolled, the kept one is in New and in "Will be restored", and the note says so, about the type or the trade', async () => {
      await open({ ...criminal7('rolled', 'Bell-counter'), ...guarded }, [4])
      let dialog = await pressed('Reroll d6 + d20')
      expect(within(dialog).getByText(noteBack('type'))).toBeTruthy()
      expect(column(dialog, 'New').textContent).toContain('9–10Rolled d20: 10 · Modifier +0 · Total 10')
      expect(listed(dialog, 'Will be restored')).toEqual(['Religious Professions: 9–10 · rolled', 'Profession 1 nameFog-sellerdepends on Religious Professions'])
      expect(listed(dialog, 'Will be set aside')).toEqual(['Criminal Professions: 7 · rolled', NAME_LINE])
      await press(dialog, 'Apply new profession')
      expect(texts(block(P1), '.roll-value__total')).toEqual(['5', '10'])
      cleanup()

      await open({ [P1]: trade('speak'), [P1_SPEAK]: language('elvish'), ...guarded }, [4])
      await userEvent.click(segment('Roll'))
      dialog = await pressed('Roll d6 + d20')
      expect(within(dialog).getByText(noteBack('trade'))).toBeTruthy()
    })

    it('FR-DEC-015, FR-CHG-010 (by-profession-reroll): on another type, the note says what goes to the log instead: the type, or the trade when Current is one, with the focus back on "Roll d6 + d20" after Keep and on the result block after Apply', async () => {
      await open(criminal7('rolled', 'Bell-counter'), [4, 12])
      let dialog = await pressed('Reroll d6 + d20')
      expect(within(dialog).getByText(noteOther('type'))).toBeTruthy()
      expect(column(dialog, 'New').textContent).toBe('New5Religious ProfessionsRolled d6: 5 · Modifier +0 · Total 513Rolled d20: 13 · Modifier +0 · Total 13')
      expect(listed(dialog, 'Will be set aside')).toEqual(['Criminal Professions: 7 · rolled', NAME_LINE])
      cleanup()

      await open({ [P1]: trade('speak'), [P1_SPEAK]: language('elvish') }, [2, 6, 2, 6])
      await userEvent.click(segment('Roll'))
      dialog = await pressed('Roll d6 + d20')
      expect(heading(dialog)).toBe('Use the new roll for Profession 1?')
      expect(column(dialog, 'Current').textContent).toBe('CurrentTraded for a languageCORE p.23Speak a new language')
      expect(within(dialog).getByText(noteOther('trade'))).toBeTruthy()
      expect(actions(dialog)).toEqual(['Keep current trade', 'Apply new profession'])
      await press(dialog, 'Keep current trade')
      await focusOn(() => button('Roll d6 + d20'))
      dialog = await pressed('Roll d6 + d20')
      await press(dialog, 'Apply new profession')
      expect(texts(block(P1), '.roll-value__total')).toEqual(['3', '7'])
      await focusOn(() => block(P1))
    })

    it('FR-STEP-017, FR-DEC-018, FR-CHG-004 (by-trade, applied-profession): trading a named profession asks first; Keep leaves the clicked radio unmarked in the DOM, with the focus on it; Apply marks it, in the same group', async () => {
      const { repository } = await open(criminal7('chosen', 'Bell-counter'))
      let dialog = await traded(SPEAK)
      expect(heading(dialog)).toBe('Trade Profession 1 for a language to speak?')
      expect(column(dialog, 'Current').textContent).toBe('Current3Criminal ProfessionsChosen7Chosen')
      expect(column(dialog, 'New').textContent).toBe('NewTraded for a languageCORE p.23Speak a new language')
      expect(listed(dialog, 'Will be set aside')).toEqual(['Criminal Professions: 7 · chosen', NAME_LINE])
      expect(actions(dialog)).toEqual(['Keep current profession', 'Apply new trade'])
      await press(dialog, 'Keep current profession')
      await focusOn(() => tradeRadio(SPEAK))
      // C4: o `input` clicado e recusado, no DOM.
      expect(checked(within(trades()).getAllByRole('radio') as HTMLInputElement[])).toEqual([])
      expect(tradeRadio(SPEAK).closest('label')!.hasAttribute('data-selected')).toBe(false)
      expect(segment('Trade for a language').checked).toBe(true)
      expect(repository.save).not.toHaveBeenCalled()

      const group = trades()
      dialog = await traded(READ)
      expect(heading(dialog)).toBe('Trade Profession 1 for a language to read?')
      await press(dialog, 'Apply new trade')
      expect(trades()).toBe(group)
      expect(tradeRadio(READ).checked).toBe(true)
      expect(block(P1).textContent).toBe('Traded for a languageRead one you speak · CORE p.23')
      await focusOn(() => tradeRadio(READ))
    })

    it('FR-STEP-017, FR-CHG-004, FR-CHG-018 (by-trade): from one trade to the other, Keep leaves the current one marked in the DOM; back to a profession, the actions say trade and profession; a trade made before brings its language back', async () => {
      const SPOKEN = { [P1]: trade('speak'), [P1_SPEAK]: language('elvish') }
      await open(SPOKEN)
      let dialog = await traded(READ)
      expect(heading(dialog)).toBe('Change Profession 1 from a language to speak to a language to read?')
      expect(actions(dialog)).toEqual(['Keep current trade', 'Apply new trade'])
      expect(listed(dialog, 'Will be set aside')).toEqual(['Extra language: Elvish'])
      await press(dialog, 'Keep current trade')
      expect(checked(within(trades()).getAllByRole('radio') as HTMLInputElement[])).toEqual([tradeRadio(SPEAK)])
      await focusOn(() => tradeRadio(READ))

      await userEvent.click(segment('Choose'))
      dialog = await chooseEntry('3 Criminal Professions', 'Criminal Professions', '7 CORE p.24')
      expect(heading(dialog)).toBe('Change Profession 1 from a language to speak to Criminal Professions 7?')
      expect(actions(dialog)).toEqual(['Keep current trade', 'Apply new profession'])
      cleanup()

      await open({ ...criminal7('chosen', 'Bell-counter'), [P1_SPEAK]: suspended(language('elvish')) })
      dialog = await traded(SPEAK)
      expect(listed(dialog, 'Will be restored')).toEqual(['Extra language: Elvish'])
      await press(dialog, 'Apply new trade')
      expect(checked(options(P1_SPEAK))).toEqual([option(P1_SPEAK, 'Elvish')])
    })

    it('FR-CHG-004, FR-CHG-005, FR-STEP-019 (profession-lines): the lists show the GM mark on the name, a reading of a typed language as its name and language in wrapping text, and what each depends on', async () => {
      await open({
        ...secret(),
        [P1]: chosen('5'),
        [P1_RELIGIOUS]: chosen('1-2'),
        [`${P1_RELIGIOUS}=1-2/name`]: written('Bell-counter', true),
        [`${P1_RELIGIOUS}=1-2/language`]: reading(NAMED),
      })
      const dialog = await traded(READ)
      expect(heading(dialog)).toBe('Trade Profession 1 for a language to read?')
      expect(texts(column(dialog, 'Current'), '.effect-chip')).toEqual(['Read and write (Secret Language)'])
      expect([...listed(dialog, 'Will be set aside')].sort()).toEqual(
        [
          'Religious Professions: 1–2 · chosen',
          'Profession 1 name · renamed with GM approvalBell-counterdepends on Religious Professions',
          `${TO_READ_WRITE}${NAMED} · Secret Languagedepends on Religious Professions`,
        ].sort(),
      )
      expect(texts(within(dialog).getByRole('list', { name: 'Will be set aside' }), '.written-text').sort()).toEqual(['Bell-counter', `${NAMED} · Secret Language`].sort())
    })
  })

  describe('open notice', () => {
    const lines = (text: string) => {
      const notice = within(main()).getByText(NOTICE_TITLE).closest('.inline-alert') as HTMLElement
      return items(within(notice).getByRole('list', { name: text }))
    }

    it('FR-CONT-016, FR-CHG-012 (profession-lines, open-notice): restored slots say the root with its table, the trade without a mode, the type table, the name and the languages by what they give', async () => {
      files[SERVED] = WITH_SLOTS
      setup({
        document: person({
          [P1]: suspended(trade('speak')),
          [P1_SPEAK]: suspended(language('elvish')),
          [P2]: suspended(rolled('5', 5)),
          [P2_RELIGIOUS]: suspended(rolled('9-10', 10)),
          [`${P2_RELIGIOUS}=9-10/name`]: suspended(written('Fog-seller', true)),
          [`${P2_RELIGIOUS}=9-10/language`]: suspended(language('elvish')),
        }),
      })
      renderBuilder()
      await stepTitle("What is your character's ancestry?")
      expect([...lines('Restored, because the current rules have them again:')].sort()).toEqual(
        [
          'Profession 1: a language to speak',
          'Extra language: Elvish',
          'Profession 2: 5 Religious Professions · rolled',
          'Religious Professions: 9–10 · rolled',
          'Profession 2 name · renamed with GM approvalFog-seller',
          'Language to read and write: Elvish',
        ].sort(),
      )
    })

    it('FR-CONT-016, FR-CHG-012 (profession-lines, from the log): saved with the slots and opened with rules that no longer have them, the lines come from the log: "Profession Types", "Profession name" and "Language"', async () => {
      const { session, saved } = await slotsStep({ document: person(), random: sequence([4, 9]) })
      await userEvent.click(segment('Roll'))
      await userEvent.click(button('Roll d6 + d20'))
      await userEvent.type(within(region()).getByRole('textbox', { name: 'Profession 1 name' }), 'Bell-counter')
      await userEvent.click(within(region()).getByText(MARK))
      await userEvent.click(button('Use this name'))
      await userEvent.click(segment('Trade for a language', 2))
      await pick(tradeRadio(SPEAK, 2))
      await pick(option(`${P2}=speak/language`, 'Elvish'))
      await storySettled(session, saved, 4)
      cleanup()

      files[SERVED] = corePack
      setup({ document: saved.at(-1) })
      renderBuilder()
      await stepTitle("What is your character's ancestry?")
      expect([...lines('Set aside, because the current rules no longer have them:')].sort()).toEqual(
        [
          'Profession Types: 5 · rolled',
          'Religious Professions: 9–10 · rolled',
          'Profession name · renamed with GM approvalBell-counter',
          'Profession Types: traded for a language',
          'Language: Elvish',
        ].sort(),
      )
    })
  })
})

// FEAT-032 T8 (SCR-WEB-009; ui-design da FEAT-032, artisan-name): o ofício da Background 12, com o pacote real como está.
describe('Story step: the Artisan trade name (FEAT-032 T8)', () => {
  afterEach(cleanup)

  const BACKGROUND = 'ancestry=dwarf/background'
  const NAME = `${BACKGROUND}=12/profession`
  const NOTE = 'The name that comes with this entry. You can use your own instead.'
  const MARK = 'Renamed with GM approval'
  const dwarf = (decisions: Record<string, unknown> = {}) => {
    const document = stored({ ancestry: 'ancestry:dwarf' }, ['sotdl.core'])
    return { ...document, decisions: { ...document.decisions, ...decisions } }
  }
  const twelve = { [BACKGROUND]: { mode: 'chosen', value: '12', book: 'sotdl.core' } }
  const background = () => card('Dwarf Background')
  const box = () => document.getElementById(slotElementId(NAME))!
  const block = () => document.getElementById(`${slotElementId(NAME)}-result`)!
  const button = (name: string) => within(background()).getByRole('button', { name })
  const nameField = () => within(background()).getByRole('textbox', { name: 'Profession name' }) as HTMLInputElement
  const chips = () => [...resultColumn(BACKGROUND)!.querySelectorAll('.effect-chip')].map((chip) => chip.textContent)
  const main = () => screen.getByRole('main')

  async function story(options: Parameters<typeof setup>[0]) {
    const result = setup(options)
    renderBuilder('story')
    await screen.findByRole('region', { name: 'Dwarf Background' })
    return result
  }

  it('FR-STEP-019, FR-DEC-009, FR-DEC-010, NFR-REL-001 (artisan-name): the Background 12 shows Artisan in a solid box below the result, in every segment, out of the counters; a name of your own shows next to it before the save ends, the chip stays "Profession +1 (Artisan)", and "Undo name" goes back to Artisan', async () => {
    const { session, control, saved } = await story({ document: dwarf(twelve), holdSave: true })
    const write = vi.spyOn(session, 'write')
    const clear = vi.spyOn(session, 'clear')
    expect(box().className).toBe('subdecision profession-name subdecision--decided')
    expect(block().textContent).toBe(`Profession nameArtisan${NOTE}`)
    expect(resultColumn(BACKGROUND)!.contains(box())).toBe(false)
    expect(within(box()).queryByText('Or decide later: it stays in Open decisions.')).toBeNull()
    expect(within(box()).queryByText('Decided.')).toBeNull()
    for (const mode of ['Roll', 'Write', 'Choose']) {
      await userEvent.click(within(modes('Dwarf Background')).getByRole('radio', { name: mode }))
      expect(block().textContent).toBe(`Profession nameArtisan${NOTE}`)
    }
    // Uma decidida e cinco tabelas abertas: a vaga do nome não conta, nem está em Open decisions.
    expect(within(main()).getByText('1 of 6 decided')).toBeTruthy()
    expect(within(main()).getByText('5 open')).toBeTruthy()
    expect(within(screen.getByRole('complementary', { name: 'Summary' })).queryByRole('link', { name: /Profession name/ })).toBeNull()

    await userEvent.click(button('Change name'))
    expect(document.activeElement).toBe(nameField())
    expect(describedBy(nameField())).toEqual(['Type the name to use instead of Artisan. Up to 100 characters.'])
    await userEvent.type(nameField(), 'Lamp-mender')
    await userEvent.click(within(background()).getByText(MARK))
    await userEvent.click(button('Use this name'))
    expect(write).toHaveBeenCalledWith(NAME, 'Lamp-mender', { approved: true })
    expect(block().textContent).toBe(`Profession nameLamp-mender · Artisan${MARK}`)
    expect(chips()).toEqual(['Profession +1 (Artisan)'])
    expect(within(main()).getByText('1 of 6 decided')).toBeTruthy()
    expect(saved).toEqual([])
    await nextFrame()
    expect(document.activeElement).toBe(block())
    control.release()
    await storySettled(session, saved, 1)
    expect(document.activeElement).toBe(block())

    control.hold()
    await userEvent.click(button('Undo name'))
    expect(clear).toHaveBeenCalledWith(NAME)
    expect(block().textContent).toBe(`Profession nameArtisan${NOTE}`)
    await nextFrame()
    expect(document.activeElement).toBe(block())
    control.release()
    await storySettled(session, saved, 2)
  })

  it('FR-DEC-009, FR-DEC-021 (artisan-name): an empty name is refused in the live region of the form, with the focus kept on the button', async () => {
    await story({ document: dwarf(twelve) })
    await userEvent.click(button('Change name'))
    await userEvent.click(button('Use this name'))
    const error = await within(box()).findByText("Type a name first. Spaces alone don't count.")
    expect(error.closest('[aria-live="polite"]')).toBeTruthy()
    expect(document.activeElement).toBe(button('Use this name'))
  })

  it('FR-DEC-023, FR-STEP-012 (artisan-name): Roll all that draws the Background 12 announces nothing still open, and "Decide now" has no "Also open"', async () => {
    const random = sequence([4, 2, 4, 1, 0, 0, 0, 5, 5, 5, 11, 1, 1, 1])
    const { session, saved } = await story({ document: dwarf(), random })
    await userEvent.click(within(main()).getByRole('button', { name: 'Roll all undecided · 6' }))
    const announcement = main().querySelector('.roll-all [role="status"]')!.textContent
    expect(announcement).toMatch(/^Rolled 6 tables\. .*Dwarf Background: 12\. Dwarf Personality: 5–6\.$/)
    expect(block().textContent).toBe(`Profession nameArtisan${NOTE}`)
    expect(within(main()).getByText('6 of 6 decided')).toBeTruthy()
    await storySettled(session, saved, 1)
    cleanup()

    setup({ document: dwarf(twelve) })
    renderBuilder()
    await stepTitle("What is your character's ancestry?")
    expect(within(main()).queryByText(/Also open/)).toBeNull()
  })
})
