// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, type App as AppInstance, type CharacterSession, type Repository } from '../app'
import { App } from './App'

// Casca da interface (technical-design da FEAT-007, §3.4 e D12; ui-design, Builder frame, "Saída com gravação
// pendente"): o aviso ao sair é da casca, enquanto houver gravação de sessão, em qualquer tela. O `app` é um `createApp`
// real sobre um repositório em memória, com o pacote fictício servido por um fetch falso.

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
          { id: 'ancestry:troll', name: 'Troll', page: 6, attributes: { 'attribute:might': 12 }, characteristics: { 'characteristic:stature': 2 } },
        ],
      },
    ],
  },
}
const fetch = async (url: string) => ({ ok: url in files, status: url in files ? 200 : 404, json: async () => files[url] })

const stored = () => ({
  schema: 1,
  id: 'c1',
  contentVersion: '0.0.0',
  revision: 1,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  sources: { order: ['test.core'] },
  decisions: {},
  text: {},
  log: [],
})

const current: { app?: AppInstance } = {}
vi.mock('../app', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../app')>()),
  app: new Proxy({}, { get: (_, key) => Reflect.get(current.app!, key) }),
}))

/**
 * `holdSave`: as gravações ficam pendentes até `control.release()`, como um IndexedDB ocupado (DEF-016). `failSave`:
 * a gravação lança. `saved` guarda as gravações bem-sucedidas; `settled` conta as que terminaram, com sucesso ou falha.
 */
function setup(options: { holdSave?: boolean; failSave?: boolean } = {}) {
  const control = { release: () => {} }
  const held = options.holdSave ? new Promise<void>((resolve) => (control.release = resolve)) : Promise.resolve()
  const saved: unknown[] = []
  const settled: boolean[] = []
  let document: unknown = stored()
  const repository: Repository = {
    list: async () => [],
    get: async () => structuredClone(document) as never,
    save: async (doc) => {
      try {
        await held
        if (options.failSave) throw new Error('quota exceeded')
        saved.push(structuredClone(doc))
        document = doc
        settled.push(true)
      } catch (error) {
        settled.push(false)
        throw error
      }
    },
    delete: async () => undefined,
  }
  const steps = new Map<string, string>()
  const lastStep = { get: (id: string) => steps.get(id), set: (id: string, slug: string) => void steps.set(id, slug), forget: () => undefined }
  const app = createApp({ repository, packs: { baseUrl: '/', fetch }, lastStep })
  // As sessões que o construtor cria, para ler o snapshot delas (como no Builder.test.tsx).
  const sessions: CharacterSession[] = []
  current.app = {
    ...app,
    createSession: () => {
      const session = app.createSession()
      sessions.push(session)
      return session
    },
  }
  return { control, saved, settled, session: () => sessions.at(-1)! }
}

/** Um `beforeunload` disparado na janela, como o do navegador ao fechar a aba: devolve se a página pediu para ficar. */
const leave = () => {
  const event = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(event)
  return event.defaultPrevented
}

async function chooseTroll() {
  await userEvent.click(await screen.findByRole('radio', { name: 'Troll' }))
  await userEvent.click(screen.getByRole('button', { name: 'Choose Troll' }))
  expect(screen.getByRole('radio', { name: 'Troll, your choice' })).toBeTruthy()
}

/** Sai do construtor pelo link dado e espera a tela de destino, com o construtor desmontado. */
async function leaveBuilder(link: string, heading: string) {
  await userEvent.click(screen.getByRole('link', { name: link }))
  await screen.findByRole('heading', { level: 1, name: heading })
  expect(screen.queryByRole('navigation', { name: 'Creation steps' })).toBeNull()
}

describe('App shell: leaving with a pending save', () => {
  beforeEach(() => {
    window.location.hash = '#/characters/c1/ancestry'
  })
  afterEach(cleanup)

  // DEF-016, movidos do Builder.test.tsx pela emenda de 2026-12-09 (technical-design, D12, C7), com as mesmas asserções:
  // o ouvinte saiu da moldura para a casca.
  it('DEF-016 NFR-REL-001 FR-CHAR-009: while a decision is being saved, leaving the page asks for confirmation; once saved, it does not', async () => {
    const { session, control, saved } = setup({ holdSave: true })
    render(<App />)
    await userEvent.click(await screen.findByRole('radio', { name: 'Troll' }))
    expect(leave()).toBe(false)

    await userEvent.click(screen.getByRole('button', { name: 'Choose Troll' }))
    // A escolha já está na tela, e a gravação está retida (D11): sair agora a perderia.
    expect(screen.getByRole('radio', { name: 'Troll, your choice' })).toBeTruthy()
    expect(saved).toEqual([])
    expect(leave()).toBe(true)

    control.release()
    await vi.waitFor(() => expect(saved).toHaveLength(1))
    await vi.waitFor(() => expect(session().getSnapshot()).toMatchObject({ save: 'saved' }))
    await act(async () => {}) // a tela recebe o snapshot gravado
    expect(leave()).toBe(false)
  })

  it('DEF-016 NFR-REL-001 FR-CHAR-010: after a failed save, leaving the page does not ask; the alert says what is lost', async () => {
    const { session } = setup({ failSave: true })
    render(<App />)
    await userEvent.click(await screen.findByRole('radio', { name: 'Troll' }))
    await userEvent.click(screen.getByRole('button', { name: 'Choose Troll' }))
    await screen.findByRole('alert')
    expect(session().getSnapshot()).toMatchObject({ save: 'failed' })
    expect(leave()).toBe(false)
  })

  it.each([
    ['the Home, by the brand', 'SotDL Generator', 'My characters'],
    ['the About, by the footer', 'About', 'About'],
  ])(
    'DEF-022 NFR-REL-001 FR-CHAR-009: with a decision being saved, after leaving the builder for %s, closing the page asks for confirmation; once saved, it does not',
    async (_, link, heading) => {
      const { control, saved } = setup({ holdSave: true })
      render(<App />)
      await chooseTroll()

      await leaveBuilder(link, heading)
      // A sessão segue gravando fora do construtor, e a gravação está retida: fechar agora a perderia.
      expect(saved).toEqual([])
      expect(leave()).toBe(true)

      control.release()
      await vi.waitFor(() => expect(saved).toHaveLength(1))
      await act(async () => {}) // a casca recebe o fim da gravação
      expect(leave()).toBe(false)
    },
  )

  it('DEF-022 NFR-REL-001 FR-CHAR-010: when the save fails after leaving the builder, closing the page does not ask', async () => {
    const { control, saved, settled } = setup({ holdSave: true, failSave: true })
    render(<App />)
    await chooseTroll()
    await leaveBuilder('SotDL Generator', 'My characters')

    control.release()
    await vi.waitFor(() => expect(settled).toEqual([false]))
    await act(async () => {}) // a casca recebe o fim da gravação
    expect(saved).toEqual([])
    expect(leave()).toBe(false)
  })
})
