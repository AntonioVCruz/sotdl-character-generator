// Ajudante de teste da FEAT-032 (tasks.md): as vagas de profissão na etapa Professions & languages, como a T9 as põe no
// pacote (technical-design §4). Sai na T9, com as vagas em packs/sotdl.core.json. Fica fora de src/ para os testes do
// engine, do app e da ui usarem o mesmo módulo sem cruzar as fronteiras (eslint.config.js); nada do app o importa.

const trade = { speak: { abilities: ['speak'] }, read: { abilities: ['read'] } }
const professionSlot = (name: string) => ({ kind: 'table', name, table: 'table:profession-types', trade })

const ADDED = {
  regime: 'choice',
  slots: { 'profession-1': professionSlot('Profession 1'), 'profession-2': professionSlot('Profession 2') },
}

/** Uma cópia do pacote do core com o `regime` e os `slots` da §4 na `step:professions-languages`. */
export function withProfessionSlots<T>(core: T): T {
  const copy = structuredClone(core)
  const { components } = copy as { components: { items: { id: string }[] }[] }
  const step = components.flatMap((component) => component.items).find((item) => item.id === 'step:professions-languages')
  if (!step) throw new Error('the pack has no step:professions-languages')
  if ('slots' in step) throw new Error('the pack already has the profession slots: remove withProfessionSlots (FEAT-032 T9)')
  Object.assign(step, structuredClone(ADDED))
  return copy
}
