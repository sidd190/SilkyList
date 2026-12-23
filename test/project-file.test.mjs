import { test } from 'node:test'
import assert from 'node:assert/strict'
import { projectFile, readProjectFile } from '../public/project-file.mjs'
import { inks, sampleSilk } from '../public/silk.mjs'

const strokes = sampleSilk(1)
const draft = { strokes: strokes.slice(1), undone: [strokes[0]], ink: inks[2], symmetry: 8,
  fields: { title: '', author: 'Maker', category: '', link: '', description: 'In progress' } }

test('file round trip preserves unfinished work and drops permissions and private IDs', async () => {
  const file = projectFile({ ...draft, owner: 'private', id: 'original', mine: true })
  assert.deepEqual(await readProjectFile(file), draft)
})

test('rejects unsupported, oversized, malformed, and unsafe files', async () => {
  for (const file of [new Blob(['{']), new Blob([' '.repeat(320001)]), new Blob(['{"format":"v2"}'])]) {
    await assert.rejects(readProjectFile(file))
  }
  for (const patch of [
    { strokes: [{ ...strokes[0], points: [[-1, 1], [0, 1]] }] },
    { undone: [{ ...strokes[0], symmetry: 5000 }] },
    { undone: [...strokes, ...strokes] },
    { ink: '#unknown' },
    { fields: { ...draft.fields, link: 'javascript:alert(1)' } },
    { fields: { ...draft.fields, description: 'a'.repeat(481) } }
  ]) {
    const file = new Blob([JSON.stringify({ format: 'SilkyList/1', ...draft, ...patch })])
    await assert.rejects(readProjectFile(file))
  }
})
