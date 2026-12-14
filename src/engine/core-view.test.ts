import { describe, expect, it } from 'vitest'
import type { Book, CharacterDocument } from '../content'
import core from '../../packs/sotdl.core.json'
import { withProfessionSlots } from '../../test-support/profession-slots'
import { ancestryDetail, countsAsOpen, evaluate, impact, preview, resolve } from '.'

// O pacote oficial real (validado pelo schema em src/content/core-pack.test.ts), com os valores da §4.
const rules = resolve([core as unknown as Book], ['sotdl.core'])

function character(decisions: Record<string, string | number> = {}): CharacterDocument {
  return {
    schema: 1,
    id: 'c1',
    contentVersion: '0.0.0',
    revision: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    sources: { order: ['sotdl.core'] },
    decisions: Object.fromEntries(Object.entries(decisions).map(([key, value]) => [key, { mode: 'chosen', value }])),
    text: {},
    log: [],
  }
}
const values = (view: ReturnType<typeof evaluate>) =>
  Object.fromEntries(view.summary.characteristics.map((c) => [c.name, c.value]))

describe('evaluate: live summary with the core pack', () => {
  it('FR-FLOW-012, FR-CALC-001: Dwarf gives Health 14, Perception 11, Healing Rate 3, Speed 8, Size 1/2 and modifiers 0/−1/0/0', () => {
    const view = evaluate(rules, character({ ancestry: 'ancestry:dwarf' }))
    expect(view.summary.attributes.map((a) => [a.name, a.score, a.modifier])).toEqual([
      ['Strength', 10, 0],
      ['Agility', 9, -1],
      ['Intellect', 10, 0],
      ['Will', 10, 0],
    ])
    expect(values(view)).toMatchObject({ Health: 14, Perception: 11, 'Healing Rate': 3, Speed: 8, Size: 0.5, Defense: 9 })
    expect(view.summary.gained.languages.map((l) => [l.name, l.abilities])).toEqual([
      ['Common Tongue', ['speak']],
      ['Dwarfish', ['speak', 'read', 'write']],
    ])
    expect(view.summary.gained.talents.map((t) => t.name)).toEqual(['Darksight', 'Hated Creature', 'Robust Constitution'])
  })

  it('FR-STEP-003, FR-CALC-001: Human without Size leaves Size pending on ancestry=human/size', () => {
    const size = evaluate(rules, character({ ancestry: 'ancestry:human' })).summary.characteristics.find((c) => c.name === 'Size')
    expect(size).toMatchObject({ value: null, pendingOn: 'ancestry=human/size', formula: '1/2 or 1' })
    const decided = evaluate(rules, character({ ancestry: 'ancestry:human', 'ancestry=human/size': 1 }))
    expect(values(decided).Size).toBe(1)
  })

  it('FR-FLOW-012: each value carries its base term and origin (ancestry or the standard rule)', () => {
    const view = evaluate(rules, character({ ancestry: 'ancestry:dwarf' }))
    const dwarf = { kind: 'ancestry', id: 'ancestry:dwarf', name: 'Dwarf' }
    expect(view.summary.attributes[0].composition).toEqual([{ stage: 'base', value: 10, origin: dwarf }])
    const byName = (name: string) => view.summary.characteristics.find((c) => c.name === name)!.composition
    expect(byName('Health')).toEqual([{ stage: 'base', value: 14, formula: 'Strength + 4', origin: dwarf }])
    expect(byName('Healing Rate')).toEqual([
      {
        stage: 'base',
        value: 3,
        formula: 'Health / 4, rounded down',
        origin: { kind: 'default', id: 'characteristic:healing-rate' },
      },
    ])
  })

  it('FR-FLOW-014: preview of Dwarf → Human lists what would change and leaves the document as it was', () => {
    const document = character({ ancestry: 'ancestry:dwarf' })
    const before = JSON.stringify(document)
    const { view, changes } = preview(rules, document, 'ancestry', 'ancestry:human')
    expect(view.ancestry).toBe('ancestry:human')
    expect(changes.attributes).toEqual([{ id: 'attribute:agility', name: 'Agility', from: 9, to: 10 }])
    expect(changes.characteristics.map((c) => [c.name, c.from, c.to])).toEqual([
      ['Perception', 11, 10],
      ['Defense', 9, 10],
      ['Health', 14, 10],
      ['Healing Rate', 3, 2],
      ['Size', 0.5, null],
      ['Speed', 8, 10],
    ])
    // Size do Human fica em aberto na própria etapa; as outras etapas continuam liberadas. O +1 abre Attributes, e a
    // concessão de idioma ou profissão abre Professions & languages (FEAT-008 §3.3 e §7).
    expect(changes.steps.map((s) => [s.name, s.from, s.to])).toEqual([
      ['Ancestry', 'done', 'open'],
      ['Attributes', 'done', 'open'],
      // FEAT-009 §7: o Human não tem tabelas, e a Story do Dwarf deixa de estar aberta.
      ['Story', 'open', 'not-started'],
      ['Professions & languages', 'not-started', 'open'],
    ])
    expect(JSON.stringify(document)).toBe(before)
  })

  it('FR-FLOW-014: preview from no ancestry opens the locked steps', () => {
    const { changes } = preview(rules, character(), 'ancestry', 'ancestry:dwarf')
    expect(changes.steps.map((s) => [s.name, s.from, s.to])).toEqual([
      ['Ancestry', 'not-started', 'done'],
      // Só com a vaga opcional do ajuste, a etapa fica `done` (FEAT-008 §3.3 e §7).
      ['Attributes', 'locked', 'done'],
      // FEAT-009 §7: as seis tabelas do Dwarf abrem a Story.
      ['Story', 'locked', 'open'],
      ['Professions & languages', 'locked', 'not-started'],
      ['Wealth & equipment', 'locked', 'not-started'],
      ['Interesting thing', 'locked', 'not-started'],
      ['Roleplaying', 'locked', 'optional'],
      ['Review', 'locked', 'not-started'],
    ])
    expect(changes.characteristics.find((c) => c.name === 'Health')).toMatchObject({ from: null, to: 14 })
  })
})

describe('Attributes step with the core pack', () => {
  const dwarf = { kind: 'ancestry', id: 'ancestry:dwarf', name: 'Dwarf' }
  const adjustment = { kind: 'slot', key: 'adjustment', stepId: 'step:attributes', slotKind: 'attribute-shift' }
  const adjusted = (ancestry: string) => {
    const document = character({ ancestry })
    document.decisions.adjustment = { mode: 'chosen', value: { decrease: 'attribute:strength', increase: 'attribute:intellect' } }
    return document
  }

  it('FR-STEP-007: the four attributes of the Dwarf, with modifier and composition, before and after the adjustment', () => {
    const view = evaluate(rules, character({ ancestry: 'ancestry:dwarf' }))
    expect(view.summary.attributes.map((a) => [a.name, a.score, a.modifier, a.composition])).toEqual([
      ['Strength', 10, 0, [{ stage: 'base', value: 10, origin: dwarf }]],
      ['Agility', 9, -1, [{ stage: 'base', value: 9, origin: dwarf }]],
      ['Intellect', 10, 0, [{ stage: 'base', value: 10, origin: dwarf }]],
      ['Will', 10, 0, [{ stage: 'base', value: 10, origin: dwarf }]],
    ])

    const after = evaluate(rules, adjusted('ancestry:dwarf'))
    expect(after.summary.attributes.map((a) => [a.name, a.score, a.modifier])).toEqual([
      ['Strength', 9, -1],
      ['Agility', 9, -1],
      ['Intellect', 11, 1],
      ['Will', 10, 0],
    ])
    expect(after.summary.attributes[0].composition).toEqual([
      { stage: 'base', value: 10, origin: dwarf },
      { stage: 'modifier', value: -1, origin: adjustment },
    ])
    expect(after.summary.attributes[2].composition).toEqual([
      { stage: 'base', value: 10, origin: dwarf },
      { stage: 'modifier', value: 1, origin: adjustment },
    ])
  })

  it('FR-FLOW-001: Attributes is done with Dwarf; with Human, Attributes and Professions & languages are open', () => {
    const states = (view: ReturnType<typeof evaluate>) => view.steps.map((s) => [s.name, s.status])
    const others = [
      ['Story', 'not-started'],
      ['Wealth & equipment', 'not-started'],
      ['Interesting thing', 'not-started'],
      ['Roleplaying', 'optional'],
      ['Review', 'not-started'],
    ]
    for (const document of [character({ ancestry: 'ancestry:dwarf' }), adjusted('ancestry:dwarf')]) {
      const view = evaluate(rules, document)
      // FEAT-009 §7: com Dwarf, a Story fica aberta pelas tabelas; com Human, não muda.
      expect(states(view)).toEqual(
        expect.arrayContaining([['Attributes', 'done'], ['Story', 'open'], ['Professions & languages', 'not-started'], ...others.slice(1)]),
      )
      expect(view.steps[1]).toMatchObject({ decided: 0, open: 0, total: 0 })
    }
    const human = evaluate(rules, character({ ancestry: 'ancestry:human' }))
    expect(states(human)).toEqual([
      ['Ancestry', 'open'],
      ['Attributes', 'open'],
      ['Story', 'not-started'],
      ['Professions & languages', 'open'],
      ...others.slice(1),
    ])
    expect(human.steps[1]).toMatchObject({ decided: 0, open: 1, total: 1 })
    expect(human.steps[3]).toMatchObject({ decided: 0, open: 1, total: 1 })
    expect(human.openDecisions.map((decision) => decision.key)).not.toContain('adjustment')
  })
})

describe('characteristics with formula and limits, with the core pack', () => {
  const adjust = (ancestry: string, decrease: string, increase: string) => {
    const document = character({ ancestry })
    document.decisions.adjustment = { mode: 'chosen', value: { decrease: `attribute:${decrease}`, increase: `attribute:${increase}` } }
    return document
  }

  it('FR-CALC-003: the ten characteristics of the Dwarf with readable formula, limits and value', () => {
    const view = evaluate(rules, character({ ancestry: 'ancestry:dwarf' }))
    expect(view.summary.characteristics.map((c) => [c.name, c.formula, c.limits, c.value])).toEqual([
      ['Perception', 'Intellect + 1', [{ bound: 'max', formula: '25', limit: 25 }], 11],
      ['Defense', 'Agility', [{ bound: 'max', formula: '25', limit: 25 }], 9],
      ['Health', 'Strength + 4', [], 14],
      ['Healing Rate', 'Health / 4, rounded down', [{ bound: 'min', formula: '1', limit: 1 }], 3],
      ['Size', '1/2', [], 0.5],
      ['Speed', '8', [], 8],
      ['Power', '0', [], 0],
      ['Damage', '0', [], 0],
      ['Insanity', '0', [{ bound: 'max', formula: 'Will', limit: 10 }], 0],
      ['Corruption', '0', [], 0],
    ])
  })

  it('FR-CALC-009: changing an attribute recalculates its dependents (Dwarf and Human, AC-5)', () => {
    expect(values(evaluate(rules, adjust('ancestry:dwarf', 'strength', 'intellect')))).toMatchObject({
      Perception: 12,
      Health: 13,
      'Healing Rate': 3,
    })
    expect(values(evaluate(rules, adjust('ancestry:human', 'strength', 'will')))).toMatchObject({ Health: 9, 'Healing Rate': 2 })
    expect(values(evaluate(rules, adjust('ancestry:dwarf', 'will', 'agility')))).toMatchObject({ Defense: 10, Insanity: 0 })
  })
})

describe('ancestry options and detail with the core pack', () => {
  it('FR-STEP-001, FR-CONT-009, FR-SRC-010: Dwarf and Human appear once each, with the generated mechanics line and provenance', () => {
    const slot = evaluate(rules, character()).slots.find((s) => s.key === 'ancestry')!
    expect(slot.kind === 'choose-entity' && slot.options.map((o) => [o.name, o.provenance])).toEqual([
      ['Human', { book: 'sotdl.core', abbr: 'CORE', page: 11, type: 'core' }],
      ['Dwarf', { book: 'sotdl.core', abbr: 'CORE', page: 17, type: 'core' }],
    ])
    const dwarf = slot.kind === 'choose-entity' ? slot.options[1].mechanics : []
    expect(dwarf).toEqual([
      'Strength 10',
      'Agility 9',
      'Intellect 10',
      'Will 10',
      'Perception = Intellect + 1',
      'Health = Strength + 4',
      'Size 1/2',
      'Speed 8',
      'Darksight',
      'Hated Creature',
      'Robust Constitution',
    ])
    expect(slot.kind === 'choose-entity' && slot.options[0].mechanics).toContain('Size 1/2 or 1')
  })

  it('FR-STEP-002: the detail lists attributes, characteristics, languages, talents, level 4 and pending grants', () => {
    const dwarf = ancestryDetail(rules, 'ancestry:dwarf')
    // FEAT-009 §7: as seis concessões `table`, na ordem do pacote, com etapa Story.
    const story = { kind: 'table', step: 'step:story', stepId: 'step:story', stepName: 'Story' }
    expect(dwarf).toMatchObject({
      name: 'Dwarf',
      page: 17,
      level4: 'Health +6; one spell or Shake it Off',
      grants: [
        { id: 'hated-creature', ...story, table: 'table:dwarf-hatred' },
        { id: 'age', ...story, table: 'table:dwarf-age' },
        { id: 'build', ...story, table: 'table:dwarf-build' },
        { id: 'appearance', ...story, table: 'table:dwarf-appearance' },
        { id: 'background', ...story, table: 'table:dwarf-background' },
        { id: 'personality', ...story, table: 'table:dwarf-personality' },
      ],
    })
    expect(dwarf.attributes.map((a) => a.score)).toEqual([10, 9, 10, 10])
    expect(dwarf.characteristics.map((c) => c.text)).toEqual(['Perception = Intellect + 1', 'Health = Strength + 4', 'Size 1/2', 'Speed 8'])
    expect(dwarf.talents.map((t) => [t.name, t.provenance.page])).toEqual([
      ['Darksight', 17],
      ['Hated Creature', 17],
      ['Robust Constitution', 17],
    ])

    const human = ancestryDetail(rules, 'ancestry:human')
    expect(human.level4).toBe('Health +5; one spell or Determined')
    expect(human.grants.map((g) => [g.id, g.kind, g.stepName])).toEqual([
      ['size', 'choose-value', 'Ancestry'],
      ['attribute-increase', 'attribute-increase', 'Attributes'],
      ['language-or-profession', 'language-or-profession', 'Professions & languages'],
    ])
  })

  it('FR-CONT-006: renaming the entity in a pack keeps the decision, because it is stored by id', () => {
    const renamed = structuredClone(core) as unknown as Book
    const dwarf = renamed.components[0].items.find((item) => item.id === 'ancestry:dwarf') as { name: string }
    dwarf.name = 'Mountain Folk'
    const view = evaluate(resolve([renamed], ['sotdl.core']), character({ ancestry: 'ancestry:dwarf' }))
    expect(view.ancestry).toBe('ancestry:dwarf')
    expect(view.summary.attributes[0].composition[0].origin).toMatchObject({ name: 'Mountain Folk' })
    expect(values(view).Health).toBe(14)
  })
})

describe('Story step with the core pack', () => {
  const TABLES = ['hated-creature', 'age', 'build', 'appearance', 'background', 'personality'].map((grant) => `ancestry=dwarf/${grant}`)
  const chosen = (value: string) => ({ mode: 'chosen' as const, value, book: 'sotdl.core' })
  const dwarf = (decisions: Record<string, ReturnType<typeof chosen>> = {}) => {
    const document = character({ ancestry: 'ancestry:dwarf' })
    Object.assign(document.decisions, decisions)
    return document
  }
  // Uma entrada válida por tabela, na ordem das vagas.
  const allDecided = () =>
    dwarf(Object.fromEntries(TABLES.map((key, i) => [key, chosen(['1-2', '3', '3', '3-4', '2', '3'][i])])))

  it('FR-STEP-012: Dwarf has the six table slots in Story, in pack order, and Human has none', () => {
    const view = evaluate(rules, dwarf())
    const tables = view.slots.filter((slot) => slot.kind === 'table')
    expect(tables.map((slot) => [slot.key, slot.stepId, slot.source, slot.decided])).toEqual(
      TABLES.map((key) => [key, 'step:story', { id: 'ancestry:dwarf', name: 'Dwarf' }, false]),
    )
    expect(tables.map((slot) => slot.kind === 'table' && [slot.table.name, slot.table.regime, slot.table.provenance.page])).toEqual([
      ['Dwarf Hatred', 'choice', 18],
      ['Dwarf Age', 'roll-or-choose', 18],
      ['Dwarf Build', 'roll-or-choose', 18],
      ['Dwarf Appearance', 'roll-or-choose', 18],
      ['Dwarf Background', 'roll-or-choose', 19],
      ['Dwarf Personality', 'roll-or-choose', 19],
    ])
    expect(view.steps.find((step) => step.id === 'step:story')).toMatchObject({ regime: 'roll-or-choose', page: 11 })
    expect(evaluate(rules, character({ ancestry: 'ancestry:human' })).slots.filter((slot) => slot.kind === 'table')).toEqual([])
  })

  it('FR-CALC-010: Dwarf Background 1 gives Corruption 1 with a part whose origin is the table (AC-9)', () => {
    const view = evaluate(rules, dwarf({ 'ancestry=dwarf/background': chosen('1') }))
    const corruption = view.summary.characteristics.find((c) => c.name === 'Corruption')!
    expect(corruption.value).toBe(1)
    expect(corruption.composition).toEqual([
      { stage: 'base', value: 0, formula: '0', origin: { kind: 'default', id: 'characteristic:corruption' } },
      {
        stage: 'sum',
        value: 1,
        origin: {
          kind: 'table',
          key: 'ancestry=dwarf/background',
          stepId: 'step:story',
          table: { id: 'table:dwarf-background', name: 'Dwarf Background' },
          entry: '1',
        },
      },
    ])
    expect(values(evaluate(rules, dwarf({ 'ancestry=dwarf/background': chosen('2') }))).Corruption).toBe(0)
  })

  it('FR-CHAR-005, FR-CHAR-006: Story is open with 6 and done with the six decided (AC-12, engine)', () => {
    const open = evaluate(rules, dwarf())
    expect(open.steps.find((step) => step.id === 'step:story')).toMatchObject({ status: 'open', decided: 0, open: 6, total: 6 })
    expect(open.openDecisions.map((decision) => [decision.key, decision.table?.name])).toEqual(
      TABLES.map((key, i) => [key, ['Dwarf Hatred', 'Dwarf Age', 'Dwarf Build', 'Dwarf Appearance', 'Dwarf Background', 'Dwarf Personality'][i]]),
    )

    const done = evaluate(rules, allDecided())
    expect(done.steps.find((step) => step.id === 'step:story')).toMatchObject({ status: 'done', decided: 6, open: 0, total: 6 })
    expect(done.openDecisions).toEqual([])
  })
})

describe('languages and result grants with the core pack (FEAT-012)', () => {
  const STORY = 'step:story'
  const BACKGROUND = 'ancestry=dwarf/background'
  const LANGUAGE = `${BACKGROUND}=13/language`
  const NAME = `${LANGUAGE}=secret-language/name`
  const KEYS = ['hated-creature', 'age', 'build', 'appearance', 'background', 'personality'].map((grant) => `ancestry=dwarf/${grant}`)
  const ENTRIES = ['1-2', '3', '3', '3-4', '13', '3']
  const DWARF_BACKGROUND = { id: 'table:dwarf-background', name: 'Dwarf Background' }
  const FROM_13 = { table: DWARF_BACKGROUND, entry: '13' }
  const ORIGIN_13 = { kind: 'table', key: BACKGROUND, stepId: STORY, table: DWARF_BACKGROUND, entry: '13', slot: LANGUAGE }
  const DWARF = { kind: 'ancestry', id: 'ancestry:dwarf', name: 'Dwarf' }
  /** O Dwarf com as seis tabelas escolhidas (a Background pela `background`) e as decisões dadas. */
  const story = (background = '13', more: CharacterDocument['decisions'] = {}): CharacterDocument => {
    const document = character({ ancestry: 'ancestry:dwarf' })
    KEYS.forEach((key, i) => {
      document.decisions[key] = { mode: 'chosen', value: key === BACKGROUND ? background : ENTRIES[i], book: 'sotdl.core' }
    })
    Object.assign(document.decisions, more)
    return document
  }
  const language = (id: string) => ({ [LANGUAGE]: { mode: 'chosen' as const, value: `language:${id}` } })
  const slotAt = (view: ReturnType<typeof evaluate>, key: string) => view.slots.find((slot) => slot.key === key)
  const storyOf = (view: ReturnType<typeof evaluate>) => view.steps.find((step) => step.id === STORY)

  it('FR-DEC-010, FR-DEC-011, FR-DEC-013: Background 13 opens the language slot in Story, after the table, with the eight options and "already yours" (AC-3)', () => {
    const view = evaluate(rules, story())
    expect(view.slots.filter((slot) => slot.stepId === STORY).map((slot) => slot.key)).toEqual([...KEYS.slice(0, 5), LANGUAGE, KEYS[5]])
    const slot = slotAt(view, LANGUAGE)
    expect(slot).toMatchObject({
      kind: 'choose-entity',
      of: 'language',
      stepId: STORY,
      source: DWARF_BACKGROUND,
      grant: 'language',
      from: FROM_13,
      decided: false,
    })
    expect(slot?.kind === 'choose-entity' && slot.options.map((option) => [option.name, option.owned ?? false, option.typed ?? false])).toEqual([
      ['Common Tongue', true, false],
      ['Dark Speech', false, false],
      ['Dwarfish', true, false],
      ['Elvish', false, false],
      ['High Archaic', false, false],
      ['Trollish', false, false],
      ['Secret Language', false, true],
      ['Dead Languages', false, true],
    ])
    expect(slot?.kind === 'choose-entity' && slot.options.every((option) => option.provenance.page === 10)).toBe(true)
    expect(storyOf(view)).toMatchObject({ status: 'open', decided: 6, open: 1, total: 7 })
    expect(view.openDecisions).toEqual([
      { key: LANGUAGE, kind: 'choose-entity', stepId: STORY, source: DWARF_BACKGROUND, of: 'language', abilities: ['speak'], from: FROM_13 },
    ])
  })

  it('FR-STEP-015, FR-STEP-020: with Elvish, Story is done and Elvish is gained with speak and the origin of Background 13, after the Dwarf languages (AC-3)', () => {
    const view = evaluate(rules, story('13', language('elvish')))
    expect(storyOf(view)).toMatchObject({ status: 'done', decided: 7, open: 0, total: 7 })
    expect(view.openDecisions).toEqual([])
    expect(view.summary.gained.languages).toEqual([
      { id: 'language:common-tongue', name: 'Common Tongue', abilities: ['speak'], origins: [{ abilities: ['speak'], origin: DWARF }] },
      { id: 'language:dwarfish', name: 'Dwarfish', abilities: ['speak', 'read', 'write'], origins: [{ abilities: ['speak', 'read', 'write'], origin: DWARF }] },
      { id: 'language:elvish', name: 'Elvish', abilities: ['speak'], origins: [{ abilities: ['speak'], origin: ORIGIN_13 }] },
    ])
  })

  it('FR-DEC-009, FR-STEP-020: Secret Language opens the name slot, open until named; named, it is gained with that name and typed (AC-4)', () => {
    const open = evaluate(rules, story('13', language('secret-language')))
    expect(slotAt(open, NAME)).toMatchObject({
      kind: 'name',
      grant: 'name',
      stepId: STORY,
      source: { id: 'language:secret-language', name: 'Secret Language' },
      entity: { id: 'language:secret-language', name: 'Secret Language' },
      from: FROM_13,
      decided: false,
    })
    expect(open.openDecisions).toEqual([
      {
        key: NAME,
        kind: 'name',
        stepId: STORY,
        source: { id: 'language:secret-language', name: 'Secret Language' },
        of: 'language',
        entity: { id: 'language:secret-language', name: 'Secret Language' },
        from: FROM_13,
      },
    ])
    expect(storyOf(open)).toMatchObject({ decided: 7, open: 1, total: 8 })
    expect(open.summary.gained.languages.map((gained) => gained.id)).toEqual(['language:common-tongue', 'language:dwarfish'])

    const named = evaluate(rules, story('13', { ...language('secret-language'), [NAME]: { mode: 'written', text: "Thieves' Hand" } }))
    expect(slotAt(named, NAME)).toMatchObject({ decided: true, value: "Thieves' Hand" })
    expect(storyOf(named)).toMatchObject({ status: 'done', decided: 8, open: 0, total: 8 })
    expect(named.summary.gained.languages[2]).toEqual({
      id: 'language:secret-language',
      name: "Thieves' Hand",
      typed: true,
      abilities: ['speak'],
      origins: [{ abilities: ['speak'], origin: ORIGIN_13 }],
    })
    // Trocar o idioma faz a vaga do nome deixar de ser gerada; o nome fica suspenso (D40).
    const switched = evaluate(rules, story('13', { ...language('elvish'), [NAME]: { mode: 'written', text: "Thieves' Hand" } }))
    expect(slotAt(switched, NAME)).toBeUndefined()
    expect(switched.setAside).toEqual([expect.objectContaining({ key: NAME, reason: 'not-generated', parent: LANGUAGE })])
  })

  it('FR-STEP-015, FR-CONT-008: Background 12 gains Artisan from Common Professions 3, with only the optional name slot; the entry views carry the grants; a written Background grants nothing (AC-5)', () => {
    const view = evaluate(rules, story('12'))
    expect(view.summary.gained.professions).toEqual([
      {
        table: { id: 'table:common-professions', name: 'Common Professions' },
        entry: '3',
        name: 'Artisan',
        origin: { kind: 'table', key: BACKGROUND, stepId: STORY, table: DWARF_BACKGROUND, entry: '12' },
      },
    ])
    const without = evaluate(rules, story('2')).slots.map((slot) => slot.key)
    const after = without.indexOf(BACKGROUND) + 1
    expect(view.slots.map((slot) => slot.key)).toEqual([...without.slice(0, after), `${BACKGROUND}=12/profession`, ...without.slice(after)])
    const background = slotAt(view, BACKGROUND)
    const entries = background?.kind === 'table' ? background.table.entries : []
    expect(entries.find((entry) => entry.key === '12')?.grants).toEqual([
      { id: 'profession', kind: 'profession', table: { id: 'table:common-professions', name: 'Common Professions' }, entry: '3', name: 'Artisan' },
    ])
    expect(entries.find((entry) => entry.key === '13')?.grants).toEqual([{ id: 'language', kind: 'language', slot: LANGUAGE, abilities: ['speak'] }])
    expect(entries.filter((entry) => entry.grants.length > 0).map((entry) => entry.key)).toEqual(['12', '13'])

    const written = story('2', { [BACKGROUND]: { mode: 'written', text: 'Kept the forge of a dead uncle.', book: 'sotdl.core' } })
    const writtenView = evaluate(rules, written)
    expect(writtenView.summary.gained.professions).toEqual([])
    expect(writtenView.slots.filter((slot) => slot.kind === 'choose-entity' && slot.of === 'language')).toEqual([])
    expect(evaluate(rules, story('2')).summary.gained.professions).toEqual([])
  })

  it('FR-CHG-012, FR-CHG-019: a language id the current rules lack does not count, the slot reopens and the choice is set aside as invalid; "already yours" does not change validity (AC-6)', () => {
    const gone = evaluate(rules, story('13', language('old-tongue')))
    expect(slotAt(gone, LANGUAGE)).toMatchObject({ decided: false })
    expect(gone.openDecisions.map((decision) => decision.key)).toEqual([LANGUAGE])
    expect(gone.setAside).toEqual([expect.objectContaining({ key: LANGUAGE, index: 0, reason: 'invalid', parent: BACKGROUND })])

    const owned = evaluate(rules, story('13', language('common-tongue')))
    const slot = slotAt(owned, LANGUAGE)
    expect(slot).toMatchObject({ decided: true, value: 'language:common-tongue' })
    expect(slot?.kind === 'choose-entity' && slot.options.find((option) => option.id === 'language:common-tongue')?.owned).toBe(true)
    expect(owned.setAside).toEqual([])
    expect(owned.summary.gained.languages[0]).toEqual({
      id: 'language:common-tongue',
      name: 'Common Tongue',
      abilities: ['speak'],
      origins: [
        { abilities: ['speak'], origin: DWARF },
        { abilities: ['speak'], origin: ORIGIN_13 },
      ],
    })
  })
})

// FEAT-032: as vagas de profissão com o pacote real. Até a T9, a etapa ganha as vagas pelo ajudante de teste.
describe('profession slots with the core pack (FEAT-032)', () => {
  const CORE = 'sotdl.core'
  const STEP = 'step:professions-languages'
  const withSlots = resolve([withProfessionSlots(core) as unknown as Book], [CORE])
  const P1 = 'profession-1'
  const P2 = 'profession-2'
  const BACKGROUND = 'ancestry=dwarf/background'
  const STORY = ['hated-creature', 'age', 'build', 'appearance', 'background', 'personality'].map((grant) => `ancestry=dwarf/${grant}`)
  const ref = (slug: string, name: string) => ({ id: `table:${slug}`, name })
  const TYPES = ref('profession-types', 'Profession Types')
  const COMMON = ref('common-professions', 'Common Professions')
  const CRIMINAL = ref('criminal-professions', 'Criminal Professions')
  const DWARF_BACKGROUND = ref('dwarf-background', 'Dwarf Background')

  type Decisions = CharacterDocument['decisions']
  const entry = (value: string) => ({ mode: 'chosen' as const, value, book: CORE })
  const traded = (trade: string) => ({ mode: 'chosen' as const, value: { trade } })
  const picked = (id: string) => ({ mode: 'chosen' as const, value: `language:${id}` })
  const named = (text: string) => ({ mode: 'written' as const, text })
  const person = (ancestry: string | null, decisions: Decisions = {}): CharacterDocument => {
    const document = character(ancestry === null ? {} : { ancestry: `ancestry:${ancestry}` })
    Object.assign(document.decisions, decisions)
    return document
  }
  /** O Dwarf com as seis tabelas da Story escolhidas, a Background pela `background`. */
  const dwarf = (background: string, decisions: Decisions = {}) =>
    person('dwarf', { ...Object.fromEntries(STORY.map((key, i) => [key, entry(key === BACKGROUND ? background : ['1-2', '3', '3', '3-4', '', '3'][i])])), ...decisions })
  const see = (document: CharacterDocument, pack = withSlots) => evaluate(pack, document)
  type View = ReturnType<typeof evaluate>
  const slotAt = (view: View, key: string) => view.slots.find((slot) => slot.key === key)
  const stepAt = (view: View, id: string) => view.steps.find((step) => step.id === id)!
  const openKeys = (view: View) => view.openDecisions.map((decision) => decision.key)

  it('FR-STEP-016, FR-FLOW-010: with Dwarf and with Human, the step has the two root slots, with label, no source and roll, choose and trade; two are open (AC-3)', () => {
    for (const ancestry of ['dwarf', 'human']) {
      const view = see(person(ancestry))
      const roots = view.slots.filter((slot) => slot.stepId === STEP && slot.source === null)
      expect(roots.map((slot) => [slot.key, slot.kind, slot.label, slot.decided])).toEqual([
        [P1, 'table', 'Profession 1', false],
        [P2, 'table', 'Profession 2', false],
      ])
      for (const root of roots) {
        if (root.kind !== 'table') throw new Error('not a table slot')
        expect(root).toMatchObject({ grant: root.key, table: { ...TYPES, regime: 'choice', modes: ['roll', 'choose', 'trade'], provenance: { page: 23 } } })
        expect(root.table.trade).toEqual([
          { id: 'speak', abilities: ['speak'], slot: `${root.key}=speak/language` },
          { id: 'read', abilities: ['read'], slot: `${root.key}=read/language` },
        ])
        expect(root.table.names).toBeUndefined()
      }
      // As raízes não têm origem noutra etapa; no Human, a vaga dele (FEAT-016) conta junto e abre a etapa.
      const human = ancestry === 'human'
      expect(stepAt(view, STEP)).toMatchObject({ regime: 'choice', status: human ? 'open' : 'not-started', decided: 0, open: human ? 3 : 2, total: human ? 3 : 2 })
      expect(view.openDecisions.filter((decision) => decision.kind === 'table' && decision.stepId === STEP)).toEqual([
        { key: P1, kind: 'table', stepId: STEP, source: null, label: 'Profession 1', table: TYPES },
        { key: P2, kind: 'table', stepId: STEP, source: null, label: 'Profession 2', table: TYPES },
      ])
    }
  })

  it('FR-FLOW-004, FR-CHAR-006: with no ancestry the step is locked and Ancestry is the only open decision; a recorded profession is not set aside, and its open name is not counted either (AC-3)', () => {
    const empty = see(person(null))
    expect(stepAt(empty, STEP).status).toBe('locked')
    expect(openKeys(empty)).toEqual(['ancestry'])

    const recorded = see(person(null, { [P1]: entry('3'), [`${P1}=3/profession`]: entry('7') }))
    expect(openKeys(recorded)).toEqual(['ancestry'])
    expect(slotAt(recorded, `${P1}=3/profession`)).toMatchObject({ decided: true, value: '7' })
    expect(recorded.setAside).toEqual([])
  })

  it('FR-DEC-006, FR-DEC-011: type 3 decides the root and opens the Criminal Professions as its child, with the linked table also in the entry of the root (AC-4)', () => {
    const CHILD = `${P1}=3/profession`
    const view = see(person('dwarf', { [P1]: entry('3') }))
    expect(slotAt(view, P1)).toMatchObject({ decided: true, value: '3', result: { mode: 'chosen', entry: '3' } })
    const child = slotAt(view, CHILD)
    expect(child).toMatchObject({
      kind: 'table',
      stepId: STEP,
      source: TYPES,
      label: 'Profession 1',
      grant: 'profession',
      decided: false,
      table: { ...CRIMINAL, names: true, field: 'professions', modes: ['roll', 'choose'], dice: { count: 1, sides: 20 } },
    })
    expect(child?.kind === 'table' && child.table.trade).toBeUndefined()
    expect(stepAt(view, STEP)).toMatchObject({ status: 'open', decided: 1, open: 2, total: 3 })
    expect(view.openDecisions.filter((decision) => decision.stepId === STEP)).toEqual([
      { key: CHILD, kind: 'table', stepId: STEP, source: TYPES, label: 'Profession 1', table: CRIMINAL },
      { key: P2, kind: 'table', stepId: STEP, source: null, label: 'Profession 2', table: TYPES },
    ])
    // As seis tabelas ligadas vêm inteiras na raiz, com as chaves sob a vaga de cada uma, antes de o tipo ser decidido.
    const root = slotAt(see(person('dwarf')), P1)
    const links = root?.kind === 'table' ? root.table.entries.map(({ key, grants }) => [key, grants.find((grant) => grant.kind === 'table')] as const) : []
    expect(links.map(([key, link]) => link?.kind === 'table' && [key, link.slot, link.table.name, link.table.entries.length])).toEqual([
      ['1', `${P1}=1/profession`, 'Academic Professions', 20],
      ['2', `${P1}=2/profession`, 'Common Professions', 20],
      ['3', CHILD, 'Criminal Professions', 20],
      ['4', `${P1}=4/profession`, 'Martial Professions', 14],
      ['5', `${P1}=5/profession`, 'Religious Professions', 11],
      ['6', `${P1}=6/profession`, 'Wilderness Professions', 17],
    ])
    const religious = links[4][1]
    const devout = religious?.kind === 'table' ? religious.table.entries[0] : undefined
    expect(devout?.grants).toEqual([{ id: 'language', kind: 'language', slot: `${P1}=5/profession=1-2/language`, abilities: ['read', 'write'] }])
  })

  it('FR-DEC-009, FR-DEC-011, FR-STEP-016: entry 7 opens the required name; named, the profession is gained with its origin; without a name it is not, and the slot counts as open (AC-4)', () => {
    const CHILD = `${P1}=3/profession`
    const NAME = `${CHILD}=7/name`
    const decided = { [P1]: entry('3'), [CHILD]: entry('7') }
    const open = see(person('dwarf', decided))
    const from = { table: CRIMINAL, entry: '7' }
    expect(slotAt(open, NAME)).toEqual({
      key: NAME,
      stepId: STEP,
      source: CRIMINAL,
      label: 'Profession 1',
      decided: false,
      kind: 'name',
      of: 'profession',
      grant: 'name',
      entity: CRIMINAL,
      from,
    })
    expect(stepAt(open, STEP)).toMatchObject({ status: 'open', decided: 2, open: 2, total: 4 })
    expect(open.openDecisions.filter((decision) => decision.kind === 'name')).toEqual([
      { key: NAME, kind: 'name', stepId: STEP, source: CRIMINAL, label: 'Profession 1', of: 'profession', entity: CRIMINAL, from },
    ])
    expect(open.summary.gained.professions).toEqual([])

    const origin = { kind: 'table', key: CHILD, stepId: STEP, table: CRIMINAL, entry: '7' }
    const view = see(person('dwarf', { ...decided, [NAME]: named('Bell-counter') }))
    expect(slotAt(view, NAME)).toMatchObject({ decided: true, value: 'Bell-counter' })
    expect(openKeys(view)).not.toContain(NAME)
    expect(view.summary.gained.professions).toEqual([{ table: CRIMINAL, entry: '7', name: 'Bell-counter', origin }])
    // A marca do mestre sai na vaga e na profissão (D2).
    const approved = see(person('dwarf', { ...decided, [NAME]: { ...named('Fog-seller'), approved: true } }))
    expect(slotAt(approved, NAME)).toMatchObject({ value: 'Fog-seller', approved: true })
    expect(approved.summary.gained.professions).toEqual([{ table: CRIMINAL, entry: '7', name: 'Fog-seller', approved: true, origin }])
  })

  it('FR-STEP-016: two equal professions are two lines, in slot order, after the one of the Story (AC-4; §3.2)', () => {
    const same = (root: string) => ({ [root]: entry('3'), [`${root}=3/profession`]: entry('7'), [`${root}=3/profession=7/name`]: named('Bell-counter') })
    const view = see(dwarf('12', { ...same(P2), ...same(P1) }))
    expect(view.summary.gained.professions.map(({ name, origin }) => [name, origin.key])).toEqual([
      ['Artisan', BACKGROUND],
      ['Bell-counter', `${P1}=3/profession`],
      ['Bell-counter', `${P2}=3/profession`],
    ])
  })

  it('FR-STEP-019, FR-DEC-010: Background 12, with the real pack alone, opens the optional name with Artisan printed; nothing counts as open, and a typed name takes its place (AC-5; D3)', () => {
    const NAME = `${BACKGROUND}=12/profession`
    const from = { table: DWARF_BACKGROUND, entry: '12' }
    const origin = { kind: 'table', key: BACKGROUND, stepId: 'step:story', table: DWARF_BACKGROUND, entry: '12' }
    const view = see(dwarf('12'), rules)
    expect(slotAt(view, NAME)).toEqual({
      key: NAME,
      stepId: 'step:story',
      source: DWARF_BACKGROUND,
      decided: false,
      kind: 'name',
      of: 'profession',
      grant: 'profession',
      entity: COMMON,
      from,
      optional: true,
      printed: 'Artisan',
    })
    expect(stepAt(view, 'step:story')).toMatchObject({ status: 'done', decided: 6, open: 0, total: 6 })
    expect(view.openDecisions).toEqual([])
    expect(view.summary.gained.professions).toEqual([{ table: COMMON, entry: '3', name: 'Artisan', origin }])

    const renamed = see(dwarf('12', { [NAME]: named('Lamp-mender') }), rules)
    expect(stepAt(renamed, 'step:story')).toMatchObject({ status: 'done', decided: 6, open: 0, total: 6 })
    expect(renamed.summary.gained.professions).toEqual([{ table: COMMON, entry: '3', name: 'Lamp-mender', printed: 'Artisan', origin }])
  })

  it('FR-STEP-019, FR-DEC-010: Common Professions 3 opens the same optional name in the step of the professions (AC-5; D3)', () => {
    const CHILD = `${P1}=2/profession`
    const NAME = `${CHILD}=3/name`
    const decided = { [P1]: entry('2'), [CHILD]: entry('3') }
    const view = see(person('dwarf', decided))
    expect(slotAt(view, NAME)).toMatchObject({ of: 'profession', optional: true, printed: 'Artisan', label: 'Profession 1', entity: COMMON, from: { table: COMMON, entry: '3' } })
    expect(stepAt(view, STEP)).toMatchObject({ decided: 2, open: 1, total: 3 })
    const origin = { kind: 'table', key: CHILD, stepId: STEP, table: COMMON, entry: '3' }
    expect(view.summary.gained.professions).toEqual([{ table: COMMON, entry: '3', name: 'Artisan', origin }])
    const renamed = see(person('dwarf', { ...decided, [NAME]: named('Lamp-mender') }))
    expect(renamed.summary.gained.professions).toEqual([{ table: COMMON, entry: '3', name: 'Lamp-mender', printed: 'Artisan', origin }])
  })

  const LANGUAGE_SLOT = { kind: 'choose-entity', of: 'language', stepId: STEP, source: TYPES, label: 'Profession 1', grant: 'language' }

  it('FR-STEP-017, FR-DEC-009: the trade to speak opens the language slot; Elvish is gained with speak only, from the trade; Secret Language opens its name (AC-6)', () => {
    const SPEAK = `${P1}=speak/language`
    const open = see(person('dwarf', { [P1]: traded('speak') }))
    expect(slotAt(open, P1)).toMatchObject({ decided: true, result: { mode: 'traded', trade: 'speak' } })
    expect(slotAt(open, P1)?.value).toBeUndefined()
    const slot = slotAt(open, SPEAK)
    expect(slot).toMatchObject({ ...LANGUAGE_SLOT, abilities: ['speak'], decided: false })
    expect(slot?.kind === 'choose-entity' && [slot.from, slot.optional, slot.options.length]).toEqual([undefined, undefined, 8])
    expect(open.openDecisions.find((decision) => decision.key === SPEAK)).toEqual({
      key: SPEAK,
      kind: 'choose-entity',
      stepId: STEP,
      source: TYPES,
      label: 'Profession 1',
      of: 'language',
      abilities: ['speak'],
    })
    expect(open.slots.filter((candidate) => candidate.key.startsWith(`${P1}=`)).map((candidate) => candidate.key)).toEqual([SPEAK])

    const origin = { kind: 'trade', key: P1, stepId: STEP, label: 'Profession 1', slot: SPEAK }
    const elvish = see(person('dwarf', { [P1]: traded('speak'), [SPEAK]: picked('elvish') }))
    expect(elvish.summary.gained.languages[2]).toEqual({ id: 'language:elvish', name: 'Elvish', abilities: ['speak'], origins: [{ abilities: ['speak'], origin }] })
    expect(elvish.summary.gained.professions).toEqual([])

    const NAME = `${SPEAK}=secret-language/name`
    const secret = see(person('dwarf', { [P1]: traded('speak'), [SPEAK]: picked('secret-language') }))
    expect(slotAt(secret, NAME)).toMatchObject({ kind: 'name', of: 'language', label: 'Profession 1', entity: { id: 'language:secret-language' }, decided: false })
    expect(openKeys(secret)).toContain(NAME)
    const spoken = see(person('dwarf', { [P1]: traded('speak'), [SPEAK]: picked('secret-language'), [NAME]: named("Thieves' Hand") }))
    expect(spoken.summary.gained.languages[2]).toEqual({
      id: 'language:secret-language',
      name: "Thieves' Hand",
      typed: true,
      abilities: ['speak'],
      origins: [{ abilities: ['speak'], origin }],
    })
  })

  it('FR-STEP-017: the trade to read gives only read; neither trade gives writing, and an unknown trade is not valid (AC-6)', () => {
    const READ = `${P1}=read/language`
    const view = see(person('dwarf', { [P1]: traded('read'), [READ]: picked('common-tongue') }))
    expect(slotAt(view, READ)).toMatchObject({ ...LANGUAGE_SLOT, abilities: ['read'], decided: true })
    const common = view.summary.gained.languages.find((language) => language.id === 'language:common-tongue')
    expect(common?.abilities).toEqual(['speak', 'read'])
    expect(common?.origins[1]).toEqual({ abilities: ['read'], origin: { kind: 'trade', key: P1, stepId: STEP, label: 'Profession 1', slot: READ } })

    const unknown = see(person('dwarf', { [P1]: traded('sing') }))
    expect(slotAt(unknown, P1)).toMatchObject({ decided: false })
    expect(unknown.setAside).toEqual([expect.objectContaining({ key: P1, reason: 'invalid' })])
    // Só a vaga com `trade` aceita a troca: nem a tabela do tipo nem uma da Story.
    const elsewhere = see(dwarf('2', { [P1]: entry('3'), [`${P1}=3/profession`]: traded('speak'), [BACKGROUND]: traded('speak') }))
    expect([slotAt(elsewhere, `${P1}=3/profession`)?.decided, slotAt(elsewhere, BACKGROUND)?.decided]).toEqual([false, false])
  })

  // T4: a leitura, "already yours" por habilidade e a vaga sem opção.
  const CHILD = (root: string, type: number) => `${root}=${type}/profession`
  /** Uma profissão inteira: o tipo, a entrada e, se a tabela não traz o nome, o digitado. */
  const profession = (root: string, type: number, entryKey: string, name?: string): Decisions => ({
    [root]: entry(String(type)),
    [CHILD(root, type)]: entry(entryKey),
    ...(name !== undefined && { [`${CHILD(root, type)}=${entryKey}/name`]: named(name) }),
  })
  const ACADEMIC = (root: string) => `${root}=1/language`
  const languageAt = (view: View, key: string) => {
    const slot = slotAt(view, key)
    if (slot?.kind !== 'choose-entity') throw new Error(`no language slot at ${key}`)
    return slot
  }
  const optionsAt = (view: View, key: string) => languageAt(view, key).options
  const ownedAt = (view: View, key: string) => optionsAt(view, key).flatMap((option) => (option.owned ? [option.name] : []))
  const freeAt = (view: View, key: string) => optionsAt(view, key).flatMap((option) => (option.owned || option.ineligible ? [] : [option.name]))
  const languageLine = (view: View, name: string) => view.summary.gained.languages.find((language) => language.name === name)
  const SPEAK_13 = `${BACKGROUND}=13/language`
  const SECRET_13 = `${SPEAK_13}=secret-language/name`

  it('FR-DEC-010, FR-DEC-011: Academic and Religious 1–2, 3–4, 9–10 and 11–12 open read and write, which counts; Artist opens it as optional, which does not (AC-7; D4 of FEAT-012)', () => {
    const readAndWrite = { kind: 'choose-entity', of: 'language', stepId: STEP, label: 'Profession 1', grant: 'language', abilities: ['read', 'write'], decided: false }
    const academic = see(person('dwarf', profession(P1, 1, '8', 'Bell-counter')))
    expect(slotAt(academic, ACADEMIC(P1))).toMatchObject({ ...readAndWrite, source: TYPES, from: { table: TYPES, entry: '1' } })
    expect(openKeys(academic)).toContain(ACADEMIC(P1))
    expect(stepAt(academic, STEP)).toMatchObject({ decided: 3, open: 2, total: 5 })

    const literate = ['1-2', '3-4', '9-10', '11-12']
    for (const key of ['1-2', '3-4', '5', '6', '7-8', '9-10', '11-12', '13', '14-16', '17-18', '19-20']) {
      const view = see(person('dwarf', profession(P1, 5, key, 'Bell-counter')))
      const slot = `${CHILD(P1, 5)}=${key}/language`
      expect([key, openKeys(view).includes(slot)]).toEqual([key, literate.includes(key)])
      if (literate.includes(key)) expect(slotAt(view, slot)).toMatchObject({ ...readAndWrite, source: { id: 'table:religious-professions' } })
      else expect(slotAt(view, slot)).toBeUndefined()
    }

    const artist = see(person('dwarf', profession(P1, 2, '4', 'Fog-seller')))
    const ARTIST = `${CHILD(P1, 2)}=4/language`
    expect(slotAt(artist, ARTIST)).toMatchObject({ ...readAndWrite, optional: true, source: COMMON })
    expect(openKeys(artist)).not.toContain(ARTIST)
    expect(stepAt(artist, STEP)).toMatchObject({ decided: 3, open: 1, total: 4 })
  })

  it('FR-DEC-010, FR-DEC-013: the reading offers the spoken languages, the others as not spoken, and a spoken Secret Language by its name, only once named (AC-7)', () => {
    const decisions = { ...profession(P1, 1, '8', 'Bell-counter'), [SPEAK_13]: picked('secret-language') }
    const unnamed = see(dwarf('13', decisions))
    const rows = (view: View) => optionsAt(view, ACADEMIC(P1)).map((option) => [option.name, option.owned ?? false, option.ineligible ?? false])
    const untyped = [
      ['Common Tongue', false, false],
      ['Dark Speech', false, 'not-spoken'],
      ['Dwarfish', true, false],
      ['Elvish', false, 'not-spoken'],
      ['High Archaic', false, 'not-spoken'],
      ['Trollish', false, 'not-spoken'],
    ]
    expect(rows(unnamed)).toEqual(untyped)

    const view = see(dwarf('13', { ...decisions, [SECRET_13]: named("Thieves' Hand") }))
    expect(rows(view)).toEqual([...untyped, ["Thieves' Hand", false, false]])
    expect(optionsAt(view, ACADEMIC(P1)).at(-1)).toMatchObject({
      id: 'language:secret-language',
      typed: true,
      named: { language: 'language:secret-language', name: "Thieves' Hand" },
      provenance: { page: 10 },
    })
    // Lido, é uma linha só com o falado, sem abrir outra vaga de nome.
    const read = see(dwarf('13', {
      ...decisions,
      [SECRET_13]: named("Thieves' Hand"),
      [ACADEMIC(P1)]: { mode: 'chosen', value: { language: 'language:secret-language', name: "Thieves' Hand" } },
    }))
    expect(slotAt(read, ACADEMIC(P1))).toMatchObject({ decided: true, value: 'language:secret-language', named: "Thieves' Hand" })
    expect(read.slots.some((slot) => slot.key.startsWith(`${ACADEMIC(P1)}=`))).toBe(false)
    expect(languageLine(read, "Thieves' Hand")).toMatchObject({ typed: true, abilities: ['speak', 'read', 'write'], origins: [{ abilities: ['speak'] }, { abilities: ['read', 'write'] }] })
  })

  it('FR-STEP-020: with Common Tongue read and written by the Academic, the list shows it with the three abilities and the two origins (AC-7)', () => {
    const view = see(person('dwarf', { ...profession(P1, 1, '8', 'Bell-counter'), [ACADEMIC(P1)]: picked('common-tongue') }))
    expect(languageLine(view, 'Common Tongue')).toEqual({
      id: 'language:common-tongue',
      name: 'Common Tongue',
      abilities: ['speak', 'read', 'write'],
      origins: [
        { abilities: ['speak'], origin: { kind: 'ancestry', id: 'ancestry:dwarf', name: 'Dwarf' } },
        { abilities: ['read', 'write'], origin: { kind: 'table', key: P1, stepId: STEP, table: TYPES, entry: '1', slot: ACADEMIC(P1) } },
      ],
    })
  })

  it('FR-DEC-013: "already yours" goes by ability: to speak marks Common Tongue and Dwarfish; to read, and to read and write, only Dwarfish; the slot itself does not count (AC-8)', () => {
    const SPEAK = `${P1}=speak/language`
    const READ = `${P1}=read/language`
    expect(ownedAt(see(person('dwarf', { [P1]: traded('speak') })), SPEAK)).toEqual(['Common Tongue', 'Dwarfish'])
    expect(ownedAt(see(person('dwarf', { [P1]: traded('read') })), READ)).toEqual(['Dwarfish'])
    expect(ownedAt(see(person('dwarf', { [P1]: entry('1') })), ACADEMIC(P1))).toEqual(['Dwarfish'])

    // Common Tongue só lido pela troca: noutra vaga, ler o marca, e ler e escrever, não.
    const reading = { [P1]: traded('read'), [READ]: picked('common-tongue') }
    const both = see(person('dwarf', { ...reading, [P2]: traded('read') }))
    expect(ownedAt(both, `${P2}=read/language`)).toEqual(['Common Tongue', 'Dwarfish'])
    expect(ownedAt(both, READ)).toEqual(['Dwarfish'])
    expect(ownedAt(see(person('dwarf', { ...reading, [P2]: entry('1') })), ACADEMIC(P2))).toEqual(['Dwarfish'])
  })

  it('FR-DEC-013: a spoken Secret Language is never "already yours" to speak, and is one language to read (AC-8; D14)', () => {
    const spoken = { [SPEAK_13]: picked('secret-language'), [SECRET_13]: named("Thieves' Hand") }
    const speak = see(dwarf('13', { ...spoken, [P1]: traded('speak') }))
    expect(optionsAt(speak, `${P1}=speak/language`).find((option) => option.name === 'Secret Language')).not.toHaveProperty('owned')
    const read = { mode: 'chosen' as const, value: { language: 'language:secret-language', name: "Thieves' Hand" } }
    const view = see(dwarf('13', { ...spoken, [P1]: traded('read'), [`${P1}=read/language`]: read, [P2]: traded('read') }))
    expect(ownedAt(view, `${P2}=read/language`)).toEqual(['Dwarfish', "Thieves' Hand"])
  })

  /** As duas profissões no tipo 1, nomeadas, com Common Tongue lido e escrito pela primeira. */
  const bothAcademic = { ...profession(P1, 1, '8', 'Bell-counter'), ...profession(P2, 1, '9', 'Fog-seller'), [ACADEMIC(P1)]: picked('common-tongue') }

  it('FR-DEC-011: with no option left, the language slot is unavailable and nothing is open; the trade with no option is marked too (AC-9; D6)', () => {
    const view = see(dwarf('2', bothAcademic))
    expect(languageAt(view, ACADEMIC(P2))).toMatchObject({ decided: false, unavailable: true })
    expect(freeAt(view, ACADEMIC(P2))).toEqual([])
    expect(view.openDecisions).toEqual([])
    expect(stepAt(view, STEP)).toMatchObject({ status: 'done', decided: 7, open: 0, total: 7 })
    expect(view.steps.find((step) => step.id === 'step:story')).toMatchObject({ status: 'done' })
    expect(countsAsOpen(languageAt(view, ACADEMIC(P2)))).toBe(false)

    const trades = (key: string) => {
      const slot = slotAt(view, key)
      return slot?.kind === 'table' ? slot.table.trade?.map((trade) => [trade.id, trade.unavailable ?? false]) : undefined
    }
    // Trocar a segunda por ler não teria o que ler; trocar a primeira devolve o Common Tongue que ela mesma dá.
    expect(trades(P2)).toEqual([['speak', false], ['read', true]])
    expect(trades(P1)).toEqual([['speak', false], ['read', false]])
  })

  it('FR-CHG-002, FR-CHG-012: Background 2 → 13 with Elvish brings the second slot back to the open decisions, with nothing reopened and no dialog (AC-9)', () => {
    const before = dwarf('2', bothAcademic)
    const after = dwarf('13', { ...bothAcademic, [SPEAK_13]: picked('elvish') })
    const result = impact(withSlots, before, after, BACKGROUND)
    expect(openKeys(result.before)).toEqual([])
    expect(openKeys(result.after)).toEqual([ACADEMIC(P2)])
    expect(result.reopened).toEqual([])
    expect(result.needsDialog).toBe(false)
    expect(freeAt(result.after, ACADEMIC(P2))).toEqual(['Elvish'])
  })

  it('FR-CHG-012: a decided reading whose language leaves the pack is still reopened; a decision in a slot with every option owned stays valid (AC-9)', () => {
    const pack = withProfessionSlots(core)
    const items = pack.components[0].items as { id: string }[]
    items.splice(items.findIndex((item) => item.id === 'language:trollish'), 1)
    const without = resolve([pack as unknown as Book], [CORE])
    const document = dwarf('2', { ...profession(P1, 1, '8', 'Bell-counter'), [ACADEMIC(P1)]: picked('trollish') })
    const result = impact(withSlots, document, document, null, without)
    expect(result.reopened).toEqual([ACADEMIC(P1)])
    expect(openKeys(result.after)).toContain(ACADEMIC(P1))

    const twice = see(dwarf('2', { ...bothAcademic, [ACADEMIC(P2)]: picked('common-tongue') }))
    expect(freeAt(twice, ACADEMIC(P2))).toEqual([])
    expect(languageAt(twice, ACADEMIC(P2))).toMatchObject({ decided: true, value: 'language:common-tongue' })
    expect(languageAt(twice, ACADEMIC(P2)).unavailable).toBeUndefined()
    expect(twice.setAside).toEqual([])
  })

  it('FR-CHG-002: the reading stays valid when the spoken language goes: Elvish stays read and written, marked as not spoken (AC-10; D5)', () => {
    const reading = { ...profession(P1, 1, '8', 'Bell-counter'), [ACADEMIC(P1)]: picked('elvish') }
    const spoken = { ...reading, [SPEAK_13]: picked('elvish') }
    expect(freeAt(see(dwarf('13', spoken)), ACADEMIC(P1))).toContain('Elvish')

    const view = see(dwarf('2', spoken))
    expect(slotAt(view, ACADEMIC(P1))).toMatchObject({ decided: true, value: 'language:elvish' })
    expect(view.setAside.map((item) => item.key)).toEqual([SPEAK_13])
    expect(languageLine(view, 'Elvish')?.abilities).toEqual(['read', 'write'])
    expect(optionsAt(view, ACADEMIC(P1)).find((option) => option.name === 'Elvish')).toMatchObject({ ineligible: 'not-spoken' })
  })

  it('FR-CHG-002: the same with a Secret Language, kept at the end of the options by the recorded name (AC-10; D5)', () => {
    const decisions = {
      ...profession(P1, 1, '8', 'Bell-counter'),
      [SPEAK_13]: picked('secret-language'),
      [SECRET_13]: named("Thieves' Hand"),
      [ACADEMIC(P1)]: { mode: 'chosen' as const, value: { language: 'language:secret-language', name: "Thieves' Hand" } },
    }
    const view = see(dwarf('2', decisions))
    expect(languageAt(view, ACADEMIC(P1))).toMatchObject({ decided: true, value: 'language:secret-language', named: "Thieves' Hand" })
    expect(view.setAside.map((item) => item.key)).toEqual([SPEAK_13, SECRET_13])
    expect(languageLine(view, "Thieves' Hand")).toMatchObject({ typed: true, abilities: ['read', 'write'] })
    const named13 = { name: "Thieves' Hand", typed: true, named: { language: 'language:secret-language', name: "Thieves' Hand" } }
    expect(optionsAt(view, ACADEMIC(P1))).toHaveLength(7)
    expect(optionsAt(view, ACADEMIC(P1)).at(-1)).toMatchObject({ ...named13, ineligible: 'not-spoken' })
    // Falado, é a opção de sempre, uma vez só.
    const kept = optionsAt(see(dwarf('13', decisions)), ACADEMIC(P1))
    expect(kept).toHaveLength(7)
    expect(kept.at(-1)).toMatchObject(named13)
    expect(kept.at(-1)?.ineligible).toBeUndefined()
  })

  /** As entradas "already yours" das tabelas ligadas de uma raiz: "Criminal Professions 7". */
  const ownedLinks = (view: View, root: string) => {
    const slot = slotAt(view, root)
    if (slot?.kind !== 'table') throw new Error(`no table slot at ${root}`)
    return slot.table.entries.flatMap((type) => [
      ...(type.owned ? [`type ${type.key}`] : []),
      ...type.grants.flatMap((grant) => (grant.kind === 'table' ? grant.table.entries.flatMap((item) => (item.owned ? [`${grant.table.name} ${item.key}`] : [])) : [])),
    ])
  }

  it('FR-DEC-013: Criminal 7 on Profession 1 is "already yours" on Profession 2 only, in the linked table and in the slot of the type; the types never are (AC-11)', () => {
    const view = see(person('dwarf', { ...profession(P1, 3, '7'), [P2]: entry('3') }))
    expect(ownedLinks(view, P2)).toEqual(['Criminal Professions 7'])
    expect(ownedLinks(view, P1)).toEqual([])
    const owned = (key: string) => {
      const slot = slotAt(view, key)
      return slot?.kind === 'table' ? slot.table.entries.flatMap((item) => (item.owned ? [item.key] : [])) : undefined
    }
    expect([owned(CHILD(P2, 3)), owned(CHILD(P1, 3))]).toEqual([['7'], []])
  })

  it('FR-DEC-013: the six entries that ask for a specialty are never "already yours", from the Story or from the other slot (AC-11; D4)', () => {
    for (const key of ['3', '4', '9', '13', '14', '16']) {
      expect(ownedLinks(see(dwarf('12', profession(P1, 2, key, 'Lamp-mender'))), P2)).toEqual([])
    }
    // Uma entrada da mesma tabela que não pede especialidade fica marcada.
    expect(ownedLinks(see(dwarf('12', profession(P1, 2, '5', 'Lamp-mender'))), P2)).toEqual(['Common Professions 5'])
  })
})
