import { test } from 'node:test'
import assert from 'node:assert/strict'
import { projectFile, readProjectFile } from '../public/project-file.mjs'
import { inks, maxPoints, maxStrokes, sampleSilk } from '../public/silk.mjs'

const strokes = sampleSilk(0)
const draft = { strokes: strokes.slice(1), undone: [strokes[0]], ink: inks[2], symmetry: 8, cloth: 'leaf',
  fields: { title: '', author: 'Maker', category: '', link: '', description: 'In progress' } }

test('file round trip preserves unfinished work and drops permissions and private IDs', async () => {
  const file = projectFile({ ...draft, owner: 'private', id: 'original', mine: true })
  assert.deepEqual(await readProjectFile(file), draft)
})

test('rejects unsupported, oversized, malformed, and unsafe files', async () => {
  for (const file of [new Blob(['{']), new Blob([' '.repeat(400_001)]), new Blob(['{"format":"v2"}'])]) {
    await assert.rejects(readProjectFile(file))
  }
  for (const patch of [
    { strokes: [{ ...strokes[0], points: [[-1.1, 1], [0, 1]] }] },
    { undone: [{ ...strokes[0], symmetry: 5000 }] },
    { undone: Array(81).fill(strokes[0]) },
    { ink: '#unknown' }, { cloth: 'tartan' },
    { fields: { ...draft.fields, link: 'javascript:alert(1)' } },
    { fields: { ...draft.fields, description: 'a'.repeat(481) } }
  ]) {
    const file = new Blob([JSON.stringify({ format: 'SilkyList/1', ...draft, ...patch })])
    await assert.rejects(readProjectFile(file))
  }
})

test('a completely full silk drawn to the screen edges still fits in a file', () => {
  const points = Array.from({ length: maxPoints }, (_, i) => [-.1234 - i / 10000, 1.2345])
  const full = Array(maxStrokes).fill({ ink: inks[0], symmetry: 8, points })
  assert.ok(projectFile({ ...draft, strokes: full, undone: [] }).size > 320_000)
})

test('opens files saved before cloths and the current threads existed', async () => {
  const { cloth, ...old } = draft
  const file = new Blob([JSON.stringify({ format: 'SilkyList/1', ...old, ink: '#e1fc7b' })])
  assert.deepEqual(await readProjectFile(file), { ...draft, cloth: 'indigo', ink: inks[0] })
})
