import { describe, expect, it } from 'vitest'
import core from '../../packs/sotdl.core.json'
import { withProfessionSlots } from '../../test-support/profession-slots'
import type { Book, CharacterDocument, Decision } from '../content'
import { evaluate, impact, resolve, rollAllKeys, type SlotView } from '../engine'
import { rollAllChange, type RolledSlot } from './changes'
import { createCharacterSession } from './session'

// Guarda unitária da NFR-PERF-002 para o Roll all undecided (FEAT-010 §5, AC-13; D10): o candidato com faces fixas,
// o `settle` dele e o `impact` com `key` nulo, 200 execuções, p95 ≤ 20 ms, um quinto de 100 ms, como as guardas da
// FEAT-008 e da FEAT-011. O número sai no console, para o relatório de aceite.

const RUNS = 200
const LIMIT_MS = 20
const AT = '2026-01-02T00:00:00.000Z'

/** p95 pelo posto mais próximo: a 190ª de 200 amostras em ordem. */
function p95Of(run: () => unknown): number {
  const samples: number[] = []
  for (let i = 0; i < RUNS; i++) {
    const start = performance.now()
    run()
    samples.push(performance.now() - start)
  }
  samples.sort((a, b) => a - b)
  return samples[Math.ceil(0.95 * RUNS) - 1]
}

type TableSlot = Extract<SlotView, { kind: 'table' }>

/** A decisão rolada e a entrada dela, como a sessão as monta (FEAT-009 §3.2, §3.3), com as faces dadas. */
function rolledIn(slot: TableSlot, faces: number[]): RolledSlot {
  const { table } = slot
  const modifier = table.dice.modifier ?? 0
  const total = faces.reduce((sum, face) => sum + face, modifier)
  const entry = table.entries.find(({ range: [start, end] }) => start <= total && total <= end)!
  const decision: Decision = { mode: 'rolled', dice: faces, modifier, total, entry: entry.key, rolls: 1, book: table.provenance.book }
  const draft: RolledSlot['draft'] = {
    kind: 'decision',
    slot: slot.key,
    slotKind: 'table',
    step: { id: slot.stepId, name: 'Story' },
    origin: slot.source,
    mode: 'rolled',
    subject: { id: table.id, name: table.name },
    source: { book: entry.provenance.book, abbr: entry.provenance.abbr, ...(entry.provenance.page !== undefined && { page: entry.provenance.page }) },
    result: { entry: entry.key },
    roll: { count: table.dice.count, sides: table.dice.sides, modifier, total, rolls: 1, faces },
  }
  return { slot, decision, draft }
}

describe('Roll all undecided: time guard (FEAT-010)', () => {
  it('NFR-PERF-002: the Roll all candidate of a core Dwarf with the six tables undecided, with settle and impact with a null key, stays under 20 ms at p95 (AC-13)', () => {
    const rules = resolve([core as unknown as Book], ['sotdl.core'])
    const before: CharacterDocument = {
      schema: 1,
      id: 'c1',
      contentVersion: '0.0.0',
      revision: 2,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      sources: { order: ['sotdl.core'] },
      decisions: { ancestry: { mode: 'chosen', value: 'ancestry:dwarf', logged: 1 } },
      text: {},
      log: [],
    }
    // A visão de antes é a do snapshot: fica fora da medida, como na sessão.
    const view = evaluate(rules, before)
    const keys = rollAllKeys(view, 'step:story')
    expect(keys).toHaveLength(6)
    const slots = keys.map((key) => view.slots.find((slot) => slot.key === key) as TableSlot)
    // Faces fixas: a mais alta de cada dado, para cair numa entrada de qualquer tabela.
    const faces = slots.map((slot) => Array.from({ length: slot.table.dice.count }, () => slot.table.dice.sides))

    const run = () => {
      const candidate = rollAllChange(rules, before, slots.map((slot, i) => rolledIn(slot, faces[i])), AT)
      return impact(rules, before, candidate.document, null)
    }
    // O que a medida cobre: seis decisões, seis entradas, nenhuma marca, e o diálogo não abre.
    const result = run()
    expect(result.after.slots.filter((slot) => slot.kind === 'table' && slot.decided)).toHaveLength(6)
    expect(result.after.steps.find((step) => step.id === 'step:story')?.status).toBe('done')
    expect(result).not.toHaveProperty('change')
    expect(result.needsDialog).toBe(false)

    const time = p95Of(run)
    console.info(`NFR-PERF-002 Roll all candidate + settle + impact(null) p95, core (Dwarf, six tables): ${time.toFixed(3)} ms over ${RUNS} runs`)
    expect(time).toBeLessThanOrEqual(LIMIT_MS)
  })

  it('NFR-PERF-002: the Roll all candidate that draws Background 13 and restores the language stored under it, with settle and impact with a null key, stays under 20 ms at p95 (FEAT-012 AC-16)', () => {
    const rules = resolve([core as unknown as Book], ['sotdl.core'])
    const language = 'ancestry=dwarf/background=13/language'
    const chosen = (value: string, logged: number): Decision => ({ mode: 'chosen', value, book: 'sotdl.core', logged })
    // Assentado: a Background limpa, e a escolha de idioma guardada sob a 13, marcada.
    const before: CharacterDocument = {
      schema: 1,
      id: 'c1',
      contentVersion: '0.0.0',
      revision: 9,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      sources: { order: ['sotdl.core'] },
      decisions: {
        ancestry: { mode: 'chosen', value: 'ancestry:dwarf', logged: 1 },
        'ancestry=dwarf/hated-creature': chosen('1-2', 4),
        'ancestry=dwarf/age': chosen('8-12', 5),
        'ancestry=dwarf/build': chosen('9-12', 6),
        'ancestry=dwarf/appearance': chosen('9-11', 7),
        'ancestry=dwarf/personality': chosen('9-12', 8),
        [language]: { mode: 'chosen', value: 'language:elvish', logged: 3, setAside: true },
      },
      text: {},
      log: [],
    }
    const view = evaluate(rules, before)
    const keys = rollAllKeys(view, 'step:story')
    expect(keys).toEqual(['ancestry=dwarf/background'])
    const slot = view.slots.find((candidate) => candidate.key === keys[0]) as TableSlot

    const run = () => {
      const candidate = rollAllChange(rules, before, [rolledIn(slot, [13])], AT)
      return impact(rules, before, candidate.document, null)
    }
    // O que a medida cobre: a Background em 13, a escolha de idioma restaurada, e o diálogo abre.
    const result = run()
    expect(result.restored.map((item) => item.key)).toEqual([language])
    expect(result.setAside).toEqual([])
    expect(result.after.slots.find((candidate) => candidate.key === language)).toMatchObject({ decided: true, value: 'language:elvish' })
    expect(result.needsDialog).toBe(true)

    const time = p95Of(run)
    console.info(`NFR-PERF-002 Roll all candidate + settle + impact(null) p95, core (Dwarf, Background 13, language restored): ${time.toFixed(3)} ms over ${RUNS} runs`)
    expect(time).toBeLessThanOrEqual(LIMIT_MS)
  })
})

describe('the Roll all cascade of the professions: time guard (FEAT-032)', () => {
  it('NFR-PERF-002: the whole Roll all command of Professions & languages (two types, two professions, the reevaluations, the change, settle and impact), on a complete Dwarf, stays under 20 ms at p95 (FEAT-032 AC-20)', async () => {
    const rules = resolve([withProfessionSlots(core) as unknown as Book], ['sotdl.core'])
    const language = 'ancestry=dwarf/background=13/language'
    const entryOf = (value: string, logged: number): Decision => ({ mode: 'chosen', value, book: 'sotdl.core', logged })
    const before: CharacterDocument = {
      schema: 1,
      id: 'c1',
      contentVersion: '0.0.0',
      revision: 11,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      sources: { order: ['sotdl.core'] },
      decisions: {
        ancestry: { mode: 'chosen', value: 'ancestry:dwarf', logged: 1 },
        'ancestry=dwarf/hated-creature': entryOf('1-2', 2),
        'ancestry=dwarf/age': entryOf('8-12', 3),
        'ancestry=dwarf/build': entryOf('9-12', 4),
        'ancestry=dwarf/appearance': entryOf('9-11', 5),
        'ancestry=dwarf/background': entryOf('13', 6),
        'ancestry=dwarf/personality': entryOf('9-12', 7),
        [language]: { mode: 'chosen', value: 'language:secret-language', logged: 8 },
        [`${language}=secret-language/name`]: { mode: 'written', text: "Thieves' Hand", logged: 9 },
        adjustment: { mode: 'chosen', value: { decrease: 'attribute:strength', increase: 'attribute:intellect' }, logged: 10 },
      },
      text: {},
      log: [],
    }
    // Faces fixas: d6 1 e 5, d20 10 e 10 (o sorteio é a face menos 1).
    const draws = [0, 4, 9, 9]
    let drawn = 0
    const session = createCharacterSession({
      repository: { list: async () => [], get: async () => before, save: async () => undefined, delete: async () => undefined },
      loadRules: async () => rules,
      now: () => new Date(AT),
      random: () => draws[drawn++],
    })
    // O comando da sessão até o snapshot novo, que sai antes da gravação (D11 da FEAT-007); a abertura e a gravação ficam
    // fora da medida. Cada execução parte do mesmo documento.
    const samples: number[] = []
    for (let i = 0; i < RUNS; i++) {
      await session.open('c1')
      drawn = 0
      const start = performance.now()
      const rolling = session.rollAll('step:professions-languages')
      samples.push(performance.now() - start)
      const snapshot = session.getSnapshot()
      if (snapshot.status !== 'ready') throw new Error('expected ready')
      expect(snapshot.save).toBe('saving')
      expect(snapshot.document.log.map((logged) => logged.slot)).toEqual([
        'profession-1',
        'profession-1=1/profession',
        'profession-2',
        'profession-2=5/profession',
      ])
      expect(drawn).toBe(4)
      await rolling
    }
    samples.sort((a, b) => a - b)
    const time = samples[Math.ceil(0.95 * RUNS) - 1]
    console.info(`NFR-PERF-002 Roll all command p95, core (complete Dwarf, two types and two professions): ${time.toFixed(3)} ms over ${RUNS} runs`)
    expect(time).toBeLessThanOrEqual(LIMIT_MS)
  })
})
