import { describe, expect, it } from 'vitest'
import { bookIndexSchema, bookSchema, characterDocumentSchema } from './schemas'

// Pacotes fictícios: nenhum dado dos livros nos testes.
function testBook() {
  return {
    format: 1,
    id: 'test.book',
    name: 'Test Book',
    abbr: 'TB',
    layer: 'core',
    published: '2001-02-03',
    components: [
      {
        id: 'base',
        type: 'adds',
        default: 'on',
        items: [
          { id: 'procedure:test', steps: ['step:origin', 'step:traits', 'step:end'] },
          { id: 'step:origin', name: 'Origin', page: 1, regime: 'choice', slots: { origin: { kind: 'choose-entity', of: 'ancestry' } } },
          { id: 'step:traits', name: 'Traits', page: 2, requires: ['step:origin'] },
          { id: 'step:end', name: 'End', requires: ['step:origin'] },
          { id: 'attribute:might', name: 'Might', page: 3, modifier: { add: [{ ref: 'self' }, -10] } },
          { id: 'characteristic:vigor', name: 'Vigor', page: 3, formula: { ref: 'attribute:might' } },
          { id: 'characteristic:recovery', name: 'Recovery', page: 3, formula: { round: 'down', of: { div: [{ ref: 'characteristic:vigor' }, 4] } } },
          { id: 'characteristic:stature', name: 'Stature', page: 3 },
          { id: 'talent:stubborn', name: 'Stubborn', page: 4 },
          { id: 'language:trade', name: 'Trade', page: 4 },
          {
            id: 'ancestry:gnome',
            name: 'Gnome',
            page: 5,
            attributes: { 'attribute:might': 8 },
            characteristics: { 'characteristic:vigor': { add: [{ ref: 'attribute:might' }, 2] }, 'characteristic:stature': { ref: 'grant:stature' } },
            languages: { 'language:trade': ['speak'] },
            talents: ['talent:stubborn'],
            level4: { characteristics: { 'characteristic:vigor': 3 }, oneOf: [{ spells: 1 }, { talent: 'talent:stubborn' }] },
            grants: { stature: { kind: 'choose-value', step: 'step:origin', target: 'characteristic:stature', options: [0.5, 1] } },
          },
          { id: 'ancestry:troll', name: 'Troll', page: 6, attributes: { 'attribute:might': 12 } },
        ],
      },
    ],
  }
}
type TestBook = ReturnType<typeof testBook>
const items = (book: TestBook) => book.components[0].items as Record<string, unknown>[]
const issues = (book: unknown) => {
  const parsed = bookSchema.safeParse(book)
  return parsed.success ? [] : parsed.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message }))
}

describe('pack schema', () => {
  it('FR-CONT-001: accepts a book in the documented format', () => {
    const book = testBook()
    expect(bookSchema.parse(book)).toEqual(book)
  })

  it('FR-CONT-010: rejects a book or index entry without a publication date', () => {
    expect(bookSchema.safeParse({ ...testBook(), published: undefined }).success).toBe(false)
    const index = { format: 1, books: [{ id: 'test.book', name: 'Test', abbr: 'TB', layer: 'core' }] }
    expect(bookIndexSchema.safeParse(index).success).toBe(false)
  })

  it('FR-CONT-004: rejects a text field in a book or in an item, with the path in the error', () => {
    expect(bookSchema.safeParse({ ...testBook(), description: 'Prose' }).success).toBe(false)
    const book = testBook()
    items(book)[8].description = 'Prose from a book'
    expect(issues(book)).toEqual([expect.objectContaining({ path: 'components.0.items.8' })])
    expect(issues(book)[0].message).toMatch(/description/)
  })

  it('FR-CONT-004: rejects an item whose id prefix is not a known kind', () => {
    const book = testBook()
    items(book).push({ id: 'spell:spark', name: 'Spark', page: 7 })
    expect(issues(book)).toEqual([{ path: 'components.0.items.12.id', message: expect.stringMatching(/unknown item kind/) }])
  })

  it('FR-FLOW-002: rejects a step that requires a later step of the procedure', () => {
    const book = testBook()
    items(book)[2].requires = ['step:end']
    expect(issues(book)).toEqual([{ path: 'components.0.items.2.requires.0', message: expect.stringMatching(/before it/) }])
  })

  it('ADR-004: rejects a root slot name used twice in the procedure', () => {
    const book = testBook()
    items(book)[2].slots = { origin: { kind: 'choose-entity', of: 'ancestry' } }
    expect(issues(book)).toEqual([{ path: 'components.0.items.2.slots.origin', message: expect.stringMatching(/already used/) }])
  })

  it('ADR-004: rejects a grant on a step outside the procedure and an unresolved formula reference', () => {
    const book = testBook()
    ;(items(book)[10] as { grants: Record<string, { step: string }> }).grants.stature.step = 'step:nowhere'
    ;(items(book)[5] as { formula: unknown }).formula = { ref: 'attribute:luck' }
    expect(issues(book)).toEqual([
      { path: 'components.0.items.5.formula', message: 'unknown reference attribute:luck' },
      { path: 'components.0.items.10.grants.stature.step', message: expect.stringMatching(/not a step/) },
    ])
  })

  it('ADR-004: rejects a formula cycle in one ancestry (default plus what it replaces), pointing at the closing formula', () => {
    const book = testBook()
    const troll = items(book)[11]
    troll.characteristics = { 'characteristic:vigor': { add: [{ ref: 'characteristic:recovery' }, 1] } }
    expect(issues(book)).toEqual([
      { path: 'components.0.items.11.characteristics.characteristic:vigor', message: 'cycle: Vigor → Recovery → Vigor' },
    ])
  })

  it('ADR-004: two ancestries with crossed formulas are not a cycle', () => {
    const book = testBook()
    // Gnome: Vigor depende de Stature; Troll: Stature depende de Vigor. Nenhum dos dois grafos fecha ciclo.
    items(book)[10].characteristics = { 'characteristic:vigor': { ref: 'characteristic:stature' }, 'characteristic:stature': 1 }
    items(book)[11].characteristics = { 'characteristic:stature': { ref: 'characteristic:vigor' } }
    expect(issues(book)).toEqual([])
  })
})

describe('pack schema: score adjustment slot and characteristic limits', () => {
  it('FR-CALC-006: accepts limits given as a number or as a reference to an attribute', () => {
    const book = testBook()
    items(book)[5].limits = { max: 25 }
    items(book)[6].limits = { min: 1, max: { ref: 'characteristic:vigor' } }
    items(book)[7].limits = { max: { ref: 'attribute:might' } }
    expect(issues(book)).toEqual([])
  })

  it('FR-CALC-006: rejects a limit with an unknown id, "self" or "grant:", and a limits object without max or min, with the path', () => {
    const book = testBook()
    items(book)[5].limits = { max: { ref: 'attribute:luck' } }
    items(book)[6].limits = { min: { add: [{ ref: 'self' }, 1] } }
    items(book)[7].limits = { max: { ref: 'grant:stature' } }
    expect(issues(book)).toEqual([
      { path: 'components.0.items.5.limits.max', message: 'unknown reference attribute:luck' },
      { path: 'components.0.items.6.limits.min', message: expect.stringMatching(/"self"/) },
      { path: 'components.0.items.7.limits.max', message: expect.stringMatching(/grant:stature/) },
    ])
    const empty = testBook()
    items(empty)[5].limits = {}
    expect(issues(empty)).toEqual([{ path: 'components.0.items.5.limits', message: expect.stringMatching(/max, min/) }])
  })

  it('FR-CALC-006: rejects a cycle that goes through a limit, pointing at the limit', () => {
    const book = testBook()
    // Recovery lê Vigor; o máximo de Vigor lê Recovery.
    items(book)[5].limits = { max: { ref: 'characteristic:recovery' } }
    expect(issues(book)).toEqual([{ path: 'components.0.items.5.limits.max', message: 'cycle: Vigor → Recovery → Vigor' }])
  })

  it('FR-STEP-009: accepts an attribute-shift root slot with amount 1 and rejects amount 0, with the path', () => {
    const book = testBook()
    items(book)[2].slots = { adjust: { kind: 'attribute-shift', amount: 1, optional: true } }
    expect(issues(book)).toEqual([])
    ;(items(book)[2].slots as { adjust: { amount: number } }).adjust.amount = 0
    expect(issues(book)).toEqual([{ path: 'components.0.items.2.slots.adjust.amount', message: expect.any(String) }])
  })
})

describe('character document v1', () => {
  const document = {
    schema: 1,
    id: 'c1',
    contentVersion: '0.0.0',
    revision: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    sources: { order: ['test.book'] },
    decisions: { origin: { mode: 'chosen', value: 'ancestry:gnome' }, 'origin=gnome/stature': { mode: 'chosen', value: 0.5 } },
    text: { name: 'Nim' },
    log: [],
  }

  it('FR-CALC-001: accepts the v1 layers (sources, decisions, text, log) and nothing derived', () => {
    expect(characterDocumentSchema.parse(document)).toEqual(document)
    expect(characterDocumentSchema.safeParse({ ...document, health: 10 }).success).toBe(false)
  })

  it('FR-STEP-009: accepts a decision with { decrease, increase } and rejects one with an extra field', () => {
    const shift = { decrease: 'attribute:might', increase: 'attribute:wits' }
    const adjusted = { ...document, decisions: { ...document.decisions, adjust: { mode: 'chosen', value: shift } } }
    expect(characterDocumentSchema.parse(adjusted)).toEqual(adjusted)
    const extra = { ...document, decisions: { adjust: { mode: 'chosen', value: { ...shift, amount: 2 } } } }
    expect(characterDocumentSchema.safeParse(extra).success).toBe(false)
  })

  it('ADR-004: rejects a document saved by the technical skeleton (name on top, level, no text)', () => {
    const skeleton = { ...document, name: '', level: 0, decisions: {}, text: undefined }
    expect(characterDocumentSchema.safeParse(skeleton).success).toBe(false)
  })
})

describe('pack schema: tables and creature types', () => {
  // Itens novos no fim do componente: 12 é a tabela, 13 o tipo de criatura.
  const tableBook = (entries: Record<string, unknown>, dice: Record<string, number> = { count: 3, sides: 6 }) => {
    const book = testBook()
    items(book).push(
      { id: 'table:gnome-past', name: 'Gnome Past', page: 7, dice, regime: 'roll-or-choose', field: 'background', entries },
      { id: 'creature-type:wolf', name: 'Wolves', page: 7 },
    )
    ;(items(book)[10] as { grants: Record<string, unknown> }).grants.past = { kind: 'table', step: 'step:traits', table: 'table:gnome-past' }
    return book
  }
  const at = (key: string) => `components.0.items.12.entries.${key}`
  const whole = 'components.0.items.12.entries'

  it('FR-CONT-008: accepts a table with dice, regime, field, entries with page, entity and effects, and a table grant', () => {
    const book = tableBook({
      '3-10': { entity: 'creature-type:wolf' },
      '11-17': { page: 8, effects: { vigor: { target: 'characteristic:vigor', add: 1 }, size: { target: 'characteristic:stature', set: 1 } } },
      '18': { effects: { might: { target: 'attribute:might', add: { dice: { count: 1, sides: 6 } } } } },
    })
    expect(issues(book)).toEqual([])
  })

  it('FR-CONT-008: accepts keys "3", "4", "5-6", "7-16", "17", "18" whatever the object order, and rejects the table without "5-6" by the gap (AC-15)', () => {
    const entries: Record<string, unknown> = { '3': {}, '4': {}, '5-6': {}, '7-16': {}, '17': {}, '18': {} }
    // O objeto põe as chaves inteiras antes das outras.
    expect(Object.keys(entries)).toEqual(['3', '4', '17', '18', '5-6', '7-16'])
    expect(issues(tableBook(entries))).toEqual([])
    delete entries['5-6']
    expect(issues(tableBook(entries))).toEqual([{ path: at('7-16'), message: 'gap: no entry covers 5-6' }])
  })

  it('FR-CONT-008: rejects a gap, an overlap, an entry outside the dice and an invalid key, with the path', () => {
    expect(issues(tableBook({ '3-10': {}, '12-18': {} }))).toEqual([{ path: at('12-18'), message: 'gap: no entry covers 11' }])
    expect(issues(tableBook({ '3-10': {}, '11-17': {} }))).toEqual([{ path: whole, message: 'gap: no entry covers 18' }])
    expect(issues(tableBook({ '3-10': {}, '10-18': {} }))).toEqual([{ path: at('10-18'), message: expect.stringMatching(/overlaps/) }])
    expect(issues(tableBook({ '2-10': {}, '11-18': {} }))).toEqual([
      { path: at('2-10'), message: expect.stringMatching(/outside the dice range 3-18/) },
      { path: at('11-18'), message: 'gap: no entry covers 3-10' },
    ])
    expect(issues(tableBook({ '3-18': {}, '19': {} }))).toEqual([{ path: at('19'), message: expect.stringMatching(/outside/) }])
    expect(issues(tableBook({ '3-18': {}, low: {} }))).toEqual([{ path: at('low'), message: expect.stringMatching(/"n" or "n-m"/) }])
    expect(issues(tableBook({ '3-18': {}, '9-4': {} }))).toEqual([{ path: at('9-4'), message: expect.stringMatching(/starts after it ends/) }])
  })

  it('FR-CONT-008: the range of a die with a modifier moves with it', () => {
    expect(issues(tableBook({ '2-7': {} }, { count: 1, sides: 6, modifier: 1 }))).toEqual([])
    expect(issues(tableBook({ '1-6': {} }, { count: 1, sides: 6, modifier: 1 }))).toEqual([
      { path: at('1-6'), message: expect.stringMatching(/outside the dice range 2-7/) },
      { path: whole, message: 'gap: no entry covers 2-7' },
    ])
  })

  it('FR-CONT-008: rejects an unknown entity, an unknown effect target and a malformed effect die, with the path', () => {
    expect(issues(tableBook({ '3-18': { entity: 'creature-type:bear' } }))).toEqual([
      { path: at('3-18.entity'), message: 'unknown entity creature-type:bear' },
    ])
    expect(issues(tableBook({ '3-18': { effects: { luck: { target: 'attribute:luck', add: 1 } } } }))).toEqual([
      { path: at('3-18.effects.luck.target'), message: expect.stringMatching(/attribute:luck/) },
    ])
    const badDice = issues(tableBook({ '3-18': { effects: { might: { target: 'attribute:might', add: { dice: { count: 0, sides: 6 } } } } } }))
    expect(badDice).toEqual([expect.objectContaining({ path: expect.stringMatching(/^components\.0\.items\.12\.entries\.3-18\.effects\.might/) })])
  })

  it('FR-CONT-008: rejects a table grant for a missing table, and a text field in a table entry', () => {
    const book = tableBook({ '3-18': {} })
    ;(items(book)[10] as { grants: Record<string, { table: string }> }).grants.past.table = 'table:gnome-future'
    expect(issues(book)).toEqual([{ path: 'components.0.items.10.grants.past.table', message: 'unknown table table:gnome-future' }])
    expect(issues(tableBook({ '3-18': { text: 'Prose from a book' } }))).toEqual([expect.objectContaining({ path: at('3-18') })])
  })
})

describe('pack schema: entry grants and entry names (FEAT-012)', () => {
  // Itens novos no fim do componente: 12 é a tabela que concede, 13 a de ofícios, 14 um idioma de nome digitado.
  const TRADES = { '1-5': { name: 'Tinker' }, '6': {} }
  const grantBook = (past: Record<string, unknown>, trades: Record<string, unknown> = TRADES) => {
    const book = testBook()
    items(book).push(
      { id: 'table:gnome-past', name: 'Gnome Past', page: 7, dice: { count: 1, sides: 6 }, regime: 'roll-or-choose', field: 'background', entries: past },
      { id: 'table:gnome-trades', name: 'Gnome Trades', page: 8, dice: { count: 1, sides: 6 }, regime: 'choice', entries: trades },
      { id: 'language:cant', name: 'Cant', page: 4, typed: true },
    )
    return book
  }
  const profession = (table: string, entry: string) => ({ grants: { trade: { kind: 'profession', table, entry } } })
  const grantAt = (field: string) => `components.0.items.12.entries.4-6.grants.trade.${field}`
  const blank = { '1-6': {} }

  it('FR-CONT-008, FR-STEP-015: accepts a language grant, a profession grant pointing to a named entry, a typed language and step fields (AC-2)', () => {
    const book = grantBook({ '1-3': { grants: { language: { kind: 'language' } } }, '4-6': profession('table:gnome-trades', '1-5') })
    ;(items(book)[2] as { fields?: string[] }).fields = ['professions', 'languages']
    expect(issues(book)).toEqual([])
    expect(bookSchema.parse(book)).toEqual(book)
  })

  it('FR-CONT-008: rejects a profession grant for a missing table, a missing entry and an entry without name, with the path (AC-2)', () => {
    expect(issues(grantBook({ '1-3': {}, '4-6': profession('table:gnome-songs', '1-5') }, blank))).toEqual([
      { path: grantAt('table'), message: 'unknown table table:gnome-songs' },
    ])
    expect(issues(grantBook({ '1-3': {}, '4-6': profession('table:gnome-trades', '7') }, blank))).toEqual([
      { path: grantAt('entry'), message: '7 is not an entry of table:gnome-trades' },
    ])
    expect(issues(grantBook({ '1-3': {}, '4-6': profession('table:gnome-trades', '1-6') }, blank))).toEqual([
      { path: grantAt('entry'), message: 'entry 1-6 of table:gnome-trades has no name' },
    ])
    // A concessão aponta para uma tabela, nunca para outro tipo de item.
    expect(issues(grantBook({ '1-3': {}, '4-6': profession('language:cant', '1-5') }, blank))).toEqual([
      expect.objectContaining({ path: grantAt('table') }),
    ])
  })

  it('FR-CONT-008: rejects an entry name no profession grant points to, and an entry with name and entity, with the path (AC-2; D36, D38)', () => {
    expect(issues(grantBook(blank))).toEqual([
      { path: 'components.0.items.13.entries.1-5.name', message: 'entry 1-5 has a name, but no profession grant of this book points to it' },
    ])
    const book = grantBook({ '1-3': {}, '4-6': profession('table:gnome-trades', '1-5') }, { '1-5': { name: 'Tinker', entity: 'language:cant' }, '6': {} })
    expect(issues(book)).toEqual([
      { path: 'components.0.items.13.entries.1-5.name', message: 'entry 1-5 has an entity, so its name comes from language:cant' },
    ])
  })

  it('FR-CONT-004: rejects an unknown grant kind, an extra field in a grant, an empty entry name and typed other than true (AC-2)', () => {
    expect(issues(grantBook({ '1-3': { grants: { x: { kind: 'talent' } } }, '4-6': profession('table:gnome-trades', '1-5') }))).not.toEqual([])
    expect(issues(grantBook({ '1-3': { grants: { x: { kind: 'language', name: 'Cant' } } }, '4-6': profession('table:gnome-trades', '1-5') }))).not.toEqual([])
    expect(issues(grantBook({ '1-6': profession('table:gnome-trades', '1-5') }, { '1-5': { name: '' }, '6': {} }))).not.toEqual([])
    const untyped = grantBook({ '1-3': {}, '4-6': profession('table:gnome-trades', '1-5') })
    ;(items(untyped)[14] as { typed: unknown }).typed = false
    expect(issues(untyped)).toEqual([expect.objectContaining({ path: 'components.0.items.14.typed' })])
  })
})

describe('pack schema: root table slots, table links and tables of names (FEAT-032)', () => {
  // Itens novos no fim do componente: 12 a tabela de tipos, 13 a de nomes, 14 uma terceira; 2 é a etapa Traits.
  const die = { dice: { count: 1, sides: 6 }, regime: 'choice' }
  const link = (table: string) => ({ grants: { next: { kind: 'table', table } } })
  const linkedBook = (over: { slot?: Record<string, unknown>; kinds?: Record<string, unknown>; crafts?: Record<string, unknown>; songs?: Record<string, unknown> } = {}) => {
    const book = testBook()
    const trade = { speak: { abilities: ['speak'] }, read: { abilities: ['read'] } }
    ;(items(book)[2] as { slots?: unknown }).slots = { craft: { kind: 'table', name: 'Craft 1', table: 'table:craft-kinds', trade, ...over.slot } }
    items(book).push(
      { id: 'table:craft-kinds', name: 'Craft Kinds', page: 7, ...die, entries: { '1-3': link('table:crafts'), '4-6': {} }, ...over.kinds },
      { id: 'table:crafts', name: 'Crafts', page: 8, ...die, field: 'professions', names: true, entries: { '1': {}, '2-6': { repeatable: true } }, ...over.crafts },
      { id: 'table:songs', name: 'Songs', page: 9, ...die, entries: { '1-6': {} }, ...over.songs },
    )
    return book
  }
  const grants = (id: string, grant: Record<string, unknown>) => ({ entries: { '1-6': { grants: { [id]: grant } } } })

  it('FR-CONT-008: accepts a root table slot with trades, a table grant, a table of names with a repeatable entry, and a language grant with abilities and optional (AC-2)', () => {
    const book = linkedBook({ songs: grants('language', { kind: 'language', abilities: ['read', 'write'], optional: true }) })
    expect(issues(book)).toEqual([])
    expect(bookSchema.parse(book)).toEqual(book)
    // Sem trocas, a vaga continua válida; duas entradas podem mandar à mesma tabela, que não é ciclo.
    const twice = linkedBook({ slot: { trade: undefined }, kinds: { entries: { '1-3': link('table:crafts'), '4-6': link('table:songs') } }, songs: { entries: { '1-6': link('table:crafts') } } })
    expect(issues(twice)).toEqual([])
  })

  it('FR-CONT-008: rejects a missing table in the root slot and in the grant, and one that is not a table, with the path (AC-2)', () => {
    expect(issues(linkedBook({ slot: { table: 'table:gone' } }))).toEqual([
      { path: 'components.0.items.2.slots.craft.table', message: 'unknown table table:gone' },
    ])
    expect(issues(linkedBook({ kinds: { entries: { '1-3': {}, '4-6': link('table:gone') } } }))).toEqual([
      { path: 'components.0.items.12.entries.4-6.grants.next.table', message: 'unknown table table:gone' },
    ])
    expect(issues(linkedBook({ slot: { table: 'language:trade' } }))).toEqual([
      expect.objectContaining({ path: 'components.0.items.2.slots.craft.table' }),
    ])
  })

  it('FR-CONT-008, FR-DEC-006: rejects a cycle of table grants, also a table that points to itself, at the grant that closes it (AC-2)', () => {
    const cycle = linkedBook({ crafts: { entries: { '1-6': link('table:songs') } }, songs: { entries: { '1-6': link('table:craft-kinds') } } })
    expect(issues(cycle)).toEqual([
      { path: 'components.0.items.14.entries.1-6.grants.next.table', message: 'cycle: Craft Kinds → Crafts → Songs → Craft Kinds' },
    ])
    expect(issues(linkedBook({ songs: { entries: { '1-6': link('table:songs') } } }))).toEqual([
      { path: 'components.0.items.14.entries.1-6.grants.next.table', message: 'cycle: Songs → Songs' },
    ])
  })

  it('ADR-004, FR-CONT-008: rejects a trade id that starts with a digit, with the path (AC-2)', () => {
    expect(issues(linkedBook({ slot: { trade: { '3': { abilities: ['speak'] }, speak: { abilities: ['speak'] } } } }))).toEqual([
      { path: 'components.0.items.2.slots.craft.trade.3', message: 'trade id "3" must start with a letter' },
    ])
  })

  it('FR-CONT-008: rejects repeatable outside a table of names, and an entity in a table of names, with the path (AC-2; D38)', () => {
    expect(issues(linkedBook({ songs: { entries: { '1-6': { repeatable: true } } } }))).toEqual([
      { path: 'components.0.items.14.entries.1-6.repeatable', message: "entry 1-6 is repeatable, but table:songs isn't a table of names" },
    ])
    expect(issues(linkedBook({ crafts: { entries: { '1': { entity: 'language:trade' }, '2-6': {} } } }))).toEqual([
      { path: 'components.0.items.13.entries.1.entity', message: "table:crafts is a table of names, so entry 1 can't have an entity" },
    ])
  })

  it('FR-CONT-008: rejects repeated abilities in a trade and in a language grant, with the path (AC-2)', () => {
    expect(issues(linkedBook({ slot: { trade: { read: { abilities: ['read', 'read'] } } } }))).toEqual([
      { path: 'components.0.items.2.slots.craft.trade.read.abilities.1', message: '"read" is repeated' },
    ])
    expect(issues(linkedBook({ songs: grants('language', { kind: 'language', abilities: ['read', 'write', 'read'] }) }))).toEqual([
      { path: 'components.0.items.14.entries.1-6.grants.language.abilities.2', message: '"read" is repeated' },
    ])
  })

  it('FR-CONT-004, FR-CONT-008: rejects an entry name no profession grant points to in a table of names, text in the new shapes, and unknown or empty abilities (AC-2; D36)', () => {
    expect(issues(linkedBook({ crafts: { entries: { '1': { name: 'Bell-counter' }, '2-6': {} } } }))).toEqual([
      { path: 'components.0.items.13.entries.1.name', message: 'entry 1 has a name, but no profession grant of this book points to it' },
    ])
    for (const over of [
      { slot: { text: 'x' } },
      { slot: { name: '' } },
      { slot: { trade: { speak: { abilities: [] } } } },
      { slot: { trade: { speak: { abilities: ['sing'] } } } },
      { songs: grants('next', { kind: 'table', table: 'table:crafts', entry: '1' }) },
      { songs: grants('language', { kind: 'language', optional: false }) },
      { crafts: { names: false } },
      { crafts: { entries: { '1-6': { repeatable: false } } } },
    ]) {
      expect(issues(linkedBook(over))).not.toEqual([])
    }
  })
})

describe('character document v1: table decisions and log', () => {
  const base = {
    schema: 1,
    id: 'c1',
    contentVersion: '0.0.0',
    revision: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    sources: { order: ['test.book'] },
    decisions: { origin: { mode: 'chosen', value: 'ancestry:gnome' } },
    text: {},
    log: [] as unknown[],
  }
  const withDecisions = (decisions: Record<string, unknown>) => ({ ...base, decisions: { ...base.decisions, ...decisions } })

  it('FR-DEC-024, FR-DEC-005, FR-DEC-019: accepts chosen with an entry, rolled and entered in the D3 shapes (table and roll-effect)', () => {
    const document = withDecisions({
      'origin=gnome/past': { mode: 'chosen', value: '11-17', book: 'test.book' },
      'origin=gnome/age': { mode: 'rolled', dice: [3, 5, 2], modifier: 0, total: 10, entry: '8-12', rolls: 1, book: 'test.book' },
      'origin=gnome/build': { mode: 'entered', sum: 11, modifier: 1, total: 12, entry: '9-12', book: 'test.book' },
      'origin=gnome/past=18/might': { mode: 'rolled', dice: [4], modifier: 0, total: 4 },
      'origin=gnome/build=9-12/vigor': { mode: 'entered', sum: 3, modifier: 0, total: 3 },
    })
    expect(characterDocumentSchema.parse(document)).toEqual(document)
  })

  it('FR-DEC-024, FR-DEC-005, FR-DEC-019: rejects a decision with an extra field', () => {
    for (const decision of [
      { mode: 'chosen', value: '11-17', book: 'test.book', faces: [3] },
      { mode: 'rolled', dice: [3, 5, 2], modifier: 0, total: 10, entry: '8-12', rolls: 1, book: 'test.book', effects: {} },
      { mode: 'entered', sum: 11, modifier: 0, total: 11, dice: [11] },
    ]) {
      expect(characterDocumentSchema.safeParse(withDecisions({ 'origin=gnome/age': decision })).success).toBe(false)
    }
  })

  const entry = {
    id: 1,
    at: '2026-01-01T00:00:00.000Z',
    kind: 'decision',
    slot: 'origin',
    slotKind: 'choose-entity',
    step: { id: 'step:origin', name: 'Origin' },
    origin: null,
    mode: 'chosen',
    subject: null,
    source: { book: 'test.book', abbr: 'TB', page: 5 },
    result: { entity: { id: 'ancestry:gnome', name: 'Gnome' } } as object,
  }
  const rolled = {
    ...entry,
    id: 4,
    slot: 'origin=gnome/age',
    slotKind: 'table',
    mode: 'rolled',
    origin: { id: 'ancestry:gnome', name: 'Gnome' },
    subject: { id: 'table:gnome-age', name: 'Gnome Age' },
    result: { entry: '8-12' },
    roll: { count: 3, sides: 6, modifier: 0, total: 10, rolls: 1, faces: [3, 5, 2] },
  }
  const logEntries = [
    entry,
    {
      ...entry,
      id: 2,
      slot: 'origin=gnome/stature',
      slotKind: 'choose-value',
      origin: { id: 'ancestry:gnome', name: 'Gnome' },
      subject: { id: 'characteristic:stature', name: 'Stature' },
      result: { value: 0.5 },
    },
    {
      ...entry,
      id: 3,
      slot: 'adjust',
      slotKind: 'attribute-shift',
      step: { id: 'step:traits', name: 'Traits' },
      source: { book: 'test.book', abbr: 'TB', page: 2 },
      result: { shift: { decrease: { id: 'attribute:might', name: 'Might' }, increase: { id: 'attribute:wits', name: 'Wits' } } },
    },
    rolled,
    {
      ...rolled,
      id: 5,
      slot: 'origin=gnome/past',
      mode: 'entered',
      subject: { id: 'table:gnome-past', name: 'Gnome Past' },
      result: { entry: '3-10', entity: { id: 'creature-type:wolf', name: 'Wolves' } },
      roll: { count: 3, sides: 6, modifier: 0, total: 7, sum: 7 },
    },
    {
      ...rolled,
      id: 6,
      slot: 'origin=gnome/past=18/might',
      slotKind: 'roll-effect',
      origin: { id: 'table:gnome-past', name: 'Gnome Past' },
      subject: { id: 'attribute:might', name: 'Might' },
      result: { value: 4 },
      roll: { count: 1, sides: 6, modifier: 0, total: 4, faces: [4] },
    },
  ]

  it('FR-LOG-001: accepts a log entry of each mode and result shape, and log: [] stays valid', () => {
    const document = { ...base, log: logEntries }
    expect(characterDocumentSchema.parse(document)).toEqual(document)
    expect(characterDocumentSchema.parse(base)).toEqual(base)
  })

  it('FR-LOG-001: rejects a log entry with an extra field, also inside the result or the roll', () => {
    for (const extra of [
      { ...entry, note: 'x' },
      { ...entry, result: { entity: { id: 'ancestry:gnome', name: 'Gnome' }, page: 5 } },
      { ...rolled, roll: { ...rolled.roll, sum: 10 } },
    ]) {
      expect(characterDocumentSchema.safeParse({ ...base, log: [extra] }).success).toBe(false)
    }
  })

  // FEAT-011 §4 e AC-1: `earlier`, a marca, `logged`, o contador em `chosen` e `entered`, e as entradas novas.
  describe('FEAT-011: earlier, record mark, logged and the new log entries', () => {
    const issuesOf = (document: unknown) => {
      const parsed = characterDocumentSchema.safeParse(document)
      return parsed.success ? [] : parsed.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message }))
    }
    const PAST = 'origin=gnome/past'
    const widened = {
      ...base,
      decisions: {
        ...base.decisions,
        [PAST]: { mode: 'chosen', value: '11-17', rolls: 2, book: 'test.book', logged: 7 },
        'origin=gnome/build': { mode: 'entered', sum: 11, modifier: 1, total: 12, entry: '9-12', rolls: 1, book: 'test.book', logged: 5 },
        'origin=gnome/past=18/might': { mode: 'rolled', dice: [4], modifier: 0, total: 4, logged: 6, setAside: true },
      },
      earlier: {
        [PAST]: [
          { mode: 'rolled', dice: [6, 6, 6], modifier: 0, total: 18, entry: '18', rolls: 1, book: 'other.book', logged: 4, setAside: true },
          { mode: 'chosen', value: '3-10', book: 'test.book', setAside: true },
        ],
      },
    }
    const undone = { id: 8, at: '2026-01-01T00:00:00.000Z', kind: 'undone', slot: PAST, ref: 4, reason: 'replaced', by: 7 }
    const mark = { id: 9, at: '2026-01-01T00:00:00.000Z', kind: 'set-aside', slot: 'origin=gnome/past=18/might', ref: 6, cause: { entry: 7 } }
    const newEntries = [
      undone,
      { ...undone, id: 10, reason: 'cleared', by: undefined },
      { ...undone, id: 11, reason: 'declined', ref: 10, by: undefined },
      // Decisão gravada antes do `logged`: a entrada fica sem ponteiro.
      { id: 12, at: '2026-01-01T00:00:00.000Z', kind: 'undone', slot: 'origin', reason: 'cleared' },
      mark,
      { ...mark, id: 13, kind: 'restored', cause: { content: true } },
      { id: 14, at: '2026-01-01T00:00:00.000Z', kind: 'set-aside', slot: 'origin', cause: { content: true } },
    ].map((entry) => Object.fromEntries(Object.entries(entry).filter(([, value]) => value !== undefined)))

    it('FR-CHG-019: accepts earlier, setAside, logged and rolls in chosen and entered (AC-1)', () => {
      expect(characterDocumentSchema.parse(widened)).toEqual(widened)
    })

    it('FR-CHG-019: rejects earlier[k] without decisions[k], with the path, and an empty earlier[k] (AC-1)', () => {
      const orphan = { ...widened, earlier: { ...widened.earlier, 'origin=gnome/age': widened.earlier[PAST] } }
      expect(issuesOf(orphan)).toEqual([{ path: 'earlier.origin=gnome/age', message: expect.stringMatching(/needs decisions/) }])
      expect(characterDocumentSchema.safeParse({ ...widened, earlier: { [PAST]: [] } }).success).toBe(false)
    })

    it('FR-CHG-019: rejects a mark other than true, a logged below 1, and an unknown field in an earlier decision (AC-1)', () => {
      const chosen = widened.decisions[PAST]
      for (const decision of [{ ...chosen, setAside: false }, { ...chosen, logged: 0 }, { ...chosen, rolls: 0 }]) {
        expect(characterDocumentSchema.safeParse({ ...widened, decisions: { ...widened.decisions, [PAST]: decision } }).success).toBe(false)
      }
      const extra = { ...widened, earlier: { [PAST]: [{ ...widened.earlier[PAST][1], reason: 'invalid' }] } }
      expect(characterDocumentSchema.safeParse(extra).success).toBe(false)
    })

    it('FR-LOG-007, FR-CHG-011: accepts undone, set-aside and restored entries with ref, by and cause, after the FEAT-009 entries (AC-1)', () => {
      const document = { ...widened, log: [...logEntries, ...newEntries] }
      expect(characterDocumentSchema.parse(document)).toEqual(document)
    })

    it('FR-LOG-007, FR-CHG-011: rejects an unknown kind or reason, a cause that is neither entry nor content, and an extra field (AC-1)', () => {
      for (const extra of [
        { ...undone, kind: 'discarded' },
        { ...undone, reason: 'rerolled' },
        { ...undone, cause: { entry: 7 } },
        { ...mark, cause: {} },
        { ...mark, cause: { entry: 7, content: true } },
        { ...mark, cause: { content: false } },
        { ...mark, by: 7 },
        { ...mark, slotKind: 'table' },
      ]) {
        expect(characterDocumentSchema.safeParse({ ...base, log: [extra] }).success).toBe(false)
      }
    })

    it('FR-CHG-019: documents and logs saved up to FEAT-009 stay valid, unchanged (AC-1)', () => {
      const saved = withDecisions({
        'origin=gnome/past': { mode: 'chosen', value: '11-17', book: 'test.book' },
        'origin=gnome/age': { mode: 'rolled', dice: [3, 5, 2], modifier: 0, total: 10, entry: '8-12', rolls: 1, book: 'test.book' },
        'origin=gnome/build': { mode: 'entered', sum: 11, modifier: 1, total: 12, entry: '9-12', book: 'test.book' },
      })
      const document = { ...saved, log: logEntries }
      const parsed = characterDocumentSchema.parse(document)
      expect(parsed).toEqual(document)
      expect('earlier' in parsed).toBe(false)
    })
  })

  // FEAT-010 §4 e AC-14: a decisão escrita e a entrada de log dela. Só textos inventados (P22).
  describe('FEAT-010: written decision and its log entry', () => {
    const AGE = 'origin=gnome/age'
    const TEXT = 'Raised by a caravan of tinkers.'
    const written = { mode: 'written', text: TEXT, book: 'test.book', logged: 7 }
    // A entrada da Gnome Age rolada, sem `roll`: a escrita não tem rolagem.
    const writtenEntry = {
      ...Object.fromEntries(Object.entries(rolled).filter(([field]) => field !== 'roll')),
      id: 7,
      mode: 'written',
      source: { book: 'test.book', abbr: 'TB', page: 8 },
      result: { text: TEXT },
    }
    const withWritten = (decision: unknown) => withDecisions({ [AGE]: decision })
    const accepts = (document: unknown) => characterDocumentSchema.safeParse(document).success

    it('FR-DEC-003, FR-LOG-003: accepts a written decision with rolls, setAside and logged, in decisions and earlier, and its log entry without roll (AC-14)', () => {
      const document = {
        ...withDecisions({
          [AGE]: { ...written, rolls: 2 },
          'origin=gnome/past': { ...written, text: 'Two lines,\nkept as typed.', setAside: true },
        }),
        earlier: { [AGE]: [{ mode: 'written', text: 'x' }] },
        log: [writtenEntry],
      }
      expect(characterDocumentSchema.parse(document)).toEqual(document)
    })

    it('FR-DEC-021: the text is 1 to 2,000 characters by string length, both in the decision and in the entry (AC-14)', () => {
      const longest = 'a'.repeat(2000)
      expect(accepts(withWritten({ ...written, text: longest }))).toBe(true)
      expect(accepts({ ...base, log: [{ ...writtenEntry, result: { text: longest } }] })).toBe(true)
      for (const text of ['', 'a'.repeat(2001)]) {
        expect(accepts(withWritten({ ...written, text }))).toBe(false)
        expect(accepts({ ...base, log: [{ ...writtenEntry, result: { text } }] })).toBe(false)
      }
    })

    it('FR-DEC-021: rejects what trim() would remove at either end: space, tab, line break (AC-14)', () => {
      for (const text of [' ', `  ${TEXT}  `, ` ${TEXT}`, `${TEXT} `, `\t${TEXT}`, `${TEXT}\n`, `\r\n${TEXT}`, `${TEXT}\u00a0`]) {
        expect(accepts(withWritten({ ...written, text }))).toBe(false)
        expect(accepts({ ...base, log: [{ ...writtenEntry, result: { text } }] })).toBe(false)
      }
    })

    it('FR-DEC-003, FR-LOG-003: rejects a written decision without text or with an entry or dice, and an entry result with text and entry (AC-14)', () => {
      for (const decision of [
        { mode: 'written', book: 'test.book' },
        { ...written, entry: '8-12' },
        { ...written, dice: [3], modifier: 0, total: 3 },
        { ...written, value: '8-12' },
      ]) {
        expect(accepts(withWritten(decision))).toBe(false)
      }
      for (const result of [{ text: TEXT, entry: '8-12' }, { text: 7 }, {}]) {
        expect(accepts({ ...base, log: [{ ...writtenEntry, result }] })).toBe(false)
      }
      expect(accepts({ ...base, log: [{ ...writtenEntry, mode: 'typed' }] })).toBe(false)
    })

    it('FR-DEC-009, FR-LOG-001: accepts the language choice, the typed name and the entry with slotKind "name" (FEAT-012 AC-17)', () => {
      const LANGUAGE = 'origin=gnome/past=1-3/language'
      const NAME = `${LANGUAGE}=cant/name`
      const nameEntry = {
        id: 9,
        at: '2026-01-01T00:00:00.000Z',
        kind: 'decision',
        slot: NAME,
        slotKind: 'name',
        step: { id: 'step:traits', name: 'Traits' },
        origin: { id: 'language:cant', name: 'Cant' },
        mode: 'written',
        subject: { id: 'language:cant', name: 'Cant' },
        source: { book: 'test.book', abbr: 'TB', page: 4 },
        result: { text: "Thieves' Hand" },
      }
      const document = {
        ...withDecisions({
          [LANGUAGE]: { mode: 'chosen', value: 'language:cant', logged: 8 },
          [NAME]: { mode: 'written', text: "Thieves' Hand", logged: 9 },
        }),
        log: [nameEntry],
      }
      expect(characterDocumentSchema.parse(document)).toEqual(document)
      expect(accepts({ ...base, log: [{ ...nameEntry, slotKind: 'typed-name' }] })).toBe(false)
    })

    it('FR-CHG-019: documents and logs saved up to FEAT-010 stay valid with the FEAT-012 schema (FEAT-012 AC-17)', () => {
      const saved = {
        ...withDecisions({
          'origin=gnome/past': { mode: 'chosen', value: '11-17', book: 'test.book', logged: 5 },
          [AGE]: { ...written, rolls: 1 },
          'origin=gnome/stature': { mode: 'chosen', value: 0.5, logged: 2 },
        }),
        log: [...logEntries, writtenEntry],
      }
      expect(characterDocumentSchema.parse(saved)).toEqual(saved)
    })

    it('FR-CHG-019: documents and logs saved up to FEAT-011 stay valid, unchanged (AC-14)', () => {
      const saved = {
        ...withDecisions({
          [AGE]: { mode: 'rolled', dice: [3, 5, 2], modifier: 0, total: 10, entry: '8-12', rolls: 2, book: 'test.book', logged: 8 },
          'origin=gnome/past': { mode: 'chosen', value: '11-17', rolls: 1, book: 'test.book', logged: 9 },
        }),
        earlier: { [AGE]: [{ mode: 'entered', sum: 11, modifier: 0, total: 11, entry: '9-12', book: 'other.book', logged: 4, setAside: true }] },
        log: [
          ...logEntries,
          { id: 7, at: '2026-01-01T00:00:00.000Z', kind: 'undone', slot: AGE, ref: 4, reason: 'replaced', by: 8 },
          { id: 10, at: '2026-01-01T00:00:00.000Z', kind: 'restored', slot: AGE, ref: 4, cause: { content: true } },
        ],
      }
      expect(characterDocumentSchema.parse(saved)).toEqual(saved)
    })
  })

  // FEAT-032 §4 e AC-17: a troca, a leitura de um idioma digitado e a marca do mestre. Só nomes inventados (P22).
  describe('FEAT-032: trade, named language and the GM mark', () => {
    const CRAFT = 'craft-1'
    const CRAFT_NAME = `${CRAFT}=3/craft=7/name`
    const READING = `${CRAFT}=read/language`
    const accepts = (document: unknown) => characterDocumentSchema.safeParse(document).success
    const craftEntry = {
      id: 5,
      at: '2026-01-01T00:00:00.000Z',
      kind: 'decision',
      slot: CRAFT,
      slotKind: 'table',
      step: { id: 'step:traits', name: 'Traits' },
      origin: null,
      mode: 'chosen',
      subject: { id: 'table:craft-kinds', name: 'Craft Kinds' },
      source: { book: 'test.book', abbr: 'TB', page: 2 },
      result: { trade: 'read' },
    }
    const nameEntry = {
      ...craftEntry,
      id: 6,
      slot: CRAFT_NAME,
      slotKind: 'name',
      origin: { id: 'table:crafts', name: 'Crafts' },
      mode: 'written',
      subject: { id: 'table:crafts', name: 'Crafts' },
      result: { text: 'Bell-counter', approved: true },
    }
    const readingEntry = {
      ...craftEntry,
      id: 7,
      slot: READING,
      slotKind: 'choose-entity',
      subject: null,
      result: { entity: { id: 'language:cant', name: "Thieves' Hand" } },
    }

    it('FR-STEP-017, FR-STEP-019, FR-LOG-003: accepts a document and a log with each new shape, in decisions and earlier (AC-17)', () => {
      const document = {
        ...withDecisions({
          [CRAFT]: { mode: 'chosen', value: { trade: 'read' }, rolls: 2, logged: 5 },
          [CRAFT_NAME]: { mode: 'written', text: 'Bell-counter', approved: true, logged: 6, setAside: true },
          [READING]: { mode: 'chosen', value: { language: 'language:cant', name: "Thieves' Hand" }, logged: 7 },
        }),
        earlier: { [CRAFT]: [{ mode: 'chosen', value: { trade: 'speak' }, setAside: true }] },
        log: [craftEntry, nameEntry, readingEntry],
      }
      expect(characterDocumentSchema.parse(document)).toEqual(document)
    })

    it('FR-DEC-009: the name of a read language is 1 to 100 characters, trimmed (AC-17)', () => {
      const reading = (name: unknown) => withDecisions({ [READING]: { mode: 'chosen', value: { language: 'language:cant', name } } })
      expect(accepts(reading('a'.repeat(100)))).toBe(true)
      for (const name of ['', 'a'.repeat(101), ' Cant', 'Cant ', 7, undefined]) expect(accepts(reading(name))).toBe(false)
    })

    it('FR-STEP-017, FR-STEP-019: rejects a trade with an extra field or an invalid id, approved other than true or outside a written decision, and a result that mixes shapes (AC-17)', () => {
      for (const decision of [
        { mode: 'chosen', value: { trade: 'read', entry: '3' } },
        { mode: 'chosen', value: { trade: 'Read it' } },
        { mode: 'chosen', value: { language: 'ancestry:gnome', name: 'Cant' } },
        { mode: 'chosen', value: '3', approved: true },
        { mode: 'written', text: 'Bell-counter', approved: false },
      ]) {
        expect(accepts(withDecisions({ [CRAFT]: decision }))).toBe(false)
      }
      for (const result of [{ trade: 'read', entry: '3' }, { text: 'Bell-counter', approved: false }, { entry: '7', approved: true }]) {
        expect(accepts({ ...base, log: [{ ...craftEntry, result }] })).toBe(false)
      }
    })

    it('FR-CHG-019: documents and logs saved up to FEAT-012 stay valid, unchanged (AC-17)', () => {
      const LANGUAGE = 'origin=gnome/past=1-3/language'
      const NAME = `${LANGUAGE}=cant/name`
      const saved = {
        ...withDecisions({
          'origin=gnome/past': { mode: 'rolled', dice: [2], modifier: 0, total: 2, entry: '1-3', rolls: 1, book: 'test.book', logged: 5 },
          [LANGUAGE]: { mode: 'chosen', value: 'language:cant', logged: 6 },
          [NAME]: { mode: 'written', text: "Thieves' Hand", logged: 7 },
        }),
        earlier: { [LANGUAGE]: [{ mode: 'chosen', value: 'language:trade', logged: 4, setAside: true }] },
        log: [
          ...logEntries,
          { ...readingEntry, id: 8, slot: LANGUAGE, result: { entity: { id: 'language:cant', name: 'Cant' } } },
          { ...nameEntry, id: 9, slot: NAME, subject: { id: 'language:cant', name: 'Cant' }, result: { text: "Thieves' Hand" } },
        ],
      }
      const parsed = characterDocumentSchema.parse(saved)
      expect(parsed).toEqual(saved)
      expect('approved' in parsed.decisions[NAME]).toBe(false)
    })
  })
})
