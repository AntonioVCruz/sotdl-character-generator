import { describe, expect, it } from 'vitest'
import core from '../../packs/sotdl.core.json'
import { bookSchema, isItemOf, type AncestryItem, type TableItem } from './schemas'

// O pacote oficial real; os valores são os da tabela do technical-design §4, conferidos no PDF.
const book = bookSchema.parse(core)
const ancestry = (id: string) => book.components.flatMap((c) => c.items).find((item) => item.id === id) as AncestryItem

describe('official core pack', () => {
  it('FR-CONT-003: has Dwarf and Human with the verified level 0 data', () => {
    const items = book.components.flatMap((c) => c.items)
    expect(items.filter((item) => isItemOf(item, 'ancestry')).map((item) => item.id)).toEqual(['ancestry:human', 'ancestry:dwarf'])

    expect(ancestry('ancestry:dwarf')).toMatchObject({
      name: 'Dwarf',
      page: 17,
      attributes: { 'attribute:strength': 10, 'attribute:agility': 9, 'attribute:intellect': 10, 'attribute:will': 10 },
      characteristics: {
        'characteristic:perception': { add: [{ ref: 'attribute:intellect' }, 1] },
        'characteristic:health': { add: [{ ref: 'attribute:strength' }, 4] },
        'characteristic:size': 0.5,
        'characteristic:speed': 8,
      },
      languages: { 'language:common-tongue': ['speak'], 'language:dwarfish': ['speak', 'read', 'write'] },
      talents: ['talent:darksight', 'talent:hated-creature', 'talent:robust-constitution'],
      level4: { characteristics: { 'characteristic:health': 6 }, oneOf: [{ spells: 1 }, { talent: 'talent:shake-it-off' }] },
    })
    // FEAT-009 §7: as seis tabelas da Story, concedidas pelo Dwarf na ordem do pacote.
    expect(ancestry('ancestry:dwarf').grants).toEqual({
      'hated-creature': { kind: 'table', step: 'step:story', table: 'table:dwarf-hatred' },
      age: { kind: 'table', step: 'step:story', table: 'table:dwarf-age' },
      build: { kind: 'table', step: 'step:story', table: 'table:dwarf-build' },
      appearance: { kind: 'table', step: 'step:story', table: 'table:dwarf-appearance' },
      background: { kind: 'table', step: 'step:story', table: 'table:dwarf-background' },
      personality: { kind: 'table', step: 'step:story', table: 'table:dwarf-personality' },
    })
    expect(Object.keys(ancestry('ancestry:dwarf').grants!)).toEqual(['hated-creature', 'age', 'build', 'appearance', 'background', 'personality'])

    expect(ancestry('ancestry:human')).toMatchObject({
      name: 'Human',
      page: 11,
      attributes: { 'attribute:strength': 10, 'attribute:agility': 10, 'attribute:intellect': 10, 'attribute:will': 10 },
      characteristics: { 'characteristic:size': { ref: 'grant:size' }, 'characteristic:speed': 10 },
      languages: { 'language:common-tongue': ['speak'] },
      level4: { characteristics: { 'characteristic:health': 5 }, oneOf: [{ spells: 1 }, { talent: 'talent:determined' }] },
      grants: {
        size: { kind: 'choose-value', step: 'step:ancestry', target: 'characteristic:size', options: [0.5, 1] },
        'attribute-increase': { kind: 'attribute-increase', step: 'step:attributes', amount: 1 },
        'language-or-profession': { kind: 'language-or-profession', step: 'step:professions-languages' },
      },
    })
  })

  it('FR-STEP-009: the Attributes step declares the optional score adjustment slot (amount 1)', () => {
    const step = book.components.flatMap((c) => c.items).find((item) => item.id === 'step:attributes')
    expect(step && isItemOf(step, 'step') && step.slots).toEqual({ adjustment: { kind: 'attribute-shift', amount: 1, optional: true } })
  })

  it('FR-CALC-006: the core pack declares the Defense, Perception, Healing Rate and Insanity limits', () => {
    const items = book.components.flatMap((c) => c.items)
    const limits = Object.fromEntries(items.flatMap((item) => (isItemOf(item, 'characteristic') && item.limits ? [[item.id, item.limits]] : [])))
    expect(limits).toEqual({
      'characteristic:perception': { max: 25 },
      'characteristic:defense': { max: 25 },
      'characteristic:healing-rate': { min: 1 },
      'characteristic:insanity': { max: { ref: 'attribute:will' } },
    })
  })

  const item = (id: string) => book.components.flatMap((c) => c.items).find((candidate) => candidate.id === id)
  const table = (id: string) => item(id) as TableItem

  it('FR-STEP-013: Dwarf Hatred is a d20 choice table with the ten creature types in the verified ranges', () => {
    expect(table('table:dwarf-hatred')).toMatchObject({ name: 'Dwarf Hatred', page: 18, dice: { count: 1, sides: 20 }, regime: 'choice' })
    expect(table('table:dwarf-hatred').entries).toEqual({
      '1-2': { entity: 'creature-type:ogre' },
      '3-4': { entity: 'creature-type:troglodyte' },
      '5-6': { entity: 'creature-type:beastman' },
      '7-8': { entity: 'creature-type:orc' },
      '9-10': { entity: 'creature-type:goblin' },
      '11-12': { entity: 'creature-type:elf' },
      '13-14': { entity: 'creature-type:troll' },
      '15-16': { entity: 'creature-type:giant' },
      '17-18': { entity: 'creature-type:dragon' },
      '19-20': { entity: 'creature-type:demon' },
    })
    const creatures = book.components.flatMap((c) => c.items).filter((candidate) => isItemOf(candidate, 'creature-type'))
    expect(creatures.map((creature) => [creature.id, 'name' in creature && creature.name, 'page' in creature && creature.page])).toEqual([
      ['creature-type:ogre', 'Ogres', 18],
      ['creature-type:troglodyte', 'Troglodytes', 18],
      ['creature-type:beastman', 'Beastmen', 18],
      ['creature-type:orc', 'Orcs', 18],
      ['creature-type:goblin', 'Goblins', 18],
      ['creature-type:elf', 'Elves', 18],
      ['creature-type:troll', 'Trolls', 18],
      ['creature-type:giant', 'Giants', 18],
      ['creature-type:dragon', 'Dragons', 18],
      ['creature-type:demon', 'Demons', 18],
    ])
  })

  it('FR-STEP-012: the Story step and the other five Dwarf tables carry the verified dice, regime, field, page and ranges, with no text', () => {
    expect(item('step:story')).toMatchObject({ page: 11, regime: 'roll-or-choose' })
    const shape = (id: string) => {
      const { name, page, dice, regime, field, entries } = table(id)
      return { name, page, dice, regime, field, keys: Object.keys(entries).sort((a, b) => parseInt(a) - parseInt(b)) }
    }
    const roll3d6 = { dice: { count: 3, sides: 6 }, regime: 'roll-or-choose' }
    expect(shape('table:dwarf-age')).toEqual({ name: 'Dwarf Age', page: 18, ...roll3d6, field: undefined, keys: ['3', '4-7', '8-12', '13-15', '16-17', '18'] })
    expect(shape('table:dwarf-build')).toEqual({ name: 'Dwarf Build', page: 18, ...roll3d6, field: undefined, keys: ['3', '4-6', '7-8', '9-12', '13-15', '16-17', '18'] })
    expect(shape('table:dwarf-appearance')).toEqual({
      name: 'Dwarf Appearance',
      page: 18,
      ...roll3d6,
      field: 'appearance',
      keys: ['3-4', '5-6', '7-8', '9-11', '12-15', '16-18'],
    })
    expect(shape('table:dwarf-background')).toEqual({
      name: 'Dwarf Background',
      page: 19,
      dice: { count: 1, sides: 20 },
      regime: 'roll-or-choose',
      field: 'background',
      keys: Array.from({ length: 20 }, (_, i) => String(i + 1)),
    })
    expect(shape('table:dwarf-personality')).toEqual({
      name: 'Dwarf Personality',
      page: 19,
      ...roll3d6,
      field: 'personality',
      keys: ['3', '4', '5-6', '7-8', '9-12', '13-14', '15-16', '17', '18'],
    })
    // Só faixa e página (D36): nenhuma entrada de Age, Build, Appearance ou Personality tem campo.
    for (const id of ['table:dwarf-age', 'table:dwarf-build', 'table:dwarf-appearance', 'table:dwarf-personality']) {
      expect(Object.values(table(id).entries).every((entry) => Object.keys(entry).length === 0)).toBe(true)
    }
  })

  it('FR-CALC-010, FR-STEP-015: Dwarf Background 1 adds 1 to Corruption, 12 grants Artisan and 13 a language to choose; no other entry has an effect or grant', () => {
    const entries = table('table:dwarf-background').entries
    expect(entries['1']).toEqual({ effects: { corruption: { target: 'characteristic:corruption', add: 1 } } })
    expect(entries['12']).toEqual({ grants: { profession: { kind: 'profession', table: 'table:common-professions', entry: '3' } } })
    expect(entries['13']).toEqual({ grants: { language: { kind: 'language' } } })
    expect(Object.entries(entries).filter(([key, entry]) => !['1', '12', '13'].includes(key) && Object.keys(entry).length > 0)).toEqual([])
  })

  it('FR-CONT-005, FR-CONT-008: the eight core languages in the order of p.10, only Secret Language and Dead Languages typed (FEAT-012 AC-1)', () => {
    const languages = book.components.flatMap((c) => c.items).filter((candidate) => isItemOf(candidate, 'language'))
    expect(languages).toEqual([
      { id: 'language:common-tongue', name: 'Common Tongue', page: 10 },
      { id: 'language:dark-speech', name: 'Dark Speech', page: 10 },
      { id: 'language:dwarfish', name: 'Dwarfish', page: 10 },
      { id: 'language:elvish', name: 'Elvish', page: 10 },
      { id: 'language:high-archaic', name: 'High Archaic', page: 10 },
      { id: 'language:trollish', name: 'Trollish', page: 10 },
      { id: 'language:secret-language', name: 'Secret Language', page: 10, typed: true },
      { id: 'language:dead-languages', name: 'Dead Languages', page: 10, typed: true },
    ])
  })

  it('FR-CONT-008, FR-STEP-015: Common Professions is a d20 choice table on p.24 with 20 single entries, only 3 named Artisan, six repeatable, 4 with an optional language grant (FEAT-012 AC-1; D36)', () => {
    const common = table('table:common-professions')
    expect(common).toMatchObject({ name: 'Common Professions', page: 24, dice: { count: 1, sides: 20 }, regime: 'choice' })
    expect(common).toMatchObject({ field: 'professions', names: true })
    expect(Object.keys(common.entries).sort((a, b) => parseInt(a) - parseInt(b))).toEqual(Array.from({ length: 20 }, (_, i) => String(i + 1)))
    expect(Object.entries(common.entries).filter(([, entry]) => Object.keys(entry).length > 0)).toEqual([
      ['3', { name: 'Artisan', repeatable: true }],
      ['4', { repeatable: true, grants: { language: { kind: 'language', abilities: ['read', 'write'], optional: true } } }],
      ['9', { repeatable: true }],
      ['13', { repeatable: true }],
      ['14', { repeatable: true }],
      ['16', { repeatable: true }],
    ])
  })

  it('FR-CONT-008, FR-DEC-006: Profession Types is a d6 choice table on p.23 whose six entries point to the six d20 tables, in the order of the book; only 1 also lets read and write a language (FEAT-032 AC-1)', () => {
    const types = table('table:profession-types')
    const to = (slug: string) => ({ kind: 'table', table: `table:${slug}-professions` })
    // Sem `field` nem `names`: o tipo não é um nome de profissão.
    expect(types).toEqual({
      id: 'table:profession-types',
      name: 'Profession Types',
      page: 23,
      dice: { count: 1, sides: 6 },
      regime: 'choice',
      entries: {
        '1': { grants: { profession: to('academic'), language: { kind: 'language', abilities: ['read', 'write'] } } },
        '2': { grants: { profession: to('common') } },
        '3': { grants: { profession: to('criminal') } },
        '4': { grants: { profession: to('martial') } },
        '5': { grants: { profession: to('religious') } },
        '6': { grants: { profession: to('wilderness') } },
      },
    })
  })

  it('FR-CONT-005, FR-CONT-008: the Academic, Criminal, Martial, Religious and Wilderness tables carry the verified page and ranges, as tables of names; only Religious 1–2, 3–4, 9–10 and 11–12 have a grant, and no entry has a name (FEAT-032 AC-1; D36)', () => {
    const single = Array.from({ length: 20 }, (_, i) => String(i + 1))
    const VERIFIED: [slug: string, name: string, page: number, keys: string[]][] = [
      ['academic', 'Academic Professions', 24, single],
      ['criminal', 'Criminal Professions', 24, single],
      ['martial', 'Martial Professions', 24, ['1', '2', '3-4', '5', '6', '7', '8', '9-10', '11-12', '13-15', '16', '17-18', '19', '20']],
      ['religious', 'Religious Professions', 25, ['1-2', '3-4', '5', '6', '7-8', '9-10', '11-12', '13', '14-16', '17-18', '19-20']],
      ['wilderness', 'Wilderness Professions', 25, ['1', '2', '3', '4', '5-6', '7', '8-9', '10', '11', '12', '13', '14', '15-16', '17', '18', '19', '20']],
    ]
    const readAndWrite = { grants: { language: { kind: 'language', abilities: ['read', 'write'] } } }
    const literate = ['1-2', '3-4', '9-10', '11-12']
    for (const [slug, name, page, keys] of VERIFIED) {
      const id = `table:${slug}-professions`
      const entries = Object.fromEntries(keys.map((key) => [key, slug === 'religious' && literate.includes(key) ? readAndWrite : {}]))
      expect(table(id)).toEqual({ id, name, page, dice: { count: 1, sides: 20 }, regime: 'choice', field: 'professions', names: true, entries })
    }
    // Em todo o pacote, só a Common 3 tem nome de entrada (D36), e só estas seis tabelas são de nomes.
    const tables = book.components.flatMap((c) => c.items).filter((candidate) => isItemOf(candidate, 'table'))
    const entryNames = tables.flatMap(({ id, entries }) => Object.entries(entries).flatMap(([key, entry]) => (entry.name === undefined ? [] : [[id, key, entry.name]])))
    expect(entryNames).toEqual([['table:common-professions', '3', 'Artisan']])
    expect(tables.filter((candidate) => candidate.names).map((candidate) => candidate.id)).toEqual(
      ['academic', 'common', 'criminal', 'martial', 'religious', 'wilderness'].map((slug) => `table:${slug}-professions`),
    )
  })

  it('FR-STEP-015, FR-STEP-020: the Professions & languages step gathers the professions and languages fields (FEAT-012 AC-1; D12)', () => {
    expect(item('step:professions-languages')).toMatchObject({ page: 23, fields: ['professions', 'languages'] })
    expect(item('step:professions-languages')).not.toHaveProperty('slots')
  })

  it('FR-FLOW-002: keeps the 8 steps of the level 0 procedure, every step after Ancestry requiring it', () => {
    const items = book.components.flatMap((c) => c.items)
    const procedure = items.find((item) => isItemOf(item, 'procedure'))
    expect(procedure && isItemOf(procedure, 'procedure') && procedure.steps).toHaveLength(8)
    const steps = items.filter((item) => isItemOf(item, 'step'))
    expect(steps.slice(1).every((step) => isItemOf(step, 'step') && step.requires?.[0] === 'step:ancestry')).toBe(true)
  })
})
